// Local HTTP(S) + WebSocket server. Obsidian-free so it can be tested in plain Node.
import * as http from "http";
import * as https from "https";
import type { Socket } from "net";
import { randomBytes, timingSafeEqual } from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import { ValidationError, randomId } from "../../shared/drawing";
import {
  MAX_MESSAGE_BYTES, PAIR_REQUEST_ID_RE, PROTOCOL_VERSION, parseClientMessage, parsePairRequest,
  type ClientMessage, type PairRequestReply, type PairStatusReply, type ServerMessage,
} from "../../shared/protocol";
import { DeviceStore } from "./device-store";
import { isAllowedHost, isAllowedPeer, isLoopback } from "./net";

export interface Asset { type: string; body: string | Buffer }

export interface PendingPair {
  requestId: string;
  deviceName: string;
  code: string;
  remote: string;
  created: number;
  status: "pending" | "approved" | "rejected" | "expired";
  pollSecret: string;
  result?: { deviceId: string; token: string };
}

export interface ClientConn {
  id: number;
  remote: string;
  deviceId: string | null;
  deviceName: string | null;
  connectedAt: number;
  lastSeen: number;
  send(msg: ServerMessage): void;
}

export interface ServerHooks {
  welcome(client: ClientConn): ServerMessage;
  onAuthenticated(client: ClientConn): void;
  onMessage(client: ClientConn, msg: ClientMessage): void | Promise<void>;
  onClosed(client: ClientConn): void;
  onPairingChanged(): void;
  /** Another vault on this PC wants the port. Return false to refuse (e.g. drawing in progress). */
  canRelease(): boolean;
  onReleased(): void;
  log(msg: string): void;
}

export interface ServerOptions {
  port: number;
  host?: string; // bind address, default all interfaces
  tls?: { cert: string | Buffer; key: string | Buffer } | null;
  /** Extra hostname allowed in Host headers (the TLS certificate name). */
  hostname?: string;
  assets: Record<string, Asset>;
  store: DeviceStore;
  hooks: ServerHooks;
  heartbeatTimeoutMs?: number;
  authTimeoutMs?: number;
}

const PAIR_TTL_MS = 120_000;
const MAX_PENDING = 3;

interface Conn extends ClientConn {
  ws: WebSocket;
  authed: boolean;
  authTimer: number | null;
}

const fill = (a: Uint8Array) => {
  a.set(randomBytes(a.length));
  return a;
};

export class InkServer {
  private server: http.Server | https.Server | null = null;
  private wss: WebSocketServer | null = null;
  private conns = new Set<Conn>();
  private sockets = new Set<Socket>();
  private nextId = 1;
  private heartbeat: number | null = null;
  private pairingUntil = 0;
  private pending = new Map<string, PendingPair>();
  private pairHits = new Map<string, number[]>();
  private localSecret = "";

  constructor(private opts: ServerOptions) {}

  get running(): boolean {
    return this.server !== null;
  }
  get secure(): boolean {
    return !!this.opts.tls;
  }
  get port(): number {
    const a = this.server?.address();
    return a && typeof a === "object" ? a.port : this.opts.port;
  }

