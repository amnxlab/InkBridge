// Typed protocol between the Obsidian plugin (server) and the iPad companion (client).
//
// Transport: pairing uses HTTPS-less JSON endpoints (POST /api/pair, GET /api/pair/status);
// everything else runs over one WebSocket (/ws). The first WebSocket message must be AUTH.
// Every message carries the protocol version `v` and a type. Messages tied to a drawing
// carry sessionId; ordered stroke traffic carries a per-session sequence number `seq`.
import {
  LIMITS, ValidationError, cleanText, validateDrawing, validateOps, isDrawingId,
  type Background, type InkColor, type InkDrawing, type StrokeOp,
} from "./drawing";

export const PROTOCOL_VERSION = 1;
export const MAX_MESSAGE_BYTES = 8 * 1024 * 1024;

export const SESSION_ID_RE = /^ses_[a-z0-9]{8,32}$/;
export const DEVICE_ID_RE = /^dev_[a-z0-9]{8,40}$/;
export const TOKEN_RE = /^[A-Za-z0-9_-]{40,128}$/;
export const PAIR_REQUEST_ID_RE = /^req_[a-z0-9]{8,40}$/;

export type SessionState =
  | "idle" | "ready" | "drawing" | "saving" | "disconnected" | "recovering" | "completed" | "error";

export interface NoteInfo {
  /** File name without folder, e.g. "sample_note.md". */
  name: string;
  /** Vault-relative path; shown to the user so they know where ink will go. */
  path: string;
}

export interface DrawingDefaults {
  penWidth: number;
  penColor: InkColor;
  background: Background;
  exportGrid: boolean;
}

/** What this Obsidian can do beyond drawing. */
export interface Features {
  /** Handwriting recognition (Windows' built-in recognizer, offline, on the PC). */
  recognize: boolean;
  /** Equations: typeset LaTeX, and read handwritten maths once the model is downloaded. */
  math?: boolean;
}

/** Why a maths request could not be answered. */
export type MathFailure =
  /** The recognition model is not downloaded yet; Obsidian is asking the user. */
  | "setup"
  /** The user said no to the download (Settings → InkBridge can still get it). */
  | "declined"
  | "busy"
  | "failed"
  /** The LaTeX could not be typeset. */
  | "invalid";

/** One recognised line: each word with its candidate spellings, best first. */
export interface RecognizedLine { words: string[][] }

// Kept well under PowerShell 5.1's ~2 MB JSON input limit (the recognizer reads requests as JSON).
export const RECOGNIZE_LIMITS = { maxStrokes: 2_000, maxPointsPerStroke: 5_000, maxTotalPoints: 60_000 };

export interface SessionInfo {
  sessionId: string;
  drawingId: string;
  mode: "new" | "edit";
  state: SessionState;
  note: NoteInfo | null;
  /** Last stroke batch the server applied. The client continues from here. */
  seq: number;
  doc: InkDrawing;
  /** The drawing's embed is in no note (it was deleted there): the iPad must not draw until it is back. */
  detached?: boolean;
}

// ---------- HTTP pairing (pre-auth) ----------
export interface PairRequestBody { type: "PAIR_REQUEST"; v: number; deviceName: string }
export interface PairRequestReply {
  type: "PAIR_PENDING";
  requestId: string;
  /** Secret only the requesting page knows; needed to collect the token. */
  pollSecret: string;
  /** Short code shown in Obsidian and on the iPad so the user can match them. */
  code: string;
  expiresInMs: number;
}
export type PairStatusReply =
  | { type: "PAIR_PENDING" }
  | { type: "PAIR_APPROVED"; deviceId: string; token: string; deviceName: string }
  | { type: "PAIR_REJECTED"; reason: "rejected" | "expired" | "unknown" };

