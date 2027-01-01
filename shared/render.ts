// Stroke geometry shared by the iPad canvas and the SVG exporter, so the
// exported SVG looks exactly like what was drawn.
import { getStroke } from "perfect-freehand";
import { DRAWING_ID_RE, notePad, type InkDrawing, type NoteColor, type Stroke } from "./drawing";
import { junctionDots, lineWidth, symbolBounds, symbolLook, SYMBOL_FONT, wireHeads, wirePath, type PlacedText } from "./symbols/draw";
import { estimateTextBox, textLines, type TextLayout } from "./text";

export const GRID_SIZE = 32;
export const AUTO_INK_LIGHT = "#1f2328"; // auto ink on light backgrounds
export const AUTO_INK_DARK = "#e6e6e6"; // auto ink on dark backgrounds
/** Highlighter ink opacity. */
export const HL_OPACITY = 0.35;
/** Outline width of shapes relative to the stroke's base width. */
export const SHAPE_WIDTH = 1.5;
/** Sticky notes: a pale card with dark text, the same in light and dark themes. */
export const NOTE_COLORS: Record<NoteColor, { fill: string; edge: string; name: string }> = {
  yellow: { fill: "#fff1a8", edge: "#e3cf6a", name: "Yellow" },
  orange: { fill: "#ffd9b0", edge: "#e8ad6c", name: "Orange" },
  pink: { fill: "#ffd3e2", edge: "#e79ab6", name: "Pink" },
  purple: { fill: "#e4dcff", edge: "#b3a2ea", name: "Lavender" },
  blue: { fill: "#cfe6ff", edge: "#8fbbe8", name: "Blue" },
  green: { fill: "#d6f3cf", edge: "#9ccf92", name: "Green" },
};
export const NOTE_INK = "#1f2328";
export const noteColors = (s: Stroke) => NOTE_COLORS[s.fill ?? "yellow"] ?? NOTE_COLORS.yellow;

/**
 * The card behind a sticky note, around its text box. A note with a set width (nw) is exactly that
 * wide and at least a little taller than wide-ish, so it reads as a note even with one word on it.
 */
export function noteRect(b: Box, size: number, nw?: number): Box {
  const pad = notePad(size);
  if (nw === undefined) return { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
  return { x: b.x - pad, y: b.y - pad, w: nw, h: Math.max(b.h + 2 * pad, nw * 0.62) };
}

/** Box of an equation: pts = top-left, dim = em size. */
export function mathBox(s: Stroke): Box {
  const k = s.size ?? 24, d = s.dim ?? [1, 1];
  return { x: s.pts[0], y: s.pts[1], w: d[0] * k, h: d[1] * k };
}

const r = (n: number) => Math.round(n * 100) / 100;

function toPoints(s: Stroke): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < s.pts.length; i += 3) out.push([s.pts[i], s.pts[i + 1], s.pts[i + 2]]);
  return out;
}

/** Filled outline of a pen or highlighter stroke as an SVG path string (also valid input for canvas Path2D). */
export function strokePath(s: Stroke, complete = true): string {
  const hl = s.kind === "hl";
  const outline = getStroke(toPoints(s), {
    size: s.width * 2,
    thinning: hl ? 0 : s.pen ? 0.6 : 0.35,
    smoothing: 0.5,
    streamline: hl ? 0.5 : 0.35,
    simulatePressure: !hl && !s.pen,
    start: { cap: true, taper: 0 },
    end: { cap: true, taper: 0 },
    last: complete,
  });
  return outlineToPath(outline);
}

/** Centre line of a shape (straight segments through its points), to be stroked. */
export function shapePath(s: Stroke): string {
  const p = s.pts;
  let d = `M${r(p[0])},${r(p[1])}`;
  if (p.length === 3) return d + `L${r(p[0] + 0.01)},${r(p[1])}`;
  for (let i = 3; i < p.length; i += 3) d += `L${r(p[i])},${r(p[i + 1])}`;
  return d;
}

function outlineToPath(pts: number[][]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n < 3) {
    const [x, y] = pts[0];
    return `M${r(x)},${r(y)}Z`;
  }
  // Quadratic curves through midpoints: smooth outline with few path commands.
  let d = `M${r(pts[0][0])},${r(pts[0][1])}Q`;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % n];
    d += `${r(x0)},${r(y0)} ${r((x0 + x1) / 2)},${r((y0 + y1) / 2)} `;
  }
  return d.trimEnd() + "Z";
}

