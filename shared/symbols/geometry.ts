// Placing symbols in a drawing: transforms, world-space ports and boxes, wire routing, junctions.
import type { Stroke } from "../drawing";
import { SNAP, type SymbolDef } from "./types";

export type Matrix = [number, number, number, number, number, number]; // a b c d e f (SVG/canvas order)
export type Dir = "E" | "S" | "W" | "N";
export interface WorldPort { n: string; x: number; y: number; dir?: Dir }

const q = (v: number) => Math.round(v * 100) / 100;

/** Local → world for a placed symbol: flip about the centre, rotate, scale, move the centre to pts[0..1]. */
export function symbolMatrix(s: Stroke, def: Pick<SymbolDef, "w" | "h">): Matrix {
  const k = s.scale ?? 1;
  const rot = ((s.rot ?? 0) * Math.PI) / 180;
  const cos = Math.round(Math.cos(rot)), sin = Math.round(Math.sin(rot)); // multiples of 90° only
  const fx = s.flip ? -1 : 1;
  const a = cos * fx * k, b = sin * fx * k, c = -sin * k, d = cos * k;
  const cx = def.w / 2, cy = def.h / 2;
  return [a, b, c, d, s.pts[0] - (a * cx + c * cy), s.pts[1] - (b * cx + d * cy)];
}