// ---------- WebSocket: client -> server ----------
export type ClientMessage =
  | { v: number; type: "AUTH"; deviceId: string; token: string }
  | { v: number; type: "HEARTBEAT"; t: number }
  | { v: number; type: "DRAWING_STARTED"; sessionId: string }
  | { v: number; type: "DRAWING_LOADED"; sessionId: string }
  | { v: number; type: "STROKE_BATCH"; sessionId: string; seq: number; ops: StrokeOp[] }
  | { v: number; type: "DRAWING_SAVE"; sessionId: string; seq: number; doc: InkDrawing }
  /** removeEmpty: the user agreed to remove an edited drawing that is now empty from its note. */
  | { v: number; type: "DRAWING_FINISH"; sessionId: string; seq: number; doc: InkDrawing; removeEmpty?: boolean }
  | { v: number; type: "DRAWING_RESUME"; sessionId: string; seq: number; doc: InkDrawing }
  | { v: number; type: "DRAWING_CANCEL"; sessionId: string }
  /** The iPad asks Obsidian to start a new drawing at the cursor of the note it shows. */
  | { v: number; type: "DRAWING_REQUEST" }
  /** Recognise handwriting. strokes: one flat [x, y, x, y, ...] list per stroke. */
  | { v: number; type: "RECOGNIZE"; requestId: number; strokes: number[][] }
  /** Read handwritten maths as LaTeX (and typeset it). Same stroke format as RECOGNIZE. */
  | { v: number; type: "RECOGNIZE_MATH"; requestId: number; strokes: number[][] }
  /** Typeset LaTeX into an outline the page can draw. */
  | { v: number; type: "RENDER_MATH"; requestId: number; tex: string }
  /** Put LaTeX into the note, as a display-maths block under the drawing. */
  | { v: number; type: "INSERT_MATH"; sessionId: string; tex: string };

// ---------- WebSocket: server -> client ----------
export type ServerMessage =
  | { v: number; type: "WELCOME"; vault: string; deviceName: string; note: NoteInfo | null; session: SessionInfo | null; defaults: DrawingDefaults; secure: boolean; features?: Features }
  | { v: number; type: "AUTH_FAILED"; reason: "unknown_device" | "revoked" | "bad_token" | "timeout" | "protocol" }
  | { v: number; type: "HEARTBEAT"; t: number }
  | { v: number; type: "ACTIVE_NOTE_CHANGED"; note: NoteInfo | null }
  | { v: number; type: "DRAWING_START"; session: SessionInfo }
  | { v: number; type: "DRAWING_OPEN"; session: SessionInfo }
  | { v: number; type: "DRAWING_ACK"; sessionId: string; seq: number }
  | { v: number; type: "DRAWING_RESYNC"; sessionId: string; seq: number }
  | { v: number; type: "DRAWING_SAVED"; sessionId: string; drawingId: string; seq: number; committed: boolean; rev: number }
  | { v: number; type: "DRAWING_ENDED"; sessionId: string; reason: "finished" | "cancelled" | "recovered" | "superseded"; detail?: string }
  /** The drawing's embed left every note (detached: true) or came back (false). Ink is refused while detached. */
  | { v: number; type: "DRAWING_DETACHED"; sessionId: string; detached: boolean }
  | { v: number; type: "SESSION_STATE"; sessionId: string; state: SessionState; note: NoteInfo | null }
  | { v: number; type: "SESSION_ERROR"; code: string; message: string; sessionId?: string }
  | { v: number; type: "DEVICE_REVOKED" }
  | { v: number; type: "RECOGNIZED"; requestId: number; ok: true; lines: RecognizedLine[] }
  | { v: number; type: "RECOGNIZED"; requestId: number; ok: false; reason: "unavailable" | "busy" | "failed"; message: string }
  /** An equation: LaTeX plus its outline (em units, origin top-left, M/L/Q/C/Z only) and size in em. */
  | { v: number; type: "MATH"; requestId: number; ok: true; tex: string; d: string; w: number; h: number }
  | { v: number; type: "MATH"; requestId: number; ok: false; reason: MathFailure; message: string; tex?: string }
  | { v: number; type: "MATH_INSERTED"; ok: boolean; message: string };

export type ServerMessageOf<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;

// ---------- validation of untrusted client input ----------
function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function sessionId(v: unknown): string {
  if (typeof v !== "string" || !SESSION_ID_RE.test(v)) throw new ValidationError("bad sessionId");
  return v;
}
function seq(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 1e12) throw new ValidationError("bad seq");
  return v;
}
function doc(v: unknown): InkDrawing {
  const d = validateDrawing(v);
  if (!isDrawingId(d.id)) throw new ValidationError("bad drawing id");
  return d;
}

function requestId(v: unknown): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 1e12) throw new ValidationError("bad requestId");
  return v;
}