export interface Box { x: number; y: number; w: number; h: number }

/** Lays out a text stroke with its font; null when the font is unavailable. */
export type TextRenderer = (s: Stroke) => TextLayout | null;

export function strokesBounds(strokes: Stroke[], text?: TextRenderer): Box | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const s of strokes) {
    if (s.kind === "text") {
      const t = text?.(s) ?? estimateTextBox(s);
      const b = s.note ? noteRect(t, s.size ?? 24, s.nw) : t;
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
      continue;
    }
    if (s.kind === "math") {
      const b = mathBox(s);
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
      continue;
    }
    if (s.kind === "symbol") {
      const b = symbolBounds(s);
      minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
      continue;
    }
    const pad = s.kind === "wire" ? lineWidth(s) * 3 + 4 : s.width * (s.kind === "shape" ? SHAPE_WIDTH : 1.5);
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = s.pts[i], y = s.pts[i + 1];
      if (x - pad < minX) minX = x - pad;
      if (y - pad < minY) minY = y - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y + pad > maxY) maxY = y + pad;
    }
  }
  if (!Number.isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export interface SvgOptions {
  /** CSS px that the full canvas width (doc.width) maps to. */
  exportWidth: number;
  /** Shown while a brand-new drawing has no strokes yet. */
  placeholder?: string;
  /** Turns text strokes into glyph outlines. Without it text is written as an SVG <text> element. */
  text?: TextRenderer;
}

/**
 * Render a drawing to a standalone SVG. Only numbers and validated colours are
 * interpolated, so the output cannot carry script or markup from the input.
 */
export function renderSvg(doc: InkDrawing, opts: SvgOptions): string {
  const scale = Math.max(0.05, Math.min(4, opts.exportWidth / Math.max(1, doc.width)));
  const layouts = new Map<string, TextLayout | null>();
  const text: TextRenderer = (s) => {
    if (!layouts.has(s.id)) layouts.set(s.id, opts.text?.(s) ?? null);
    return layouts.get(s.id)!;
  };
  const box = strokesBounds(doc.strokes, text);
  const head = `<?xml version="1.0" encoding="UTF-8"?>\n<!-- InkBridge drawing ${doc.id} rev ${doc.rev}. Editable source: ${doc.id}.json -->\n`;
  // The flag: which drawing this picture is, so it stays editable even if the file is renamed.
  // doc.id is validated against DRAWING_ID_RE, so it is plain letters and digits.
  const flag = DRAWING_ID_RE.test(doc.id) ? ` data-inkbridge-id="${doc.id}"` : "";
  if (!box) {
    const label = opts.placeholder ?? "Empty InkBridge drawing";
    const w = Math.round(opts.exportWidth), h = 96;
    return head +
      `<svg xmlns="http://www.w3.org/2000/svg"${flag} width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="8" fill="none" stroke="#8b8b8b" stroke-opacity="0.6" stroke-dasharray="6 6"/>` +
      `<text x="${w / 2}" y="${h / 2 + 5}" text-anchor="middle" font-family="system-ui,sans-serif" font-size="15" fill="#8b8b8b">${escapeText(label)}</text></svg>\n`;
  }
  const m = 12; // margin in world units
  const vb = { x: Math.floor(box.x - m), y: Math.floor(box.y - m), w: Math.ceil(box.w + 2 * m), h: Math.ceil(box.h + 2 * m) };
  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg"${flag} width="${Math.ceil(vb.w * scale)}" height="${Math.ceil(vb.h * scale)}" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}">`,
    `<style>.a{fill:${AUTO_INK_LIGHT}}.s{stroke:${AUTO_INK_LIGHT}}@media (prefers-color-scheme:dark){.a{fill:${AUTO_INK_DARK}}.s{stroke:${AUTO_INK_DARK}}}</style>`,
  );
  if (doc.exportGrid) {
    out.push(
      `<defs><pattern id="g" width="${GRID_SIZE}" height="${GRID_SIZE}" patternUnits="userSpaceOnUse">` +
        `<path d="M${GRID_SIZE} 0H0V${GRID_SIZE}" fill="none" stroke="#8b8b8b" stroke-opacity="0.35" stroke-width="1"/></pattern></defs>`,
      `<rect x="${vb.x}" y="${vb.y}" width="${vb.w}" height="${vb.h}" fill="url(#g)"/>`,
    );
  }
  const fill = (s: Stroke) => (s.color === "auto" ? `class="a"` : `fill="${s.color}"`);
  const line = (s: Stroke) => (s.color === "auto" ? `class="s"` : `stroke="${s.color}"`);
  for (const s of doc.strokes) {
    if (s.kind === "symbol") {
      const look = symbolLook(s);
      out.push(`<g transform="matrix(${look.m.map(r).join(" ")})"><path ${line(s)} fill="none" stroke-width="${r(look.lw)}" stroke-linecap="round" stroke-linejoin="round" d="${look.d}"/>` +
        (look.f ? `<path ${fill(s)} d="${look.f}"/>` : "") + `</g>`);
      for (const t of look.texts) out.push(symbolText(t, fill(s)));
    } else if (s.kind === "wire") {
      out.push(`<path ${line(s)} fill="none" stroke-width="${r(lineWidth(s))}" stroke-linecap="round" stroke-linejoin="round" d="${wirePath(s)}"/>`);
      const h = wireHeads(s);
      if (h) out.push(`<path ${fill(s)} d="${h}"/>`);
    } else if (s.kind === "shape") {
      const stroke = s.color === "auto" ? `class="s"` : `stroke="${s.color}"`;
      out.push(`<path ${stroke} fill="none" stroke-width="${r(s.width * SHAPE_WIDTH)}" stroke-linecap="round" stroke-linejoin="round" d="${shapePath(s)}"/>`);
    } else if (s.kind === "math") {
      // The outline was checked against MATH_PATH_RE (commands and numbers only) when the stroke was validated.
      if (s.d) out.push(`<path ${fill(s)} transform="matrix(${r(s.size ?? 24)} 0 0 ${r(s.size ?? 24)} ${r(s.pts[0])} ${r(s.pts[1])})" d="${s.d}"/>`);
    } else if (s.kind === "text") {
      const t = text(s);
      const ink = s.note && s.color === "auto" ? `fill="${NOTE_INK}"` : fill(s);
      if (s.note) {
        const n = noteRect(t ?? estimateTextBox(s), s.size ?? 24, s.nw);
        const c = noteColors(s);
        out.push(`<rect x="${r(n.x)}" y="${r(n.y)}" width="${r(n.w)}" height="${r(n.h)}" rx="${r(Math.min(10, n.h * 0.12))}" fill="${c.fill}" stroke="${c.edge}" stroke-width="1"/>`);
      }
      if (t) {
        if (t.d) out.push(`<path ${ink} d="${t.d}"/>`);
      } else out.push(textElement(s, ink));
    } else {
      const d = strokePath(s);
      if (!d) continue;
      out.push(s.kind === "hl" ? `<path ${fill(s)} fill-opacity="${HL_OPACITY}" d="${d}"/>` : `<path ${fill(s)} d="${d}"/>`);
    }
  }
  const dots = junctionDots(doc.strokes);
  if (dots.length) out.push(`<path class="a" d="${dots.map((p) => `M${r(p.x - p.r)} ${r(p.y)}a${r(p.r)} ${r(p.r)} 0 1 0 ${r(2 * p.r)} 0a${r(p.r)} ${r(p.r)} 0 1 0 ${r(-2 * p.r)} 0Z`).join("")}"/>`);
  out.push("</svg>");
  return head + out.join("\n") + "\n";
}

/** A symbol's pin name, designator or value as real, escaped SVG text. */
function symbolText(t: PlacedText, fill: string): string {
  const turn = t.angle ? ` transform="rotate(${t.angle} ${r(t.x)} ${r(t.y)})"` : "";
  return `<text ${fill} x="${r(t.x)}" y="${r(t.y)}" font-family="${SYMBOL_FONT}" font-size="${r(t.size)}" text-anchor="${t.anchor}" dominant-baseline="central"${turn}>${escapeText(t.t)}</text>`;
}

/** Fallback when the font is unavailable: real text, escaped, one <tspan> per line. */
function textElement(s: Stroke, fill: string): string {
  const size = s.size ?? 24;
  const lines = textLines(s, (t) => [...t].length * size * 0.5);
  const spans = lines.map((l, i) => `<tspan x="${r(s.pts[0])}" dy="${i === 0 ? 0 : r(size * 1.3)}">${escapeText(l)}</tspan>`).join("");
  return `<text ${fill} x="${r(s.pts[0])}" y="${r(s.pts[1])}" font-family="Kalam, Caveat, cursive" font-size="${r(size)}" xml:space="preserve">${spans}</text>`;
}

function escapeText(s: string): string {
  return s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