  async start(): Promise<void> {
    if (this.server) return;
    this.localSecret = await this.opts.store.localSecret();
    const handler = (req: http.IncomingMessage, res: http.ServerResponse) => {
      this.handleHttp(req, res).catch((e) => {
        this.opts.hooks.log("http error: " + (e as Error).message);
        if (!res.headersSent) json(res, 500, { error: "internal" });
      });
    };
    const server = this.opts.tls ? https.createServer({ cert: this.opts.tls.cert, key: this.opts.tls.key }, handler) : http.createServer(handler);
    server.headersTimeout = 10_000;
    server.requestTimeout = 20_000;
    server.on("connection", (s: Socket) => {
      if (!isAllowedPeer(s.remoteAddress)) {
        s.destroy();
        return;
      }
      this.sockets.add(s);
      s.on("close", () => this.sockets.delete(s));
    });
    const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: false });
    server.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname !== "/ws" || !this.requestAllowed(req) || !this.originAllowed(req)) {
        socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => this.onWs(ws, req));
    });
    await new Promise<void>((resolve, reject) => {
      const onErr = (e: Error) => reject(e);
      server.once("error", onErr);
      server.listen(this.opts.port, this.opts.host ?? "0.0.0.0", () => {
        server.off("error", onErr);
        server.on("error", (e) => this.opts.hooks.log("server error: " + e.message));
        resolve();
      });
    });
    this.server = server;
    this.wss = wss;
    this.heartbeat = window.setInterval(() => this.sweep(), 5_000);
  }

  async stop(): Promise<void> {
    if (this.heartbeat) window.clearInterval(this.heartbeat);
    this.heartbeat = null;
    for (const c of this.conns) {
      if (c.authTimer) window.clearTimeout(c.authTimer);
      c.ws.terminate();
    }
    this.conns.clear();
    this.wss?.close();
    this.wss = null;
    const s = this.server;
    this.server = null;
    if (s) {
      await new Promise<void>((resolve) => {
        s.close(() => resolve());
        for (const sock of this.sockets) sock.destroy();
      });
    }
    this.sockets.clear();
    this.pending.clear();
    this.pairingUntil = 0;
  }

  // ---------- pairing ----------
  openPairing(ms = 5 * 60_000): void {
    this.pairingUntil = Date.now() + ms;
    this.opts.hooks.onPairingChanged();
  }
  closePairing(): void {
    this.pairingUntil = 0;
    for (const p of this.pending.values()) if (p.status === "pending") p.status = "expired";
    this.opts.hooks.onPairingChanged();
  }
  get pairingOpen(): boolean {
    return Date.now() < this.pairingUntil;
  }
  get pairingEndsAt(): number {
    return this.pairingUntil;
  }
  pendingPairs(): PendingPair[] {
    return [...this.pending.values()].filter((p) => p.status === "pending");
  }
  async approvePair(requestId: string): Promise<boolean> {
    const p = this.pending.get(requestId);
    if (!p || p.status !== "pending" || Date.now() - p.created > PAIR_TTL_MS) return false;
    const { device, token } = await this.opts.store.add(p.deviceName);
    p.status = "approved";
    p.result = { deviceId: device.id, token };
    this.opts.hooks.onPairingChanged();
    return true;
  }
  rejectPair(requestId: string): void {
    const p = this.pending.get(requestId);
    if (p && p.status === "pending") p.status = "rejected";
    this.opts.hooks.onPairingChanged();
  }

  // ---------- clients ----------
  clients(): ClientConn[] {
    return [...this.conns].filter((c) => c.authed);
  }
  broadcast(msg: ServerMessage): void {
    for (const c of this.conns) if (c.authed) c.send(msg);
  }
  /** Close every connection of a device; with `revoked` the iPad is told to forget its credentials. */
  disconnectDevice(deviceId: string, revoked: boolean): void {
    for (const c of this.conns) {
      if (c.deviceId !== deviceId) continue;
      if (revoked) c.send({ v: PROTOCOL_VERSION, type: "DEVICE_REVOKED" });
      c.ws.close(4003, revoked ? "revoked" : "disconnected");
    }
  }

  private onWs(ws: WebSocket, req: http.IncomingMessage): void {
    const now = Date.now();
    const conn: Conn = {
      id: this.nextId++,
      ws,
      remote: req.socket.remoteAddress ?? "?",
      deviceId: null,
      deviceName: null,
      connectedAt: now,
      lastSeen: now,
      authed: false,
      authTimer: null,
      send: (msg) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    this.conns.add(conn);
    conn.authTimer = window.setTimeout(() => {
      if (!conn.authed) {
        conn.send({ v: PROTOCOL_VERSION, type: "AUTH_FAILED", reason: "timeout" });
        ws.close(4001, "auth timeout");
      }
    }, this.opts.authTimeoutMs ?? 5_000);

    ws.on("pong", () => (conn.lastSeen = Date.now()));
    ws.on("message", (data, isBinary) => {
      conn.lastSeen = Date.now();
      if (isBinary) {
        ws.close(4002, "binary not supported");
        return;
      }
      let msg: ClientMessage;
      try {
        msg = parseClientMessage(rawText(data));
      } catch (e) {
        const message = e instanceof ValidationError ? e.message : "bad message";
        if (!conn.authed) {
          conn.send({ v: PROTOCOL_VERSION, type: "AUTH_FAILED", reason: "protocol" });
          ws.close(4002, "protocol");
        } else conn.send({ v: PROTOCOL_VERSION, type: "SESSION_ERROR", code: "bad_message", message });
        return;
      }
      if (!conn.authed) {
        void this.authenticate(conn, msg);
        return;
      }
      if (msg.type === "AUTH") return;
      if (msg.type === "HEARTBEAT") {
        conn.send({ v: PROTOCOL_VERSION, type: "HEARTBEAT", t: msg.t });
        if (conn.deviceId) void this.opts.store.touch(conn.deviceId);
        return;
      }
      Promise.resolve(this.opts.hooks.onMessage(conn, msg)).catch((e) => {
        this.opts.hooks.log("message handler failed: " + (e as Error).message);
        conn.send({ v: PROTOCOL_VERSION, type: "SESSION_ERROR", code: "internal", message: "Obsidian could not process the message" });
      });
    });
    ws.on("close", () => {
      if (conn.authTimer) window.clearTimeout(conn.authTimer);
      this.conns.delete(conn);
      if (conn.authed) this.opts.hooks.onClosed(conn);
    });
    ws.on("error", () => ws.terminate());
  }

  private async authenticate(conn: Conn, msg: ClientMessage): Promise<void> {
    if (msg.type !== "AUTH") {
      conn.send({ v: PROTOCOL_VERSION, type: "AUTH_FAILED", reason: "protocol" });
      conn.ws.close(4001, "auth required");
      return;
    }
    const r = await this.opts.store.verify(msg.deviceId, msg.token);
    if (!r.ok) {
      conn.send({ v: PROTOCOL_VERSION, type: "AUTH_FAILED", reason: r.reason === "unknown_device" ? "revoked" : "bad_token" });
      conn.ws.close(4001, "auth failed");
      return;
    }
    if (conn.authTimer) window.clearTimeout(conn.authTimer);
    conn.authed = true;
    conn.deviceId = r.device.id;
    conn.deviceName = r.device.name;
    void this.opts.store.touch(r.device.id);
    conn.send(this.opts.hooks.welcome(conn));
    this.opts.hooks.onAuthenticated(conn);
  }

  private sweep(): void {
    const now = Date.now();
    const timeout = this.opts.heartbeatTimeoutMs ?? 35_000;
    for (const c of this.conns) {
      if (now - c.lastSeen > timeout) c.ws.terminate();
      else if (c.ws.readyState === WebSocket.OPEN) c.ws.ping();
    }
    for (const [id, p] of this.pending) {
      if (p.status === "pending" && now - p.created > PAIR_TTL_MS) {
        p.status = "expired";
        this.opts.hooks.onPairingChanged();
      }
      if (now - p.created > PAIR_TTL_MS * 3) this.pending.delete(id);
    }
  }

  // ---------- HTTP ----------
  private requestAllowed(req: http.IncomingMessage): boolean {
    return isAllowedPeer(req.socket.remoteAddress) && isAllowedHost(req.headers.host, this.opts.hostname ?? "");
  }

  private originAllowed(req: http.IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return false;
    const scheme = this.opts.tls ? "https" : "http";
    return origin.toLowerCase() === `${scheme}://${(req.headers.host ?? "").toLowerCase()}`;
  }

  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!this.requestAllowed(req)) {
      res.writeHead(403).end();
      return;
    }
    const url = new URL(req.url ?? "/", "http://x");
    const p = url.pathname;

    if (p === "/api/local/release" && req.method === "POST") return this.handleRelease(req, res);
    if (p === "/api/pair" && req.method === "POST") return this.handlePair(req, res);
    if (p === "/api/pair/status" && req.method === "GET") return this.handlePairStatus(req, res, url);
    if (p === "/api/info" && req.method === "GET") {
      return json(res, 200, { app: "inkbridge", v: PROTOCOL_VERSION, secure: this.secure, pairing: this.pairingOpen });
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.writeHead(405).end();
      return;
    }
    const asset = this.opts.assets[p === "/" ? "/index.html" : p];
    if (!asset) {
      res.writeHead(404, { "Content-Type": "text/plain" }).end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": asset.type,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' ws: wss:; manifest-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    });
    res.end(req.method === "HEAD" ? undefined : asset.body);
  }

  private async handlePair(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const remote = req.socket.remoteAddress ?? "?";
    const now = Date.now();
    const hits = (this.pairHits.get(remote) ?? []).filter((t) => now - t < 60_000);
    hits.push(now);
    this.pairHits.set(remote, hits);
    if (hits.length > 6) return json(res, 429, { type: "PAIR_REJECTED", reason: "rate_limited" });
    // Browsers always send Origin on POST; a cross-site page must not create requests.
    if (req.headers.origin !== undefined && !this.originAllowed(req)) return json(res, 403, { type: "PAIR_REJECTED", reason: "origin" });
    if (!this.pairingOpen) return json(res, 403, { type: "PAIR_REJECTED", reason: "closed" });
    let body;
    try {
      body = parsePairRequest(JSON.parse(await readBody(req, 4096)));
    } catch {
      return json(res, 400, { type: "PAIR_REJECTED", reason: "bad_request" });
    }
    if (this.pendingPairs().length >= MAX_PENDING) return json(res, 429, { type: "PAIR_REJECTED", reason: "busy" });
    const p: PendingPair = {
      requestId: "req_" + randomId(20, fill),
      deviceName: body.deviceName,
      code: String(100000 + (randomBytes(4).readUInt32BE(0) % 900000)),
      remote,
      created: now,
      status: "pending",
      pollSecret: randomBytes(24).toString("base64url"),
    };
    this.pending.set(p.requestId, p);
    this.opts.hooks.onPairingChanged();
    const reply: PairRequestReply = { type: "PAIR_PENDING", requestId: p.requestId, pollSecret: p.pollSecret, code: p.code, expiresInMs: PAIR_TTL_MS };
    json(res, 200, reply);
  }

  private handlePairStatus(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    const id = url.searchParams.get("id") ?? "";
    const secret = String(req.headers["x-inkbridge-poll"] ?? "");
    const p = PAIR_REQUEST_ID_RE.test(id) ? this.pending.get(id) : undefined;
    if (!p || !safeEqual(secret, p.pollSecret)) return json(res, 404, { type: "PAIR_REJECTED", reason: "unknown" } satisfies PairStatusReply);
    let reply: PairStatusReply;
    if (p.status === "approved" && p.result) {
      reply = { type: "PAIR_APPROVED", deviceId: p.result.deviceId, token: p.result.token, deviceName: p.deviceName };
      this.pending.delete(id); // the token is handed out exactly once
    } else if (p.status === "pending") reply = { type: "PAIR_PENDING" };
    else reply = { type: "PAIR_REJECTED", reason: p.status === "rejected" ? "rejected" : "expired" };
    json(res, 200, reply);
  }

  private async handleRelease(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isLoopback(req.socket.remoteAddress) || !safeEqual(String(req.headers["x-inkbridge-local"] ?? ""), this.localSecret)) {
      res.writeHead(403).end();
      return;
    }
    if (!this.opts.hooks.canRelease()) return json(res, 409, { released: false, reason: "drawing in progress" });
    json(res, 200, { released: true });
    window.setTimeout(() => {
      void this.stop().then(() => this.opts.hooks.onReleased());
    }, 50);
  }
}

/** Ask the InkBridge instance of another vault (same PC) to free the port. */
export async function requestRelease(port: number, secret: string, tls: boolean): Promise<"released" | "refused" | "none"> {
  return new Promise((resolve) => {
    const mod = tls ? https : http;
    const req = mod.request(
      { host: "127.0.0.1", port, path: "/api/local/release", method: "POST", headers: { "X-InkBridge-Local": secret, Host: "127.0.0.1" }, timeout: 2000, rejectUnauthorized: false },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200 ? "released" : res.statusCode === 409 ? "refused" : "none");
      },
    );
    req.on("error", () => resolve("none"));
    req.on("timeout", () => {
      req.destroy();
      resolve("none");
    });
    req.end();
  });
}

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** A WebSocket text frame as a string (ws hands it over as a Buffer, an ArrayBuffer or fragments). */
function rawText(data: Buffer | ArrayBuffer | Buffer[]): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString("utf8");
  return data.toString("utf8");
}
