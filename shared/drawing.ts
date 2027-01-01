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
 *  - "symbol": an engineering symbol from the library; pts = [centreX, centreY, 0]
 *  - "wire":  an orthogonal connection; pts are its corner points, optionally tied to symbol ports
 *  - "math":  a typeset equation: its LaTeX source plus the glyph outline to draw; pts = [left, top, 0]
 */
export type StrokeKind = "hl" | "shape" | "text" | "symbol" | "wire" | "math";
const KINDS: readonly string[] = ["hl", "shape", "text", "symbol", "wire", "math"];

/** Sticky-note paper colours. Absent = yellow (what every note was before colours existed). */
export const NOTE_COLOR_IDS = ["yellow", "orange", "pink", "purple", "blue", "green"] as const;
export type NoteColor = (typeof NOTE_COLOR_IDS)[number];

/** A wire end tied to a symbol's port, so the wire follows when the symbol moves. */
export interface PortRef { id: string; port: string }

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
  /** kind "text": the text (may contain line breaks). kind "math": the LaTeX source. */
  text?: string;
  /** kind "text": font. */
  font?: FontId;
  /** kind "text": font size in world units. kind "math": world units per em. */
  size?: number;
  /** kind "text": draw it as a sticky note (pale card behind dark text). */
  note?: boolean;
  /** Sticky note: paper colour (absent = yellow). */
  fill?: NoteColor;
  /** Sticky note: card width in world units; the text wraps inside it. Absent = as wide as the text. */
  nw?: number;
  /** kind "math": filled glyph outline in em units, origin at the top-left (absolute M/L/Q/C/Z only). */
  d?: string;
  /** kind "math": outline width and height in em units. */
  dim?: [number, number];
  /** kind "symbol": library id, e.g. "analog.resistor-iec". */
  sym?: string;
  /** kind "symbol": rotation in degrees, clockwise. */
  rot?: 0 | 90 | 180 | 270;
  /** kind "symbol": mirrored left-right (before rotation). */
  flip?: boolean;
  /** kind "symbol": size factor (1 = library size). */
  scale?: number;
  /** kind "symbol": designator (R1, U3) and value (10 kΩ, ATmega328P). */
  label?: string;
  value?: string;
  /** kind "wire": ends tied to symbol ports. */
  from?: PortRef;
  to?: PortRef;
  /** kind "wire": arrowheads: 1 at the end, 2 at the start, 3 at both. */
  arrow?: 1 | 2 | 3;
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
  maxLabelChars: 40,
  maxTexChars: 1_000,
  maxMathPath: 400_000,
  minNoteWidth: 60,
  maxNoteWidth: 4_000,
  minSymbolScale: 0.25,
  maxSymbolScale: 8,
};

export const SYMBOL_ID_RE = /^[a-z]+\.[a-z0-9-]{1,48}$/;
/** An equation outline: absolute move/line/quadratic/cubic/close commands and numbers, nothing else. */
export const MATH_PATH_RE = /^[MLQCZ0-9 .,-]*$/;
const PORT_RE = /^[A-Za-z0-9+\-_.'/]{1,24}$/;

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
  if (v.kind !== undefined && (typeof v.kind !== "string" || !KINDS.includes(v.kind))) fail("bad stroke kind");
  const kind = v.kind as StrokeKind | undefined;
  const pts = v.pts;
  if (!Array.isArray(pts) || pts.length === 0 || pts.length % 3 !== 0) fail("bad stroke points");
  if ((kind === "text" || kind === "symbol" || kind === "math") && pts.length !== 3) fail("text, symbols and equations need exactly one anchor point");
  if (kind === "wire" && pts.length < 6) fail("a wire needs two points");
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
    if (v.note === true) {
      out.note = true;
      if (v.fill !== undefined && v.fill !== "yellow") {
        if (typeof v.fill !== "string" || !(NOTE_COLOR_IDS as readonly string[]).includes(v.fill)) fail("bad note colour");
        out.fill = v.fill as NoteColor;
      }
      if (v.nw !== undefined) out.nw = finite(v.nw, "note width", LIMITS.minNoteWidth, LIMITS.maxNoteWidth);
    }
  }
  if (kind === "math") {
    const tex = cleanText(v.text).trim();
    if (!tex || tex.length > LIMITS.maxTexChars) fail("bad equation source");
    if (typeof v.d !== "string" || v.d.length > LIMITS.maxMathPath || !MATH_PATH_RE.test(v.d)) fail("bad equation outline");
    if (!Array.isArray(v.dim) || v.dim.length !== 2) fail("bad equation size");
    out.text = tex;
    out.d = v.d;
    out.dim = [finite(v.dim[0], "equation width", 0, 1000), finite(v.dim[1], "equation height", 0, 1000)];
    out.size = finite(v.size, "size", LIMITS.minFontSize, LIMITS.maxFontSize);
  }
  if (kind === "symbol") {
    if (typeof v.sym !== "string" || !SYMBOL_ID_RE.test(v.sym)) fail("bad symbol id");
    out.sym = v.sym;
    if (v.rot !== undefined && v.rot !== 0) {
      if (v.rot !== 90 && v.rot !== 180 && v.rot !== 270) fail("bad rotation");
      out.rot = v.rot;
    }
    if (v.flip === true) out.flip = true;
    if (v.scale !== undefined && v.scale !== 1) out.scale = finite(v.scale, "scale", LIMITS.minSymbolScale, LIMITS.maxSymbolScale);
    const label = cleanLabel(v.label), value = cleanLabel(v.value);
    if (label) out.label = label;
    if (value) out.value = value;
  }
  if (kind === "wire") {
    const from = portRef(v.from), to = portRef(v.to);
    if (from) out.from = from;
    if (to) out.to = to;
    if (v.arrow !== undefined) {
      if (v.arrow !== 1 && v.arrow !== 2 && v.arrow !== 3) fail("bad arrow");
      out.arrow = v.arrow;
    }
  }
  return out;
}

