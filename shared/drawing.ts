// Editable drawing format shared by the Obsidian plugin and the iPad companion.
// The JSON document is the source of truth; the SVG is always regenerated from it.

export const DRAWING_FORMAT = "inkbridge";
export const DRAWING_VERSION = 1;

/** Ink colour: a fixed sRGB hex colour, or "auto" (dark ink on light themes, light ink on dark themes). */
export type InkColor = "auto" | `#${string}`;
export type Background = "blank" | "grid";

/**
 * What a stroke is. Absent = freehand pen ink (the original kind, so older drawings stay valid).
 *  - "hl":    highlighter: freehand, constant width, translucent
 *  - "shape": straight segments through pts (line, arrow, rectangle, ellipse), drawn as an outline
 *  - "text":  recognised handwriting redrawn in a handwriting font; pts = [x, baselineY, 0]
 */
export type StrokeKind = "hl" | "shape" | "text";

/** Handwriting fonts bundled with InkBridge (see assets/fonts). */
export const FONT_IDS = ["kalam", "caveat", "patrick-hand", "indie-flower"] as const;
export type FontId = (typeof FONT_IDS)[number];
export const DEFAULT_FONT: FontId = "kalam";

export interface Stroke {
  /** Unique within the drawing. */
  id: string;
  /** Creation time (ms since epoch). Strokes are painted in ascending `t` order. */
  t: number;
  color: InkColor;
  /** Base pen width in world units (1 unit = 1 CSS px of the canvas at zoom 1). */
  width: number;
  /** True when pts carry real pressure from a pen; false means pressure is simulated. */
  pen: boolean;
  /** Flat [x, y, pressure, x, y, pressure, ...] list in world units, pressure 0..1. */
  pts: number[];
  kind?: StrokeKind;
  /** kind "text": the text (may contain line breaks). */
  text?: string;
  /** kind "text": font. */
  font?: FontId;
  /** kind "text": font size in world units. */
  size?: number;
  /** kind "text": draw it as a sticky note (pale card behind dark text). */
  note?: boolean;
}

export interface InkDrawing {
  format: typeof DRAWING_FORMAT;
  v: typeof DRAWING_VERSION;
  id: string;
  /** Committed revision. 0 = never committed. Each Finish increments it. */
  rev: number;
  created: number;
  modified: number;
  /** Canvas size (CSS px) when the drawing was created; used to scale the export. */
  width: number;
  height: number;
  bg: Background;
  /** Draw the grid into the exported SVG. */
  exportGrid: boolean;
  strokes: Stroke[];
}

export type StrokeOp =
  | { op: "add"; strokes: Stroke[] }
  | { op: "remove"; ids: string[] };

// ---- limits (network input is untrusted) ----
export const LIMITS = {
  maxStrokes: 20_000,
  maxPointsPerStroke: 30_000,
  maxTotalPoints: 1_500_000,
  maxOpsPerBatch: 500,
  maxCoord: 1_000_000,
  minWidth: 0.25,
  maxWidth: 80,
  maxCanvas: 20_000,
  maxTextChars: 2_000,
  maxTextLines: 40,
  minFontSize: 4,
  maxFontSize: 400,
};

export const DRAWING_ID_RE = /^ink_[a-z0-9]{6,24}$/;
export const STROKE_ID_RE = /^[a-z0-9]{4,32}$/;
const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function isDrawingId(v: unknown): v is string {
  return typeof v === "string" && DRAWING_ID_RE.test(v);
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
/** Random id from a caller-supplied CSPRNG fill (crypto.getRandomValues in both runtimes). */
export function randomId(length: number, fill: (a: Uint8Array) => Uint8Array): string {
  const bytes = fill(new Uint8Array(length));
  let s = "";
  // 36 does not divide 256 evenly; reject bytes >= 252 to stay unbiased.
  for (let i = 0; i < length; i++) {
    let b = bytes[i];
    while (b >= 252) b = fill(new Uint8Array(1))[0];
    s += ALPHABET[b % 36];
  }
  return s;
}

export function newDrawingId(fill: (a: Uint8Array) => Uint8Array): string {
  return "ink_" + randomId(10, fill);
}

export function emptyDrawing(id: string, width: number, height: number, bg: Background, exportGrid: boolean, now = Date.now()): InkDrawing {
  return { format: DRAWING_FORMAT, v: DRAWING_VERSION, id, rev: 0, created: now, modified: now, width, height, bg, exportGrid, strokes: [] };
}

// ---- validation ----
export class ValidationError extends Error {}

function fail(msg: string): never {
  throw new ValidationError(msg);
}
function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function finite(v: unknown, name: string, min = -Infinity, max = Infinity): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) fail(`${name} out of range`);
  return v;
}

