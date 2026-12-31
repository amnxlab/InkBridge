import { mkdtempSync, promises as fs } from "fs";
import * as os from "os";
import * as path from "path";
import WebSocket from "ws";
import { DeviceStore } from "../src/connection/device-store";
import { InkServer, type ClientConn } from "../src/connection/server";
import { SessionManager } from "../src/sessions/manager";
import { emptyDrawing, type InkDrawing, type Stroke } from "../shared/drawing";
import { PROTOCOL_VERSION, type ServerMessage } from "../shared/protocol";
import { FsHost } from "./fs-host";
import { makeRecognizeHandler } from "../src/recognition/handler";
import type { Recognizer } from "../src/recognition/windows-ink";

export const V = PROTOCOL_VERSION;

export interface Stack {
  root: string;
  host: FsHost;
  store: DeviceStore;
  server: InkServer;
  manager: SessionManager;
  port: number;
  base: string;
  releasedCount: { n: number };
  close(): Promise<void>;
}

export async function startStack(opts: { root?: string; port?: number; canRelease?: () => boolean; authTimeoutMs?: number; storeDir?: string; recognizer?: Recognizer | null } = {}): Promise<Stack> {
  const recognize = makeRecognizeHandler(() => opts.recognizer ?? null);
  const root = opts.root ?? mkdtempSync(path.join(os.tmpdir(), "inkbridge-test-"));
  const host = new FsHost(root);
  const store = new DeviceStore(opts.storeDir ?? path.join(root, ".inkbridge-home"));
  const manager = new SessionManager(host, { autosaveMs: 60_000, previewMs: 10 });
  const releasedCount = { n: 0 };
  const server: InkServer = new InkServer({
    port: opts.port ?? 0,
    host: "127.0.0.1",
    assets: { "/index.html": { type: "text/html", body: "<!doctype html><title>t</title>" } },
    store,
    authTimeoutMs: opts.authTimeoutMs ?? 2000,
    hooks: {
      welcome: (c: ClientConn) => ({
        v: V, type: "WELCOME", vault: "TestVault", deviceName: c.deviceName ?? "", note: null, session: manager.info,
        defaults: { penWidth: 2.5, penColor: "auto", background: "grid", exportGrid: false }, secure: false,
      }),
      onAuthenticated: (c) => manager.clientConnected(c),
      onMessage: (c, m) => (m.type === "RECOGNIZE" ? recognize(c, m) : manager.handleMessage(c, m)),
      onClosed: (c) => manager.clientClosed(c),
      onPairingChanged: () => undefined,
      canRelease: opts.canRelease ?? (() => manager.disposable),
      onReleased: () => void releasedCount.n++,
      log: () => undefined,
    },
  });
  manager.attach(server);
  await server.start();
  const port = server.port;
  return {
    root, host, store, server, manager, port, base: `http://127.0.0.1:${port}`, releasedCount,
    async close() {
      manager.dispose();
      await server.stop();
    },
  };
}

export async function pairDevice(s: Stack, name = "Test iPad"): Promise<{ deviceId: string; token: string }> {
  s.server.openPairing();
  const r = await fetch(s.base + "/api/pair", { method: "POST", body: JSON.stringify({ type: "PAIR_REQUEST", v: V, deviceName: name }) });
  const pending = (await r.json()) as { requestId: string; pollSecret: string };
  await s.server.approvePair(pending.requestId);
  const st = await fetch(`${s.base}/api/pair/status?id=${pending.requestId}`, { headers: { "X-InkBridge-Poll": pending.pollSecret } });
  const body = (await st.json()) as { type: string; deviceId: string; token: string };
  if (body.type !== "PAIR_APPROVED") throw new Error("pairing failed: " + JSON.stringify(body));
  s.server.closePairing();
  return { deviceId: body.deviceId, token: body.token };
}

/** Minimal iPad stand-in. */
export class TestClient {
  ws!: WebSocket;
  inbox: ServerMessage[] = [];
  closed: { code: number } | null = null;
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];

  static async connect(port: number, origin = `http://127.0.0.1:${port}`): Promise<TestClient> {
    const c = new TestClient();
    c.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin });
    c.ws.on("message", (d) => {
      const m = JSON.parse(d.toString()) as ServerMessage;
      const w = c.waiters.findIndex((x) => x.pred(m));
      if (w >= 0) c.waiters.splice(w, 1)[0].resolve(m);
      else c.inbox.push(m);
    });
    c.ws.on("close", (code) => (c.closed = { code }));
    await new Promise<void>((res, rej) => {
      c.ws.once("open", () => res());
      c.ws.once("error", rej);
    });
    return c;
  }

  static async authed(port: number, dev: { deviceId: string; token: string }): Promise<TestClient> {
    const c = await TestClient.connect(port);
    c.send({ type: "AUTH", deviceId: dev.deviceId, token: dev.token });
    await c.next("WELCOME");
    return c;
  }

  send(m: Record<string, unknown>) {
    this.ws.send(JSON.stringify({ v: V, ...m }));
  }
  sendRaw(s: string) {
    this.ws.send(s);
  }

  next<T extends ServerMessage["type"]>(type: T, timeout = 3000): Promise<Extract<ServerMessage, { type: T }>> {
    const i = this.inbox.findIndex((m) => m.type === type);
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0] as Extract<ServerMessage, { type: T }>);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting for ${type}; inbox: ${this.inbox.map((m) => m.type).join(",")}`)), timeout);
      this.waiters.push({
        pred: (m) => m.type === type,
        resolve: (m) => {
          clearTimeout(t);
          resolve(m as Extract<ServerMessage, { type: T }>);
        },
      });
    });
  }

  async waitClosed(timeout = 3000): Promise<number> {
    const t0 = Date.now();
    while (!this.closed) {
      if (Date.now() - t0 > timeout) throw new Error("not closed");
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.closed.code;
  }

  close() {
    this.ws.close();
  }
}

let strokeCounter = 0;
export function stroke(x = 10, y = 10, n = 5): Stroke {
  const pts: number[] = [];
  for (let i = 0; i < n; i++) pts.push(x + i * 4, y + i * 2, 0.5);
  return { id: "s" + (++strokeCounter).toString().padStart(6, "0"), t: Date.now() + strokeCounter, color: "auto", width: 2.5, pen: true, pts };
}

/** What the plugin does on "Start Writing": placeholder SVG first, then the embed at the cursor. */
export async function prepareNewDrawing(s: Stack, notePath: string, id = s.host.newDrawingId()): Promise<InkDrawing> {
  const doc = emptyDrawing(id, 1180, 820, "grid", false);
  await s.host.saveSvg(id, s.host.renderSvg(doc, "placeholder"));
  const f = path.join(s.root, notePath);
  await fs.mkdir(path.dirname(f), { recursive: true });
  const prev = await fs.readFile(f, "utf8").catch(() => "## D Flip-Flop Timing\n\nThe output updates on the active clock edge.\n");
  await fs.writeFile(f, prev + `![[InkBridge/${id}.svg]]\n\nMy explanation:\n`);
  return doc;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
