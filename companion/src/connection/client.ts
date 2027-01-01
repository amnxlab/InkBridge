// Pairing over HTTP, then one authenticated WebSocket with heartbeat and
// exponential-backoff reconnect. iPadOS suspends Safari in the background, so we
// also reconnect immediately when the page becomes visible or the network returns.
import { PROTOCOL_VERSION, isServerMessage, type PairRequestReply, type PairStatusReply, type ServerMessage } from "../../../shared/protocol";
import { http } from "./http";
import type { DeviceCreds } from "./store";

export type ConnState = "offline" | "connecting" | "connected" | "unauthorized";

export interface ClientEvents {
  state(s: ConnState, detail?: string): void;
  message(m: ServerMessage): void;
}

const HEARTBEAT_MS = 10_000;
const SILENCE_MS = 25_000;

export class Connection {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private retryTimer: number | null = null;
  private hbTimer: number | null = null;
  private lastHeard = 0;
  private authed = false;
  private stopped = true;
  state: ConnState = "offline";

  constructor(private creds: () => DeviceCreds | null, private ev: ClientEvents) {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") this.kick();
    });
    window.addEventListener("online", () => this.kick());
    window.addEventListener("pageshow", () => this.kick());
  }

  get ready(): boolean {
    return this.authed && this.ws?.readyState === WebSocket.OPEN;
  }

  start(): void {
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    this.ws?.close();
    this.ws = null;
  }

  /** Reconnect now if we are not connected (skip the backoff wait). */
  kick(): void {
    if (this.stopped || this.ready || this.ws?.readyState === WebSocket.CONNECTING) return;
    this.attempt = 0;
    this.open();
  }

  send(m: Record<string, unknown> & { type: string }): boolean {
    if (!this.ready) return false;
    this.ws!.send(JSON.stringify({ v: PROTOCOL_VERSION, ...m }));
    return true;
  }

  private set(s: ConnState, detail?: string) {
    this.state = s;
    this.ev.state(s, detail);
  }

  private clearTimers() {
    if (this.retryTimer !== null) window.clearTimeout(this.retryTimer);
    if (this.hbTimer !== null) window.clearInterval(this.hbTimer);
    this.retryTimer = this.hbTimer = null;
  }

  private open(): void {
    const creds = this.creds();
    if (!creds) {
      this.set("unauthorized");
      return;
    }
    this.clearTimers();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
    }
    this.authed = false;
    this.set("connecting");
    const url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws";
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.lastHeard = Date.now();
      ws.send(JSON.stringify({ v: PROTOCOL_VERSION, type: "AUTH", deviceId: creds.deviceId, token: creds.token }));
    };
    ws.onmessage = (e) => {
      this.lastHeard = Date.now();
      let m: unknown;
      try {
        m = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (!isServerMessage(m)) return;
      if (m.type === "AUTH_FAILED") {
        if (m.reason === "revoked" || m.reason === "bad_token") {
          this.stopped = true;
          this.set("unauthorized", m.reason);
        }
        return;
      }
      if (m.type === "DEVICE_REVOKED") {
        this.stopped = true;
        this.set("unauthorized", "revoked");
        this.ev.message(m);
        return;
      }
      if (m.type === "WELCOME") {
        this.authed = true;
        this.attempt = 0;
        this.set("connected");
        this.hbTimer = window.setInterval(() => this.beat(), HEARTBEAT_MS);
      }
      if (m.type === "HEARTBEAT") return;
      this.ev.message(m);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.authed = false;
      this.clearTimers();
      if (this.state !== "unauthorized") this.set("offline");
      if (!this.stopped) this.scheduleRetry();
    };
    ws.onerror = () => undefined; // onclose follows
  }

  private beat(): void {
    if (Date.now() - this.lastHeard > SILENCE_MS) {
      // Half-open connection (Wi-Fi switched, PC asleep): drop it and reconnect.
      this.ws?.close();
      return;
    }
    this.send({ type: "HEARTBEAT", t: Date.now() });
  }

  private scheduleRetry(): void {
    const base = Math.min(15_000, 500 * 2 ** this.attempt++);
    const delay = base / 2 + Math.random() * (base / 2);
    this.retryTimer = window.setTimeout(() => this.open(), delay);
  }
}

// ---------- pairing ----------
export async function requestPairing(deviceName: string): Promise<PairRequestReply | { type: "PAIR_REJECTED"; reason: string }> {
  const r = await http("/api/pair", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "PAIR_REQUEST", v: PROTOCOL_VERSION, deviceName }),
  });
  return (await r.json()) as PairRequestReply | { type: "PAIR_REJECTED"; reason: string };
}

export async function pollPairing(requestId: string, pollSecret: string): Promise<PairStatusReply> {
  const r = await http(`/api/pair/status?id=${encodeURIComponent(requestId)}`, { headers: { "X-InkBridge-Poll": pollSecret }, cache: "no-store" });
  return (await r.json()) as PairStatusReply;
}