/** LaTeX from the network: plain text, bounded, not empty. */
function texSource(v: unknown): string {
  const t = cleanText(v).trim();
  if (!t || t.length > LIMITS.maxTexChars) throw new ValidationError("bad LaTeX");
  return t;
}

function recognizeStrokes(v: unknown): number[][] {
  if (!Array.isArray(v) || v.length === 0 || v.length > RECOGNIZE_LIMITS.maxStrokes) throw new ValidationError("bad strokes");
  let total = 0;
  return v.map((s) => {
    if (!Array.isArray(s) || s.length < 2 || s.length % 2 !== 0 || s.length / 2 > RECOGNIZE_LIMITS.maxPointsPerStroke) throw new ValidationError("bad stroke");
    total += s.length / 2;
    if (total > RECOGNIZE_LIMITS.maxTotalPoints) throw new ValidationError("too many points");
    return s.map((n) => {
      if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > LIMITS.maxCoord) throw new ValidationError("bad point");
      return Math.round(n * 100) / 100;
    });
  });
}

export function parseClientMessage(raw: string): ClientMessage {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    throw new ValidationError("invalid JSON");
  }
  if (!isObj(m)) throw new ValidationError("message must be an object");
  if (m.v !== PROTOCOL_VERSION) throw new ValidationError("unsupported protocol version");
  const v = PROTOCOL_VERSION;
  switch (m.type) {
    case "AUTH":
      if (typeof m.deviceId !== "string" || !DEVICE_ID_RE.test(m.deviceId)) throw new ValidationError("bad deviceId");
      if (typeof m.token !== "string" || !TOKEN_RE.test(m.token)) throw new ValidationError("bad token");
      return { v, type: "AUTH", deviceId: m.deviceId, token: m.token };
    case "HEARTBEAT":
      return { v, type: "HEARTBEAT", t: typeof m.t === "number" && Number.isFinite(m.t) ? m.t : 0 };
    case "DRAWING_STARTED":
    case "DRAWING_LOADED":
    case "DRAWING_CANCEL":
      return { v, type: m.type, sessionId: sessionId(m.sessionId) };
    case "STROKE_BATCH":
      return { v, type: "STROKE_BATCH", sessionId: sessionId(m.sessionId), seq: seq(m.seq), ops: validateOps(m.ops) };
    case "DRAWING_FINISH":
      return { v, type: "DRAWING_FINISH", sessionId: sessionId(m.sessionId), seq: seq(m.seq), doc: doc(m.doc), ...(m.removeEmpty === true ? { removeEmpty: true } : {}) };
    case "DRAWING_SAVE":
    case "DRAWING_RESUME":
      return { v, type: m.type, sessionId: sessionId(m.sessionId), seq: seq(m.seq), doc: doc(m.doc) };
    case "DRAWING_REQUEST":
      return { v, type: "DRAWING_REQUEST" };
    case "RECOGNIZE":
    case "RECOGNIZE_MATH":
      return { v, type: m.type, requestId: requestId(m.requestId), strokes: recognizeStrokes(m.strokes) };
    case "RENDER_MATH":
      return { v, type: "RENDER_MATH", requestId: requestId(m.requestId), tex: texSource(m.tex) };
    case "INSERT_MATH":
      return { v, type: "INSERT_MATH", sessionId: sessionId(m.sessionId), tex: texSource(m.tex) };
    default:
      throw new ValidationError("unknown message type");
  }
}

export function parsePairRequest(body: unknown): PairRequestBody {
  if (!isObj(body) || body.type !== "PAIR_REQUEST" || body.v !== PROTOCOL_VERSION) throw new ValidationError("bad pair request");
  const name = typeof body.deviceName === "string" ? Array.from(body.deviceName).filter((ch) => { const c = ch.codePointAt(0) ?? 0; return c > 0x1f && c !== 0x7f && ch !== "<" && ch !== ">"; }).join("").trim().slice(0, 40) : "";
  return { type: "PAIR_REQUEST", v: PROTOCOL_VERSION, deviceName: name || "iPad" };
}

/** Narrowing helper for the companion, which trusts the server only after auth but still checks shape. */
export function isServerMessage(m: unknown): m is ServerMessage {
  return isObj(m) && m.v === PROTOCOL_VERSION && typeof m.type === "string";
}
