// Small helpers for writing symbol geometry as SVG path data.
import type { CategoryId, Port, Std, SymText, SymbolDef } from "./types";

const n = (v: number) => String(Math.round(v * 100) / 100);

/** Straight segment. */
export const L = (x1: number, y1: number, x2: number, y2: number) => `M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`;
/** Polyline through [x, y, x, y, ...]; closed with z when `close`. */
export function P(pts: number[], close = false): string {
  let d = `M${n(pts[0])} ${n(pts[1])}`;
  for (let i = 2; i < pts.length; i += 2) d += `L${n(pts[i])} ${n(pts[i + 1])}`;
  return close ? d + "Z" : d;
}
export const R = (x: number, y: number, w: number, h: number) => P([x, y, x + w, y, x + w, y + h, x, y + h], true);
/** Rounded rectangle. */
export function RR(x: number, y: number, w: number, h: number, r: number): string {
  return `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;
}
export const C = (cx: number, cy: number, r: number) =>
  `M${n(cx - r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 0 ${n(cx + r)} ${n(cy)}A${n(r)} ${n(r)} 0 1 0 ${n(cx - r)} ${n(cy)}Z`;
/** Ellipse. */
export const E = (cx: number, cy: number, rx: number, ry: number) =>
  `M${n(cx - rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx + rx)} ${n(cy)}A${n(rx)} ${n(ry)} 0 1 0 ${n(cx - rx)} ${n(cy)}Z`;
/** Circular arc from angle a0 to a1 (degrees, clockwise from +x since y points down). */
export function A(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  const large = Math.abs(a1 - a0) > 180 ? 1 : 0;
  const sweep = a1 > a0 ? 1 : 0;
  return `M${n(x0)} ${n(y0)}A${n(r)} ${n(r)} 0 ${large} ${sweep} ${n(x1)} ${n(y1)}`;
}
/** Filled dot. */
export const dot = (x: number, y: number, r = 2.5) => C(x, y, r);
/** Solid arrowhead with its tip at (x, y), pointing along angle (degrees). */
export function head(x: number, y: number, angle: number, len = 7, half = 3): string {
  const a = (angle * Math.PI) / 180;
  const bx = x - len * Math.cos(a), by = y - len * Math.sin(a);
  const px = -Math.sin(a) * half, py = Math.cos(a) * half;
  return P([x, y, bx + px, by + py, bx - px, by - py], true);
}
/** Line with an open arrowhead at (x2, y2). */
export function arrowLine(x1: number, y1: number, x2: number, y2: number, len = 6): string {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const s = 0.45;
  return L(x1, y1, x2, y2) + L(x2, y2, x2 - len * Math.cos(a - s), y2 - len * Math.sin(a - s)) + L(x2, y2, x2 - len * Math.cos(a + s), y2 - len * Math.sin(a + s));
}
/** One period of a sine wave across [x, x + w], amplitude a, centred on y. */
export function sine(x: number, y: number, w: number, a: number): string {
  const q = w / 4;
  return `M${n(x)} ${n(y)}C${n(x + q * 0.55)} ${n(y - a)} ${n(x + q * 1.45)} ${n(y - a)} ${n(x + 2 * q)} ${n(y)}C${n(x + q * 2.55)} ${n(y + a)} ${n(x + q * 3.45)} ${n(y + a)} ${n(x + w)} ${n(y)}`;
}
/** Zig-zag across [x, x + w] (ANSI resistor body). */
export function zigzag(x: number, y: number, w: number, a: number, peaks = 6): string {
  const pts = [x, y];
  const step = w / (peaks * 2);
  for (let i = 0; i < peaks * 2; i++) pts.push(x + step * (i + 1) - (i === peaks * 2 - 1 ? 0 : step / 2), i === peaks * 2 - 1 ? y : y + (i % 2 === 0 ? -a : a));
  return P(pts);
}
/** Inductor loops (semicircles) across [x, x + w] on y, bulging up. */
export function coil(x: number, y: number, w: number, loops = 4): string {
  const r = w / loops / 2;
  let d = `M${n(x)} ${n(y)}`;
  for (let i = 0; i < loops; i++) d += `A${n(r)} ${n(r)} 0 0 1 ${n(x + (i + 1) * 2 * r)} ${n(y)}`;
  return d;
}

/**
 * Move absolute path data by (dx, dy). Relative commands (lower case) are left alone, as they move with
 * their start point; arc radii and flags are not coordinates.
 */
export function shift(d: string, dx: number, dy = 0): string {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: string[] = [];
  let cmd = "", idx = 0;
  const xy = (k: number) => (k % 2 === 0 ? dx : dy);
  for (const t of tokens) {
    if (/[A-Za-z]/.test(t)) { cmd = t; idx = 0; out.push(t); continue; }
    let v = parseFloat(t);
    switch (cmd) {
      case "M": case "L": case "Q": case "C": case "T": case "S": v += xy(idx); break;
      case "H": v += dx; break;
      case "V": v += dy; break;
      case "A": if (idx % 7 === 5) v += dx; else if (idx % 7 === 6) v += dy; break;
    }
    idx++;
    out.push(n(v));
  }
  return out.join(" ").replace(/ ([A-Za-z]) /g, "$1").replace(/^([A-Za-z]) /, "$1");
}

export const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join("");

// ---------- symbol builders ----------
interface Base {
  id: string;
  name: string;
  group: string;
  tags?: string;
  std?: Std;
  prefix?: string;
}

/** A library under construction: one category, a running list of symbols. */
export class Lib {
  readonly list: SymbolDef[] = [];
  constructor(readonly cat: CategoryId) {}

  add(def: Omit<SymbolDef, "cat" | "id"> & { id: string }): SymbolDef {
    const full: SymbolDef = { ...def, id: `${this.cat}.${def.id}`, cat: this.cat };
    this.list.push(full);
    return full;
  }

  /**
   * Two-terminal part drawn horizontally: leads from x=0 and x=w to the body.
   * `body` is drawn in coordinates where the part spans 0..w and the axis is y = h/2.
   */
  two(b: Base & { w?: number; h?: number; body: string; fill?: string; text?: SymText[]; leads?: [number, number]; ports?: [string, string] }): SymbolDef {
    const w = b.w ?? 64, h = b.h ?? 32, y = h / 2;
    const [l1, l2] = b.leads ?? [16, w - 16];
    const d = join(l1 > 0 && L(0, y, l1, y), l2 < w && L(l2, y, w, y), b.body);
    const [p1, p2] = b.ports ?? ["1", "2"];
    return this.add({ id: b.id, name: b.name, group: b.group, tags: b.tags, std: b.std, prefix: b.prefix, w, h, d, f: b.fill, text: b.text, ports: [{ n: p1, x: 0, y }, { n: p2, x: w, y }], labels: "side" });
  }

  /**
   * Box with pins on its sides (ICs, function blocks).
   * Pin names: "~X" draws an inversion bubble, ">X" a clock wedge, "!X" writes X with an overbar
   * (active low, port "nX"), "" leaves a pin unnamed.
   */
  box(b: Base & {
    title?: string; sub?: string; left?: string[]; right?: string[]; top?: string[]; bottom?: string[];
    w?: number; h?: number; pitch?: number; stub?: number; icon?: string; iconFill?: string; titleSize?: number; round?: number; labels?: "side" | "top";
  }): SymbolDef {
    const pitch = b.pitch ?? 16, stub = b.stub ?? 16;
    const left = b.left ?? [], right = b.right ?? [], top = b.top ?? [], bottom = b.bottom ?? [];
    const rows = Math.max(left.length, right.length, 2);
    const cols = Math.max(top.length, bottom.length, 0);
    const sx = left.length ? stub : 0, sy = top.length ? stub : 0;
    // Top and bottom pins spread out when their names are long, so the names do not run together.
    const tpitch = Math.max(pitch, ceil8(Math.max(longest(top), longest(bottom)) * 5.6 + 6));
    const bw = b.w ?? ceil16(Math.max(64, (cols + 1) * tpitch, ceil16((longest(left) + longest(right)) * 6 + 32), ceil16((b.title?.length ?? 0) * 7 + 16)));
    // Boxes with side pins write their title in a band across the top, clear of the pin names.
    // Pins on the top or bottom get a band too, so their names clear the side pins' names.
    const sides = left.length > 0 || right.length > 0;
    const titled = !!b.title && sides && !b.icon;
    const band = (top.length && sides ? 16 : 0) + (titled ? (b.sub ? 32 : 16) : 0);
    const foot = bottom.length && sides ? 16 : 0;
    const bh = b.h ?? Math.max(48, (rows + 1) * pitch + band + foot);
    const w = sx + bw + (right.length ? stub : 0), h = sy + bh + (bottom.length ? stub : 0);
    let d = b.round ? RR(sx, sy, bw, bh, b.round) : R(sx, sy, bw, bh);
    let f = b.iconFill ?? "";
    const text: SymText[] = [];
    const ports: Port[] = [];
    const used = new Set<string>();
    const portName = (raw: string, side: string, i: number) => {
      const bar = raw.replace(/^[~>]+/, "").startsWith("!");
      let nm = safePort(raw.replace(/^[~>!]+/, "")) || `${side}${i + 1}`;
      if (bar) nm = "n" + nm;
      while (used.has(nm)) nm += "'";
      used.add(nm);
      return nm;
    };
    const along = (count: number, span: number, step = pitch) => {
      // evenly spaced pins on the snap grid, centred on the side
      const first = ceil8((span - (count - 1) * step) / 2);
      return Array.from({ length: count }, (_, i) => first + i * step);
    };
    const pin = (raw: string, side: "L" | "R" | "T" | "B", i: number, pos: number) => {
      const inv = raw.startsWith("~") || raw.startsWith(">~") || raw.startsWith("~>");
      const clk = raw.includes(">");
      const plain = raw.replace(/^[~>]+/, "");
      const label = plain.startsWith("!") ? overline(plain.slice(1)) : plain;
      let px = 0, py = 0;
      const br = 3;
      if (side === "L") {
        px = 0; py = sy + pos;
        d += L(0, py, inv ? sx - 2 * br : sx, py);
        if (inv) d += C(sx - br, py, br);
        if (clk) d += P([sx, py - 5, sx + 7, py, sx, py + 5]);
        if (label) text.push({ x: sx + (clk ? 10 : 4), y: py + 3.5, t: label, s: 9, a: "start" });
      } else if (side === "R") {
        px = w; py = sy + pos;
        d += L(inv ? sx + bw + 2 * br : sx + bw, py, w, py);
        if (inv) d += C(sx + bw + br, py, br);
        if (label) text.push({ x: sx + bw - 4, y: py + 3.5, t: label, s: 9, a: "end" });
      } else if (side === "T") {
        px = sx + pos; py = 0;
        d += L(px, 0, px, inv ? sy - 2 * br : sy);
        if (inv) d += C(px, sy - br, br);
        if (label) text.push({ x: px, y: sy + 11, t: label, s: 9 });
      } else {
        px = sx + pos; py = h;
        d += L(px, inv ? sy + bh + 2 * br : sy + bh, px, h);
        if (inv) d += C(px, sy + bh + br, br);
        if (label) text.push({ x: px, y: sy + bh - 4, t: label, s: 9 });
      }
      ports.push({ n: portName(raw, side, i), x: px, y: py });
    };
    along(left.length, bh - band - foot).forEach((p, i) => pin(left[i], "L", i, p + band));
    along(right.length, bh - band - foot).forEach((p, i) => pin(right[i], "R", i, p + band));
    along(top.length, bw, tpitch).forEach((p, i) => pin(top[i], "T", i, p));
    along(bottom.length, bw, tpitch).forEach((p, i) => pin(bottom[i], "B", i, p));
    if (b.icon) d += b.icon;
    if (b.title) {
      const ty = b.icon ? sy + bh - 6 : titled ? sy + (top.length ? 16 : 0) + 13 : sy + bh / 2 + (b.sub ? -2 : 4);
      text.push({ x: sx + bw / 2, y: ty, t: b.title, s: b.titleSize ?? 11 });
      if (b.sub) text.push({ x: sx + bw / 2, y: ty + 12, t: b.sub, s: 8 });
    }
    return this.add({ id: b.id, name: b.name, group: b.group, tags: b.tags, std: b.std, prefix: b.prefix ?? "U", w, h, d, f: f || undefined, text, ports, labels: b.labels ?? "top" });
  }

  /** A device drawn as an icon in a w×h frame with ports in the middle of each side (network gear, blocks). */
  icon(b: Base & { w?: number; h?: number; d: string; fill?: string; text?: SymText[]; ports?: "four" | "lr" | "tb" | Port[]; inner?: string; innerSize?: number }): SymbolDef {
    const w = b.w ?? 64, h = b.h ?? 64;
    const ports: Port[] = Array.isArray(b.ports)
      ? b.ports
      : b.ports === "lr" ? [{ n: "in", x: 0, y: h / 2 }, { n: "out", x: w, y: h / 2 }]
      : b.ports === "tb" ? [{ n: "top", x: w / 2, y: 0 }, { n: "bottom", x: w / 2, y: h }]
      : [{ n: "N", x: w / 2, y: 0 }, { n: "E", x: w, y: h / 2 }, { n: "S", x: w / 2, y: h }, { n: "W", x: 0, y: h / 2 }];
    return this.add({ id: b.id, name: b.name, group: b.group, tags: b.tags, std: b.std, prefix: b.prefix, w, h, d: b.d, f: b.fill, text: b.text, ports, labels: b.inner !== undefined ? "top" : "side", inner: b.inner, innerSize: b.innerSize });
  }
}

function longest(a: string[]): number {
  return a.reduce((m, s) => Math.max(m, s.replace(/^[~>!]+/, "").length), 0);
}
/** Text with a combining overline on every character (active-low signal names). */
export const overline = (s: string) => Array.from(s).map((c) => c + "\u0305").join("");
/** A pin label made safe for use as a port name. */
function safePort(s: string): string {
  return s.replace(/>=/g, "ge").replace(/<=/g, "le").replace(/>/g, "gt").replace(/</g, "lt").replace(/=/g, "eq").replace(/[^A-Za-z0-9+\-_.'/]/g, "").slice(0, 24);
}
const ceil16 = (v: number) => Math.ceil(v / 16) * 16;
const ceil8 = (v: number) => Math.ceil(v / 8) * 8;
