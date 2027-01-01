// Local persistence on the iPad. Credentials live in localStorage (never in the URL).
// Note: a Home Screen web app has its own storage, separate from Safari's.
import type { FontId, InkDrawing, StrokeOp } from "../../../shared/drawing";
import type { NoteInfo } from "../../../shared/protocol";

export interface DeviceCreds { deviceId: string; token: string; name: string }

export interface LocalSession {
  sessionId: string;
  drawingId: string;
  mode: "new" | "edit";
  note: NoteInfo | null;
  doc: InkDrawing;
  /** Last sequence number assigned locally. */
  seq: number;
  /** Last sequence number Obsidian acknowledged. */
  acked: number;
  outbox: { seq: number; ops: StrokeOp[] }[];
  /** Obsidian paused this drawing: its embed was deleted from the note. No drawing until it is back. */
  detached?: boolean;
}

export type Tool = "pen" | "hl" | "eraser" | "shape" | "text" | "math" | "select" | "wire";
/** Every tool name a saved preference may hold (older versions also had "type"). */
export const TOOLS: readonly Tool[] = ["pen", "hl", "eraser", "shape", "text", "math", "select", "wire"];
export type ShapeKind = "line" | "arrow" | "rect" | "ellipse";
/** Tools that put ink down; each remembers its own colour and thickness. */
export type InkTool = "pen" | "hl" | "shape";
export interface ToolStyle { color: string; width: number }

export interface Prefs {
  tool: Tool;
  /** Colour and width of the current ink tool (kept for older saved prefs). */
  color: string;
  width: number;
  fingerDraws: boolean;
  background: "blank" | "grid";
  styles?: Partial<Record<InkTool, ToolStyle>>;
  /** Most recently used colours, newest first (shown in the toolbar). */
  recent?: string[];
  shape?: ShapeKind;
  font?: FontId;
  /** Symbol library: open or closed, the shelf shown, the drawing standard, recently placed symbols. */
  library?: boolean;
  libShelf?: string;
  libStd?: "" | "IEC" | "ANSI";
  recentSymbols?: string[];
  /** Wire tool: arrowheads on new wires. */
  wireArrow?: 0 | 1 | 3;
}

const K_DEV = "inkbridge.device";
const K_SES = "inkbridge.session";
const K_PREF = "inkbridge.prefs";
const K_FONT = "inkbridge.font.";

/** The page's own storage in Safari (this is not Obsidian, so App#saveLocalStorage does not exist). */
function disk(): Storage {
  return window.localStorage;
}

function read<T>(k: string): T | null {
  try {
    const v = disk().getItem(k);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

/** Returns false when storage is full or unavailable (e.g. private browsing). */
function write(k: string, v: unknown): boolean {
  try {
    if (v === null) disk().removeItem(k);
    else disk().setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

export const store = {
  creds: () => read<DeviceCreds>(K_DEV),
  setCreds: (c: DeviceCreds | null) => write(K_DEV, c),
  session: () => read<LocalSession>(K_SES),
  setSession: (s: LocalSession | null) => write(K_SES, s),
  prefs: () => read<Prefs>(K_PREF),
  setPrefs: (p: Prefs) => write(K_PREF, p),
  /** Handwriting fonts (base64), so text still renders while Obsidian is unreachable. */
  font: (id: FontId) => read<string>(K_FONT + id),
  setFont: (id: FontId, b64: string) => write(K_FONT + id, b64),
};

export function randomToken(n: number): string {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  const b = crypto.getRandomValues(new Uint8Array(n)); // available without a secure context
  let s = "";
  for (const x of b) s += a[x % 36];
  return s;
}