export function validateColor(v: unknown): InkColor {
  if (v === "auto") return "auto";
  if (typeof v === "string" && HEX_COLOR_RE.test(v)) return v.toLowerCase() as InkColor;
  fail("bad color");
}

/** Control and bidi-override characters that never belong in drawing text (line breaks are handled separately). */
function isBadTextChar(c: number): boolean {
  return (c <= 0x1f && c !== 0x0a) || (c >= 0x7f && c <= 0x9f) || c === 0x200e || c === 0x200f || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069);
}

/** Text from the network: no control characters except line breaks, bounded length and line count. */
export function cleanText(v: unknown): string {
  if (typeof v !== "string") fail("bad text");
  const t = Array.from(v.replace(/\r\n?/g, "\n")).filter((ch) => !isBadTextChar(ch.codePointAt(0) ?? 0)).join("").slice(0, LIMITS.maxTextChars);
  const lines = t.split("\n");
  return (lines.length > LIMITS.maxTextLines ? lines.slice(0, LIMITS.maxTextLines) : lines).join("\n");
}

export function isFontId(v: unknown): v is FontId {
  return typeof v === "string" && (FONT_IDS as readonly string[]).includes(v);
}

export function validateStroke(v: unknown): Stroke {
  if (!isObj(v)) fail("stroke must be an object");
  if (typeof v.id !== "string" || !STROKE_ID_RE.test(v.id)) fail("bad stroke id");
  if (v.kind !== undefined && v.kind !== "hl" && v.kind !== "shape" && v.kind !== "text") fail("bad stroke kind");
  const kind = v.kind;
  const pts = v.pts;
  if (!Array.isArray(pts) || pts.length === 0 || pts.length % 3 !== 0) fail("bad stroke points");
  if (kind === "text" && pts.length !== 3) fail("text needs exactly one anchor point");
  if (pts.length / 3 > LIMITS.maxPointsPerStroke) fail("stroke too long");
  const clean = new Array<number>(pts.length);
  for (let i = 0; i < pts.length; i += 3) {
    clean[i] = finite(pts[i], "x", -LIMITS.maxCoord, LIMITS.maxCoord);
    clean[i + 1] = finite(pts[i + 1], "y", -LIMITS.maxCoord, LIMITS.maxCoord);
    clean[i + 2] = finite(pts[i + 2], "pressure", 0, 1);
  }
  const out: Stroke = {
    id: v.id,
    t: finite(v.t, "t", 0),
    color: validateColor(v.color),
    width: finite(v.width, "width", LIMITS.minWidth, LIMITS.maxWidth),
    pen: v.pen === true,
    pts: clean,
  };
  if (kind) out.kind = kind;
  if (kind === "text") {
    const text = cleanText(v.text);
    if (!text.trim()) fail("empty text");
    out.text = text;
    out.font = isFontId(v.font) ? v.font : DEFAULT_FONT;
    out.size = finite(v.size, "size", LIMITS.minFontSize, LIMITS.maxFontSize);
    if (v.note === true) out.note = true;
  }
  return out;
}

/**
 * Move and/or scale strokes: every point maps to (ax + (x - ax) * k + dx, ay + (y - ay) * k + dy).
 * Ids, times and colours are kept; widths and text sizes scale with k (within LIMITS).
 */