/** Designators and values: one line, no control characters, short. */
export function cleanLabel(v: unknown): string {
  if (v === undefined || v === null) return "";
  return cleanText(v).replace(/\n/g, " ").trim().slice(0, LIMITS.maxLabelChars);
}

function portRef(v: unknown): PortRef | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v) || typeof v.id !== "string" || !STROKE_ID_RE.test(v.id) || typeof v.port !== "string" || !PORT_RE.test(v.port)) fail("bad port reference");
  return { id: v.id, port: v.port };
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
    if (s.kind === "text" || s.kind === "math") {
      out.size = q(clamp((s.size ?? 24) * k, LIMITS.minFontSize, LIMITS.maxFontSize));
      if (s.nw !== undefined) out.nw = q(clamp(s.nw * k, LIMITS.minNoteWidth, LIMITS.maxNoteWidth));
    } else if (s.kind === "symbol") {
      const sc = q(clamp((s.scale ?? 1) * k, LIMITS.minSymbolScale, LIMITS.maxSymbolScale));
      if (sc === 1) delete out.scale;
      else out.scale = sc;
    } else if (s.kind !== "wire") out.width = q(clamp(s.width * k, LIMITS.minWidth, LIMITS.maxWidth));
    return out;
  });
}

/** Space between a sticky note's edge and its text. */
export function notePad(size: number): number {
  return Math.max(6, size * 0.45);
}

/**
 * Stretch strokes along x and/or y about (ax, ay) (the side handles of a selection). Freehand ink and
 * shapes stretch point by point; a sticky note gets wider or narrower and its text re-wraps.
 * Anything else (text, equations, symbols, wires) only moves, so it never comes out distorted.
 */
export function stretchStrokes(strokes: Stroke[], ax: number, ay: number, kx: number, ky: number): Stroke[] {
  const q = (n: number) => Math.round(n * 100) / 100;
  const lim = (n: number) => Math.min(LIMITS.maxCoord, Math.max(-LIMITS.maxCoord, n));
  return strokes.map((s) => {
    const free = !s.kind || s.kind === "hl" || s.kind === "shape";
    if (free) {
      const pts = s.pts.slice();
      for (let i = 0; i < pts.length; i += 3) {
        pts[i] = q(lim(ax + (pts[i] - ax) * kx));
        pts[i + 1] = q(lim(ay + (pts[i + 1] - ay) * ky));
      }
      return { ...s, pts };
    }
    if (s.kind === "text" && s.note && s.nw !== undefined && kx !== 1) {
      const nw = q(Math.min(LIMITS.maxNoteWidth, Math.max(LIMITS.minNoteWidth, s.nw * kx)));
      // Both card edges map through the stretch, so the edge on the anchor side stays put.
      const pad = notePad(s.size ?? 24);
      const left = ax + (s.pts[0] - pad - ax) * kx;
      const pts = s.pts.slice();
      pts[0] = q(lim(left + pad));
      return { ...s, nw, pts };
    }
    return s;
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
