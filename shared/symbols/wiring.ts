// Keeping wires attached: when symbols move, turn or flip, the wires tied to their ports are re-routed.
import type { Stroke } from "../drawing";
import { flat, route, worldPorts, type Dir } from "./geometry";
import { getSymbol } from "./index";

export interface WireEnd { x: number; y: number; dir?: Dir; ref?: { id: string; port: string } }

/** Where a port of a placed symbol is now, or undefined when the symbol or port is gone. */
export function portEnd(s: Stroke | undefined, port: string): WireEnd | undefined {
  const def = s && s.kind === "symbol" ? getSymbol(s.sym) : undefined;
  const p = def ? worldPorts(s!, def).find((q) => q.n === port) : undefined;
  return p ? { x: p.x, y: p.y, dir: p.dir, ref: { id: s!.id, port } } : undefined;
}

/** The wire with its tied ends moved to their ports' current places (re-routed), or the same object if nothing moved. */
export function rewire(w: Stroke, lookup: (id: string) => Stroke | undefined): Stroke {
  const n = w.pts.length;
  if (w.kind !== "wire" || n < 6) return w;
  const a = (w.from && portEnd(lookup(w.from.id), w.from.port)) || { x: w.pts[0], y: w.pts[1] };
  const b = (w.to && portEnd(lookup(w.to.id), w.to.port)) || { x: w.pts[n - 3], y: w.pts[n - 2] };
  if (a.x === w.pts[0] && a.y === w.pts[1] && b.x === w.pts[n - 3] && b.y === w.pts[n - 2]) return w;
  return { ...w, pts: flat(route([a.x, a.y], [b.x, b.y], a.dir, b.dir)) };
}

/**
 * After `changed` replaced their earlier versions: the wires that must follow.
 * Returns the changed strokes (wires among them fixed up too) and the other wires that moved.
 */
export function followWires(changed: Stroke[], all: Iterable<Stroke>): { changed: Stroke[]; followers: Stroke[] } {
  const byId = new Map<string, Stroke>();
  for (const s of all) byId.set(s.id, s);
  const ids = new Set(changed.map((s) => s.id));
  for (const s of changed) byId.set(s.id, s);
  const lookup = (id: string) => byId.get(id);
  const touched = (w: Stroke) => (w.from && ids.has(w.from.id)) || (w.to && ids.has(w.to.id));
  const outChanged = changed.map((s) => (s.kind === "wire" ? rewire(s, lookup) : s));
  const followers: Stroke[] = [];
  for (const s of byId.values()) {
    if (ids.has(s.id) || s.kind !== "wire" || !touched(s)) continue;
    const r = rewire(s, lookup);
    if (r !== s) followers.push(r);
  }
  return { changed: outChanged, followers };
}

/** Next free designator for a prefix ("R" → "R3" when R1 and R2 exist). */
export function nextDesignator(prefix: string, strokes: Iterable<Stroke>): string {
  let max = 0;
  const re = new RegExp(`^${prefix.replace(/[^A-Za-z]/g, "")}(\\d+)$`);
  for (const s of strokes) {
    const m = s.kind === "symbol" && s.label ? re.exec(s.label) : null;
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}