export function transformStrokes(strokes: Stroke[], ax: number, ay: number, k: number, dx: number, dy: number): Stroke[] {
  const q = (n: number) => Math.round(n * 100) / 100;
  const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
  const lim = (n: number) => clamp(n, -LIMITS.maxCoord, LIMITS.maxCoord);
  return strokes.map((s) => {
    const pts = s.pts.slice();
    for (let i = 0; i < pts.length; i += 3) {
      pts[i] = q(lim(ax + (pts[i] - ax) * k + dx));
      pts[i + 1] = q(lim(ay + (pts[i + 1] - ay) * k + dy));
    }
    const out: Stroke = { ...s, pts };
    if (s.kind === "text") out.size = q(clamp((s.size ?? 24) * k, LIMITS.minFontSize, LIMITS.maxFontSize));
    else out.width = q(clamp(s.width * k, LIMITS.minWidth, LIMITS.maxWidth));
    return out;
  });
}

export function validateOps(v: unknown): StrokeOp[] {
  if (!Array.isArray(v) || v.length > LIMITS.maxOpsPerBatch) fail("bad ops");
  return v.map((o): StrokeOp => {
    if (!isObj(o)) fail("op must be an object");
    if (o.op === "add") {
      if (!Array.isArray(o.strokes) || o.strokes.length > LIMITS.maxOpsPerBatch) fail("bad add op");
      return { op: "add", strokes: o.strokes.map(validateStroke) };
    }
    if (o.op === "remove") {
      if (!Array.isArray(o.ids) || o.ids.length > LIMITS.maxStrokes) fail("bad remove op");
      for (const id of o.ids) if (typeof id !== "string" || !STROKE_ID_RE.test(id)) fail("bad stroke id");
      return { op: "remove", ids: o.ids as string[] };
    }
    fail("unknown op");
  });
}

export function validateDrawing(v: unknown): InkDrawing {
  if (!isObj(v)) fail("drawing must be an object");
  if (v.format !== DRAWING_FORMAT) fail("not an InkBridge drawing");
  if (v.v !== DRAWING_VERSION) fail("unsupported drawing version");
  if (!isDrawingId(v.id)) fail("bad drawing id");
  if (!Array.isArray(v.strokes) || v.strokes.length > LIMITS.maxStrokes) fail("bad strokes");
  const strokes = v.strokes.map(validateStroke);
  let total = 0;
  const seen = new Set<string>();
  for (const s of strokes) {
    total += s.pts.length / 3;
    if (seen.has(s.id)) fail("duplicate stroke id");
    seen.add(s.id);
  }
  if (total > LIMITS.maxTotalPoints) fail("drawing too large");
  return {
    format: DRAWING_FORMAT,
    v: DRAWING_VERSION,
    id: v.id,
    rev: Math.floor(finite(v.rev, "rev", 0)),
    created: finite(v.created, "created", 0),
    modified: finite(v.modified, "modified", 0),
    width: finite(v.width, "width", 1, LIMITS.maxCanvas),
    height: finite(v.height, "height", 1, LIMITS.maxCanvas),
    bg: v.bg === "grid" ? "grid" : "blank",
    exportGrid: v.exportGrid === true,
    strokes: sortStrokes(strokes),
  };
}

export function sortStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Apply ops in place. Adding an existing id replaces it; removing an unknown id is a no-op (idempotent). */
export function applyOps(doc: InkDrawing, ops: StrokeOp[]): void {
  const byId = new Map(doc.strokes.map((s) => [s.id, s] as const));
  for (const op of ops) {
    if (op.op === "add") for (const s of op.strokes) byId.set(s.id, s);
    else for (const id of op.ids) byId.delete(id);
  }
  if (byId.size > LIMITS.maxStrokes) throw new ValidationError("too many strokes");
  doc.strokes = sortStrokes([...byId.values()]);
}

export function totalPoints(doc: InkDrawing): number {
  let n = 0;
  for (const s of doc.strokes) n += s.pts.length / 3;
  return n;
}
