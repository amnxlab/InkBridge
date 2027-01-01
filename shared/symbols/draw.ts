// What a placed symbol or a wire looks like, computed once and drawn by both the SVG exporter
// and the iPad canvas, so an exported diagram matches the screen.
import type { Stroke } from "../drawing";
import { apply, junctions, labelSpots, symbolBox, symbolMatrix, worldPorts, type Anchor, type Matrix } from "./geometry";
import { getSymbol } from "./index";
import type { SymbolDef } from "./types";

/** Line weight of symbols and wires relative to the stroke's base width. */
export const LINE_FACTOR = 0.6;
export const SYMBOL_FONT = "Arial, Helvetica, sans-serif";

export interface PlacedText {
  x: number;
  y: number;
  t: string;
  size: number;
  anchor: Anchor;
  /** Degrees; 0 or -90 (reads bottom to top). Text is drawn with its vertical middle on (x, y). */
  angle: number;
}

export interface SymbolLook {
  def: SymbolDef | null;
  m: Matrix;
  /** Line width in the symbol's local units. */
  lw: number;
  /** Stroked and filled path data, local units (draw with the matrix). */
  d: string;
  f: string;
  /** Every text, in world units. */
  texts: PlacedText[];
}

const PLACEHOLDER: SymbolDef = { id: "unknown.symbol", name: "Unknown symbol", cat: "system", group: "", w: 48, h: 48, d: "M0 0H48V48H0Z", ports: [] };

/** How a symbol stroke is drawn. A symbol this version does not know is shown as a box with its id. */
export function symbolLook(s: Stroke): SymbolLook {
  const known = getSymbol(s.sym);
  const def = known ?? PLACEHOLDER;
  const m = symbolMatrix(s, def);
  const k = s.scale ?? 1;
  const rot = s.rot ?? 0;
  // Text turns with the symbol for 90/270 (reading bottom to top) and stays upright otherwise.
  const vertical = rot === 90 || rot === 270;
  const swap = (rot === 180 || rot === 90) !== !!s.flip;
  const texts: PlacedText[] = [];
  for (const t of def.text ?? []) {
    const size = (t.s ?? 10) * k;
    const [x, y] = apply(m, t.x, t.y - (t.s ?? 10) * 0.35);
    const a = t.a ?? "middle";
    texts.push({ x, y, t: t.t, size, anchor: swap && a !== "middle" ? (a === "start" ? "end" : "start") : a, angle: vertical ? -90 : 0 });
  }
  if (!known) texts.push({ x: s.pts[0], y: s.pts[1], t: "?", size: 18 * k, anchor: "middle", angle: 0 }, { x: s.pts[0], y: s.pts[1] + 24 * k + 8, t: s.sym ?? "", size: 8, anchor: "middle", angle: 0 });
  const spots = labelSpots(s, def);
  const innerText = def.inner !== undefined ? (s.value ?? def.inner) : undefined;
  if (innerText) texts.push({ x: s.pts[0], y: s.pts[1], t: innerText, size: (def.innerSize ?? 12) * k, anchor: "middle", angle: 0 });
  const mid = (p: [number, number, Anchor]) => ({ x: p[0], y: p[1] - spots.size * 0.35, anchor: p[2] });
  if (s.label) texts.push({ ...mid(spots.label), t: s.label, size: spots.size, angle: 0 });
  if (s.value && def.inner === undefined) texts.push({ ...mid(spots.value), t: s.value, size: spots.size, angle: 0 });
  return { def: known ?? null, m, lw: lineWidth(s) / k, d: def.d, f: def.f ?? "", texts };
}

export const lineWidth = (s: Stroke) => Math.max(0.5, s.width * LINE_FACTOR);

/** Filled arrowheads at a wire's ends, world path data. */
export function wireHeads(s: Stroke): string {
  const p = s.pts, n = p.length;
  if (!s.arrow || n < 6) return "";
  const len = 5 + lineWidth(s) * 2.5, half = len * 0.42;
  const tri = (tx: number, ty: number, fx: number, fy: number) => {
    const dx = tx - fx, dy = ty - fy, l = Math.hypot(dx, dy) || 1;
    const ux = dx / l, uy = dy / l, bx = tx - ux * len, by = ty - uy * len;
    return `M${q(tx)} ${q(ty)}L${q(bx - uy * half)} ${q(by + ux * half)}L${q(bx + uy * half)} ${q(by - ux * half)}Z`;
  };
  let d = "";
  if (s.arrow & 1) d += tri(p[n - 3], p[n - 2], p[n - 6], p[n - 5]);
  if (s.arrow & 2) d += tri(p[0], p[1], p[3], p[4]);
  return d;
}

/** Wire centre line, world path data. */
export function wirePath(s: Stroke): string {
  const p = s.pts;
  let d = `M${q(p[0])} ${q(p[1])}`;
  for (let i = 3; i < p.length; i += 3) d += `L${q(p[i])} ${q(p[i + 1])}`;
  return d;
}

/** Junction dots of a drawing: where wires join each other or meet at one port. */
export function junctionDots(strokes: Stroke[]): { x: number; y: number; r: number }[] {
  const wires = strokes.filter((s) => s.kind === "wire");
  if (wires.length < 2) return [];
  const ports: { x: number; y: number }[] = [];
  for (const s of strokes) {
    if (s.kind !== "symbol") continue;
    const def = getSymbol(s.sym);
    if (def) ports.push(...worldPorts(s, def));
  }
  const width = Math.max(...wires.map(lineWidth));
  return junctions(wires, ports).map(([x, y]) => ({ x, y, r: Math.max(2.5, width * 1.9) }));
}

/** World box of a symbol including its designator, value and inner text (estimated widths). */
export function symbolBounds(s: Stroke): { x: number; y: number; w: number; h: number } {
  const look = symbolLook(s);
  const def = look.def ?? PLACEHOLDER;
  const b = symbolBox(s, def);
  let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
  for (const t of look.texts) {
    const w = textWidth(t.t, t.size);
    const along0 = t.anchor === "start" ? 0 : t.anchor === "end" ? -w : -w / 2;
    if (t.angle === 0) {
      x0 = Math.min(x0, t.x + along0); x1 = Math.max(x1, t.x + along0 + w);
      y0 = Math.min(y0, t.y - t.size * 0.6); y1 = Math.max(y1, t.y + t.size * 0.6);
    } else {
      y0 = Math.min(y0, t.y - along0 - w); y1 = Math.max(y1, t.y - along0);
      x0 = Math.min(x0, t.x - t.size * 0.6); x1 = Math.max(x1, t.x + t.size * 0.6);
    }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Rough width of sans-serif text (no font metrics needed for bounds). */
export function textWidth(t: string, size: number): number {
  let w = 0;
  for (const c of t) {
    if (/\p{M}/u.test(c)) continue;
    w += /[il.,:;|!'Iǀ1ft()[\]]/.test(c) ? 0.3 : /[mwMW]/.test(c) ? 0.85 : /[A-Z0-9]/.test(c) ? 0.64 : 0.54;
  }
  return w * size;
}

const q = (v: number) => Math.round(v * 100) / 100;