export function apply(m: Matrix, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

/** Which way a port faces (out of the symbol), from where it sits on the outline. */
export function localDir(def: Pick<SymbolDef, "w" | "h">, x: number, y: number): Dir {
  const dl = x, dr = def.w - x, dt = y, db = def.h - y;
  const m = Math.min(dl, dr, dt, db);
  return m === dl ? "W" : m === dr ? "E" : m === dt ? "N" : "S";
}

const VEC: Record<Dir, [number, number]> = { E: [1, 0], S: [0, 1], W: [-1, 0], N: [0, -1] };
function dirOf(x: number, y: number): Dir {
  return Math.abs(x) >= Math.abs(y) ? (x >= 0 ? "E" : "W") : y >= 0 ? "S" : "N";
}

export function worldPorts(s: Stroke, def: SymbolDef): WorldPort[] {
  const m = symbolMatrix(s, def);
  return def.ports.map((p) => {
    const [x, y] = apply(m, p.x, p.y);
    const [vx, vy] = VEC[localDir(def, p.x, p.y)];
    return { n: p.n, x: q(x), y: q(y), dir: p.any ? undefined : dirOf(m[0] * vx + m[2] * vy, m[1] * vx + m[3] * vy) };
  });
}

/** World box of the symbol's outline (labels not included). */
export function symbolBox(s: Stroke, def: Pick<SymbolDef, "w" | "h">): { x: number; y: number; w: number; h: number } {
  const m = symbolMatrix(s, def);
  const c = [apply(m, 0, 0), apply(m, def.w, 0), apply(m, 0, def.h), apply(m, def.w, def.h)];
  const xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** Where the designator (R1) and value (10k) go, in world coordinates, upright. */
export type Anchor = "start" | "middle" | "end";
export function labelSpots(s: Stroke, def: SymbolDef): { label: [number, number, Anchor]; value: [number, number, Anchor]; size: number } {
  const b = symbolBox(s, def);
  const size = 11 * Math.min(2, Math.max(0.6, s.scale ?? 1));
  if (def.labels === "left") return { label: [b.x - 6, b.y + b.h / 2 + size / 3, "end"], value: [b.x + b.w + 6, b.y + b.h / 2 + size / 3, "start"], size };
  const ports = worldPorts(s, def);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const at = (dir: Dir, middle: boolean) => ports.some((p) => p.dir === dir && (!middle || (dir === "N" || dir === "S" ? Math.abs(p.x - cx) < b.w / 3 : Math.abs(p.y - cy) < b.h / 3)));
  if (def.labels === "top") {
    // Designator above the top-left corner; the value under the box, or top-right when pins leave below.
    const value: [number, number, Anchor] = at("S", false) ? [b.x + b.w, b.y - 5, "end"] : [b.x, b.y + b.h + size + 2, "start"];
    return { label: [b.x, b.y - 5, "start"], value, size };
  }
  const top = at("N", true), bottom = at("S", true), right = at("E", true);
  if (b.w >= b.h && !top) return { label: [cx, b.y - 4, "middle"], value: bottom ? [b.x + b.w + 4, b.y + b.h + size, "start"] : [cx, b.y + b.h + size + 1, "middle"], size };
  if (!right) return { label: [b.x + b.w + 4, cy - 2, "start"], value: [b.x + b.w + 4, cy + size, "start"], size };
  // Pins on every side: use the outside corners on the right.
  return { label: [b.x + b.w + 3, b.y - 3, "start"], value: [b.x + b.w + 3, b.y + b.h + size, "start"], size };
}

export const snap = (v: number, step = SNAP) => Math.round(v / step) * step;

// ---------- wires ----------
/**
 * Orthogonal route from a to b. A direction says which way the wire must leave that end
 * (out of a symbol's port); without one the route picks the shorter bend.
 * Returns the corner points including both ends.
 */
export function route(a: [number, number], b: [number, number], ad?: Dir, bd?: Dir): number[][] {
  const [ax, ay] = a, [bx, by] = b;
  const stub = SNAP * 2;
  const out = (d: Dir | undefined, x: number, y: number): [number, number] => (d ? [x + VEC[d][0] * stub, y + VEC[d][1] * stub] : [x, y]);
  const [sx, sy] = out(ad, ax, ay);
  const [ex, ey] = out(bd, bx, by);
  const mx = snap((sx + ex) / 2), my = snap((sy + ey) / 2);
  // A detour row/column outside both ends, for ends that face away from each other on one line.
  const dy = Math.max(sy, ey) + stub * 2, dx = Math.max(sx, ex) + stub * 2;
  const candidates: number[][][] = [
    [[sx, sy], [ex, sy], [ex, ey]],
    [[sx, sy], [sx, ey], [ex, ey]],
    [[sx, sy], [mx, sy], [mx, ey], [ex, ey]],
    [[sx, sy], [sx, my], [ex, my], [ex, ey]],
    [[sx, sy], [sx, dy], [ex, dy], [ex, ey]],
    [[sx, sy], [dx, sy], [dx, ey], [ex, ey]],
  ];
  let best: number[][] | null = null, bestScore = Infinity;
  for (const c of candidates) {
    const pts = clean([[ax, ay], ...c, [bx, by]]);
    if (!fits(pts, ad, bd)) continue;
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += Math.abs(pts[k][0] - pts[k - 1][0]) + Math.abs(pts[k][1] - pts[k - 1][1]);
    const score = (pts.length - 2) * 1000 + len;
    if (score < bestScore) { best = pts; bestScore = score; }
  }
  return best ?? clean([[ax, ay], [sx, sy], [sx, dy], [ex, dy], [ex, ey], [bx, by]]);
}

/** A route leaves a along ad and enters b against bd, and never doubles back on itself. */
function fits(pts: number[][], ad?: Dir, bd?: Dir): boolean {
  const seg = (k: number) => [Math.sign(pts[k + 1][0] - pts[k][0]), Math.sign(pts[k + 1][1] - pts[k][1])];
  if (pts.length < 2) return true;
  if (ad) {
    const [x, y] = seg(0);
    if (x !== VEC[ad][0] || y !== VEC[ad][1]) return false;
  }
  if (bd) {
    const [x, y] = seg(pts.length - 2);
    if (x !== -VEC[bd][0] || y !== -VEC[bd][1]) return false;
  }
  for (let k = 0; k + 2 < pts.length; k++) {
    const [x0, y0] = seg(k), [x1, y1] = seg(k + 1);
    if (x0 === -x1 && y0 === -y1) return false;
  }
  return true;
}

/** Drop repeated and collinear points. */
export function clean(pts: number[][]): number[][] {
  const out: number[][] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    if (out.length >= 2) {
      const [x0, y0] = out[out.length - 2], [x1, y1] = out[out.length - 1];
      if ((x0 === x1 && x1 === p[0]) || (y0 === y1 && y1 === p[1])) {
        out[out.length - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}

export const flat = (pts: number[][]) => pts.flatMap(([x, y]) => [q(x), q(y), 0]);

/** Points where wires join: three or more wire ends, a wire end on another wire's middle, or two wires at one port. */
export function junctions(wires: Stroke[], ports: { x: number; y: number }[] = []): [number, number][] {
  const key = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
  const ends = new Map<string, { x: number; y: number; n: number }>();
  for (const w of wires) {
    const p = w.pts;
    if (p.length < 6) continue;
    for (const i of [0, p.length - 3]) {
      const k = key(p[i], p[i + 1]);
      const e = ends.get(k) ?? { x: p[i], y: p[i + 1], n: 0 };
      e.n++;
      ends.set(k, e);
    }
  }
  const portKeys = new Set(ports.map((p) => key(p.x, p.y)));
  const out: [number, number][] = [];
  for (const [k, e] of ends) {
    if (e.n >= 3 || (e.n >= 2 && portKeys.has(k)) || wires.some((w) => onInterior(w.pts, e.x, e.y))) out.push([e.x, e.y]);
  }
  return out;
}

function onInterior(p: number[], x: number, y: number): boolean {
  for (let i = 0; i + 5 < p.length; i += 3) {
    const x0 = p[i], y0 = p[i + 1], x1 = p[i + 3], y1 = p[i + 4];
    const isEnd = (Math.abs(x - p[0]) < 0.5 && Math.abs(y - p[1]) < 0.5) || (Math.abs(x - p[p.length - 3]) < 0.5 && Math.abs(y - p[p.length - 2]) < 0.5);
    if (isEnd) return false;
    if (Math.abs(x0 - x1) < 0.5 && Math.abs(x - x0) < 0.5 && y > Math.min(y0, y1) - 0.5 && y < Math.max(y0, y1) + 0.5) return true;
    if (Math.abs(y0 - y1) < 0.5 && Math.abs(y - y0) < 0.5 && x > Math.min(x0, x1) - 0.5 && x < Math.max(x0, x1) + 0.5) return true;
  }
  return false;
}

/** Rotate strokes 90° clockwise about (cx, cy). Symbols turn; text keeps reading upright. */
export function rotateStrokes(strokes: Stroke[], cx: number, cy: number): Stroke[] {
  return strokes.map((s) => {
    const pts = s.pts.slice();
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i] - cx, y = pts[i + 1] - cy;
      pts[i] = q(cx - y);
      pts[i + 1] = q(cy + x);
    }
    const out: Stroke = { ...s, pts };
    if (s.kind === "symbol") setRot(out, (s.rot ?? 0) + 90);
    return out;
  });
}

/** Mirror strokes left-right about x = cx. */
export function flipStrokes(strokes: Stroke[], cx: number): Stroke[] {
  return strokes.map((s) => {
    const pts = s.pts.slice();
    for (let i = 0; i < pts.length; i += 3) pts[i] = q(2 * cx - pts[i]);
    const out: Stroke = { ...s, pts };
    if (s.kind === "symbol") {
      setRot(out, 360 - (s.rot ?? 0));
      out.flip = !s.flip;
      if (!out.flip) delete out.flip;
    }
    return out;
  });
}

/** Store a rotation, normalised to 0/90/180/270; 0 is left out. */
export function setRot(s: Stroke, deg: number): void {
  const r = ((Math.round(deg / 90) * 90) % 360 + 360) % 360;
  if (r) s.rot = r as Stroke["rot"];
  else delete s.rot;
}
