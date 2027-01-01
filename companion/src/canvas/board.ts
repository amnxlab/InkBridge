// The handwriting surface.
//  - base canvas: grid + finished strokes (cached Path2D per stroke)
//  - live canvas: what is being drawn right now (stroke, shape, lasso, selection frame, ghost)
// Apple Pencil arrives as pointerType "pen" with real pressure. Fingers pan/zoom
// unless "finger draws" is on; touches are ignored while the pen is down (palm rejection).
import { NOTE_COLOR_IDS, stretchStrokes, transformStrokes, type NoteColor, type Stroke, type StrokeOp, type InkDrawing } from "../../../shared/drawing";
import { AUTO_INK_DARK, AUTO_INK_LIGHT, GRID_SIZE, HL_OPACITY, NOTE_INK, SHAPE_WIDTH, mathBox, noteColors, noteRect, shapePath, strokePath, type Box } from "../../../shared/render";
import { estimateTextBox } from "../../../shared/text";
import { getSymbol } from "../../../shared/symbols";
import { junctionDots, lineWidth, symbolBounds, symbolLook, SYMBOL_FONT, wireHeads, wirePath, type SymbolLook } from "../../../shared/symbols/draw";
import { flat, flipStrokes, rotateStrokes, route, snap, symbolBox, worldPorts } from "../../../shared/symbols/geometry";
import { followWires, type WireEnd } from "../../../shared/symbols/wiring";
import { randomToken, type ShapeKind, type Tool } from "../connection/store";
import { ensureFont, fontBook } from "../fonts";
import { make } from "../ui/dom";

interface Entry { stroke: Stroke; path: Path2D; box: [number, number, number, number]; look?: SymbolLook; fill?: Path2D | null }

/** What a tap or drop on the board places: a library symbol, a template, or a sticky note. */
export type Placing = { sym: string } | { template: string } | { note: NoteColor };
interface UndoItem { ops: StrokeOp[]; inverse: StrokeOp[] }

export interface Selection {
  strokes: Stroke[];
  box: { x: number; y: number; w: number; h: number };
}

export interface BoardOptions {
  onOp(ops: StrokeOp[]): void;
  onHistory(): void;
  onPenSeen(): void;
  /** Text or maths tool: handwriting was circled (null = no handwriting inside the lasso). */
  onSelect(sel: Selection | null): void;
  /** Text or maths tool: an existing text item or equation was tapped. */
  onTapItem(s: Stroke): void;
  /** Select tool: a text item, sticky note, equation or symbol was double-tapped. */
  onEdit(s: Stroke): void;
  /** Select tool: the picked strokes changed (empty = nothing picked). */
  onPick(strokes: Stroke[]): void;
  /** Something from the library was dropped at a world point (on the snap grid). */
  onPlace(x: number, y: number, what: Placing): void;
  /** The strokes a template would add at a point (for the ghost while placing). */
  ghostOf?(x: number, y: number, what: Placing): Stroke[];
}

/** Selection frame handles: corners scale, sides stretch, "rot" turns. */
type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rot";
const CORNERS: Handle[] = ["nw", "ne", "se", "sw"];
const CURSORS: Record<Handle, string> = { nw: "nwse-resize", se: "nwse-resize", ne: "nesw-resize", sw: "nesw-resize", n: "ns-resize", s: "ns-resize", e: "ew-resize", w: "ew-resize", rot: "grab" };
/** Screen pixels: frame padding, handle size, grab distance, rotation handle offset. */
const PAD = 8, HANDLE = 9, GRAB = 14, ROT_GAP = 28;
const SELECT_BLUE = "#4f8cff";

interface DragPreview { changed: Stroke[]; followers: Stroke[]; entries: Entry[]; box: Box | null }
interface Drag {
  pointer: number;
  mode: "move" | "scale" | "stretch" | "rotate";
  handle: Handle | null;
  x0: number;
  y0: number;
  moved: boolean;
  /** Pressed inside the frame without moving: a tap (picks the item under it). */
  tapAt: { x: number; y: number } | null;
  shift: boolean;
  dx: number;
  dy: number;
  /** Scale or stretch factors and the fixed point. */
  kx: number;
  ky: number;
  ax: number;
  ay: number;
  /** Rotation in degrees, clockwise. */
  deg: number;
  preview: DragPreview | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
/** Kinds that bend with a stretch or a free rotation; the others stay upright and only move. */
const isFree = (s: Stroke) => !s.kind || s.kind === "hl" || s.kind === "shape";
const isDiagram = (s: Stroke) => s.kind === "symbol" || s.kind === "wire";
/** What a double-tap edits, and what the text and maths tools open with a tap. */
export const isEditable = (s: Stroke) => s.kind === "text" || s.kind === "math" || s.kind === "symbol";

export class Board {
  readonly el: HTMLElement;
  private base: HTMLCanvasElement;
  private live: HTMLCanvasElement;
  private bctx: CanvasRenderingContext2D;
  private lctx: CanvasRenderingContext2D;
  private entries = new Map<string, Entry>();
  private undoStack: UndoItem[] = [];
  private redoStack: UndoItem[] = [];
  private dpr = 1;
  private w = 0;
  private h = 0;
  // view transform: screen = world * s + t
  private s = 1;
  private tx = 0;
  private ty = 0;

  enabled = false;
  tool: Tool = "pen";
  shape: ShapeKind = "line";
  color = "auto";
  width = 2.5;
  fingerDraws = false;
  background: "blank" | "grid" = "grid";
  penSeen = false;
  /** Wire tool: arrowheads on new wires (0 none, 1 at the end, 3 both). */
  wireArrow: 0 | 1 | 3 = 0;
  /** Set while something from the library is waiting to be put down. */
  placing: Placing | null = null;

  private active: Stroke | null = null;
  private activePointer = -1;
  private erasing: { pointer: number; ids: Set<string>; removed: Stroke[] } | null = null;
  private shaping: { pointer: number; x0: number; y0: number; stroke: Stroke } | null = null;
  private lasso: { pointer: number; pts: number[]; add: boolean } | null = null;
  private selection: Selection | null = null;
  private preview: { stroke: Stroke | null; hide: Set<string> } | null = null;
  private previewEntry: Entry | null = null;
  private picked: { ids: string[]; box: Box } | null = null;
  private dragging: Drag | null = null;
  private tapping: { pointer: number; x: number; y: number; moved: boolean } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  /** A lone finger that may turn out to be a tap (the select tool and placing work with a finger tap). */
  private fingerTap: { pointer: number; x: number; y: number; cx: number; cy: number } | null = null;
  private gesture: { dist: number; cx: number; cy: number } | null = null;
  /** Wire tool: the wire being drawn, from its start to where the pointer is. */
  private wiring: { pointer: number; a: WireEnd; b: WireEnd } | null = null;
  /** Pointer position (world) while hovering: port hints, the ghost while placing, cursors. */
  private hover: { x: number; y: number } | null = null;
  private lastTap: { id: string; at: number } | null = null;
  private dots: { x: number; y: number; r: number }[] | null = null;
  private frame = 0;
  private baseDirty = false;
  private dark = matchMedia("(prefers-color-scheme: dark)");

  constructor(container: HTMLElement, private opts: BoardOptions) {
    this.el = container;
    this.base = make("canvas");
    this.live = make("canvas");
    this.base.className = "layer";
    this.live.className = "layer live";
    container.append(this.base, this.live);
    this.bctx = this.base.getContext("2d")!;
    this.lctx = this.live.getContext("2d", { desynchronized: true } as CanvasRenderingContext2DSettings) as CanvasRenderingContext2D;

    const t = this.live;
    t.addEventListener("pointerdown", (e) => this.down(e));
    t.addEventListener("pointermove", (e) => this.move(e));
    t.addEventListener("pointerup", (e) => this.up(e));
    t.addEventListener("pointercancel", (e) => this.up(e));
    t.addEventListener("lostpointercapture", (e) => this.up(e));
    t.addEventListener("pointerleave", () => {
      if (!this.busy) {
        this.hover = null;
        this.schedule();
      }
    });
    // Stop Safari from scrolling, zooming, selecting or showing the magnifier.
    for (const ev of ["touchstart", "touchmove", "touchend", "gesturestart", "gesturechange", "contextmenu", "selectstart"])
      t.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
    t.addEventListener("wheel", (e) => this.wheel(e), { passive: false });
    new ResizeObserver(() => this.resize()).observe(container);
    this.dark.addEventListener("change", () => this.invalidate());
    this.resize();
  }

  // ---------- document ----------
  load(doc: InkDrawing): void {
    this.entries.clear();
    for (const s of doc.strokes) this.entries.set(s.id, this.entry(s));
    this.undoStack = [];
    this.redoStack = [];
    this.cancelActive();
    this.selection = null;
    this.preview = null;
    this.previewEntry = null;
    this.picked = null;
    this.dots = null;
    this.fit();
    this.opts.onHistory();
  }

  get strokeCount(): number {
    return this.entries.size;
  }
  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  private entry(s: Stroke): Entry {
    if (s.kind === "text") {
      const layout = fontBook.layout(s);
      if (!layout) void ensureFont(s.font ?? "kalam").then((ok) => ok && this.refreshText());
      const t = layout ?? estimateTextBox(s);
      const b = s.note ? noteRect(t, s.size ?? 24, s.nw) : t;
      return { stroke: s, path: new Path2D(layout?.d ?? ""), box: [b.x, b.y, b.x + b.w, b.y + b.h] };
    }
    if (s.kind === "math") {
      const b = mathBox(s);
      return { stroke: s, path: new Path2D(s.d ?? ""), box: [b.x, b.y, b.x + b.w, b.y + b.h] };
    }
    if (s.kind === "symbol") {
      const look = symbolLook(s), b = symbolBounds(s);
      return { stroke: s, path: new Path2D(look.d), fill: look.f ? new Path2D(look.f) : null, look, box: [b.x, b.y, b.x + b.w, b.y + b.h] };
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 3) {
      x0 = Math.min(x0, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]);
      x1 = Math.max(x1, s.pts[i]); y1 = Math.max(y1, s.pts[i + 1]);
    }
    if (s.kind === "wire") {
      const pad = lineWidth(s) * 3 + 4, heads = wireHeads(s);
      return { stroke: s, path: new Path2D(wirePath(s)), fill: heads ? new Path2D(heads) : null, box: [x0 - pad, y0 - pad, x1 + pad, y1 + pad] };
    }
    const pad = s.width * (s.kind === "shape" ? SHAPE_WIDTH : 1.5);
    const path = new Path2D(s.kind === "shape" ? shapePath(s) : strokePath(s));
    return { stroke: s, path, box: [x0 - pad, y0 - pad, x1 + pad, y1 + pad] };
  }

  /** Re-layout text items (a font finished loading). */
  refreshText(): void {
    for (const [id, e] of this.entries) if (e.stroke.kind === "text") this.entries.set(id, this.entry(e.stroke));
    if (this.preview?.stroke) this.previewEntry = this.entry(this.preview.stroke);
    if (this.picked) this.setPick(this.picked.ids, false);
    this.invalidate();
  }

  private applyInternal(ops: StrokeOp[]): void {
    for (const op of ops) {
      if (op.op === "add") for (const s of op.strokes) this.entries.set(s.id, this.entry(s));
      else for (const id of op.ids) this.entries.delete(id);
    }
    if (this.picked) this.setPick(this.picked.ids.filter((id) => this.entries.has(id)), false);
    this.dots = null;
    this.invalidate();
  }

  /** Add strokes in one undoable step. */
  add(strokes: Stroke[]): void {
    if (strokes.length) this.commit([{ op: "add", strokes }], [{ op: "remove", ids: strokes.map((s) => s.id) }]);
  }

  // ---------- select tool ----------
  get pickedStrokes(): Stroke[] {
    return (this.picked?.ids ?? []).map((id) => this.entries.get(id)?.stroke).filter((s): s is Stroke => !!s);
  }

  private boxOf(ids: string[]): Box | null {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of ids) {
      const b = this.entries.get(id)?.box;
      if (!b) continue;
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
    return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }

  private setPick(ids: string[], notify = true): void {
    const box = this.boxOf(ids);
    const prev = this.picked?.ids.join() ?? "";
    this.picked = box ? { ids, box } : null;
    this.invalidate();
    if (notify || prev !== (this.picked?.ids.join() ?? "")) this.opts.onPick(this.pickedStrokes);
  }

  /** Pick these strokes (select tool). */
  pickIds(ids: string[]): void {
    this.setPick(ids.filter((id) => this.entries.has(id)));
  }

  clearPick(): void {
    if (this.picked) this.setPick([]);
  }

  pickAll(): void {
    this.setPick([...this.entries.keys()]);
  }

  deletePicked(): void {
    const strokes = this.pickedStrokes;
    if (!strokes.length) return;
    this.commit([{ op: "remove", ids: strokes.map((s) => s.id) }], [{ op: "add", strokes }]);
    this.setPick([]);
  }

  duplicatePicked(): void {
    const strokes = this.pickedStrokes;
    if (!strokes.length) return;
    const now = Date.now(), off = 24 / this.s;
    const copies = transformStrokes(strokes, 0, 0, 1, off, off).map((s, i) => ({ ...s, id: randomToken(12), t: now + i }));
    this.add(copies);
    this.setPick(copies.map((s) => s.id));
  }

  recolorPicked(color: string): void {
    const strokes = this.pickedStrokes;
    if (!strokes.length) return;
    this.replace(strokes, strokes.map((s) => ({ ...s, color: color as Stroke["color"] })));
    this.setPick(strokes.map((s) => s.id));
  }

  /** Sticky notes in the selection get this paper colour. */
  repaperPicked(fill: NoteColor): void {
    const notes = this.pickedStrokes.filter((s) => s.kind === "text" && s.note);
    if (!notes.length || !(NOTE_COLOR_IDS as readonly string[]).includes(fill)) return;
    const next = notes.map((s) => {
      const n: Stroke = { ...s, fill };
      if (fill === "yellow") delete n.fill;
      return n;
    });
    this.replace(notes, next);
    this.setPick(this.picked?.ids ?? [], false);
  }

  /** Bring the picked items in front of everything else (they are painted last). */
  raisePicked(): void {
    const strokes = this.pickedStrokes;
    if (!strokes.length) return;
    const now = Date.now();
    this.replace(strokes, strokes.map((s, i) => ({ ...s, t: now + i })));
    this.setPick(strokes.map((s) => s.id), false);
  }

  /** Where a world point is on screen, relative to the board element. */
  screenOf(x: number, y: number): { x: number; y: number } {
    return { x: x * this.s + this.tx, y: y * this.s + this.ty };
  }

  /** The topmost stroke under a world point. */
  private hitTest(x: number, y: number, only?: (s: Stroke) => boolean): Stroke | null {
    const rad = 10 / this.s;
    for (const e of [...this.entries.values()].reverse()) {
      const s = e.stroke;
      if (only && !only(s)) continue;
      const [x0, y0, x1, y1] = e.box;
      if (x < x0 - rad || x > x1 + rad || y < y0 - rad || y > y1 + rad) continue;
      if (s.kind === "text" || s.kind === "math" || nearStroke(s, x, y, rad)) return s;
    }
    return null;
  }

  private pickFromLasso(pts: number[], add: boolean): void {
    let len = 0;
    for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    const keep = add ? (this.picked?.ids ?? []) : [];
    if (len < 12 / this.s) {
      if (!add) this.setPick([]);
      return;
    }
    const ids = [...keep];
    for (const e of this.entries.values()) {
      const s = e.stroke;
      if (ids.includes(s.id)) continue;
      if (s.kind === "text" || s.kind === "math" || s.kind === "symbol") {
        if (pointInPolygon((e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2, pts)) ids.push(s.id);
        continue;
      }
      let inside = 0, total = 0;
      for (let i = 0; i < s.pts.length; i += 3, total++) if (pointInPolygon(s.pts[i], s.pts[i + 1], pts)) inside++;
      if (total && inside / total >= 0.5) ids.push(s.id);
    }
    this.setPick(ids);
  }

  /** Which handles the frame offers for what is picked. */
  private handlesFor(picked: Stroke[]): Handle[] {
    if (!picked.length) return [];
    const out: Handle[] = [...CORNERS];
    if (picked.every(isFree)) out.push("n", "e", "s", "w");
    else if (picked.length === 1 && picked[0].kind === "text" && picked[0].note) out.push("e", "w");
    if (picked.some((s) => isFree(s) || isDiagram(s))) out.push("rot");
    return out;
  }

  /** Frame around the picked items (world units), padded so it never hugs the ink. */
  private frame0(): Box | null {
    const p = this.picked?.box;
    if (!p) return null;
    const pad = PAD / this.s;
    return { x: p.x - pad, y: p.y - pad, w: p.w + 2 * pad, h: p.h + 2 * pad };
  }

  private handlePoint(f: Box, h: Handle): [number, number] {
    const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
    switch (h) {
      case "nw": return [f.x, f.y];
      case "n": return [cx, f.y];
      case "ne": return [f.x + f.w, f.y];
      case "e": return [f.x + f.w, cy];
      case "se": return [f.x + f.w, f.y + f.h];
      case "s": return [cx, f.y + f.h];
      case "sw": return [f.x, f.y + f.h];
      case "w": return [f.x, cy];
      case "rot": return [cx, f.y - ROT_GAP / this.s];
    }
  }

  private handleAt(x: number, y: number): Handle | null {
    const f = this.frame0();
    if (!f || this.tool !== "select") return null;
    const grab = GRAB / this.s;
    for (const h of this.handlesFor(this.pickedStrokes)) {
      const [hx, hy] = this.handlePoint(f, h);
      if (Math.abs(x - hx) <= grab && Math.abs(y - hy) <= grab) return h;
    }
    return null;
  }

  private insideFrame(x: number, y: number): boolean {
    const f = this.frame0();
    return !!f && x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h;
  }

  /** The point that stays fixed while a handle is dragged (the opposite corner or side). */
  private anchorFor(h: Handle): [number, number] {
    const p = this.picked!.box;
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    const map: Record<string, [number, number]> = {
      nw: [p.x + p.w, p.y + p.h], n: [cx, p.y + p.h], ne: [p.x, p.y + p.h], e: [p.x, cy],
      se: [p.x, p.y], s: [cx, p.y], sw: [p.x + p.w, p.y], w: [p.x + p.w, cy],
    };
    return map[h] ?? [cx, cy];
  }

  private startDrag(pointer: number, x: number, y: number, handle: Handle | null, shift: boolean, tapAt: Drag["tapAt"]): void {
    const mode: Drag["mode"] = !handle ? "move" : handle === "rot" ? "rotate" : CORNERS.includes(handle) ? "scale" : "stretch";
    const [ax, ay] = handle && handle !== "rot" ? this.anchorFor(handle) : this.pivot() ?? [x, y];
    this.dragging = { pointer, mode, handle, x0: x, y0: y, moved: false, tapAt, shift, dx: 0, dy: 0, kx: 1, ky: 1, ax, ay, deg: 0, preview: null };
    this.updateCursor();
  }

  /** The picked strokes as they would be after the current drag, and the wires that follow them. */
  private computeDrag(): DragPreview {
    const d = this.dragging!, picked = this.pickedStrokes;
    let changed: Stroke[];
    if (d.mode === "move") changed = transformStrokes(picked, 0, 0, 1, d.dx, d.dy);
    else if (d.mode === "scale") changed = transformStrokes(picked, d.ax, d.ay, d.kx, 0, 0);
    else if (d.mode === "stretch") changed = stretchStrokes(picked, d.ax, d.ay, d.kx, d.ky);
    else changed = this.rotated(picked, d.ax, d.ay, d.deg);
    const r = this.follow(changed);
    const entries = [...r.changed, ...r.followers].map((s) => this.entry(s));
    let box: Box | null = null;
    for (const e of entries.slice(0, r.changed.length)) {
      const b = { x: e.box[0], y: e.box[1], w: e.box[2] - e.box[0], h: e.box[3] - e.box[1] };
      box = box ? union(box, b) : b;
    }
    return { changed: r.changed, followers: r.followers, entries, box };
  }

  /**
   * Turn strokes by `deg` about (cx, cy). Ink and shapes turn freely; text, notes and equations stay
   * upright and move with the turn; symbols and wires turn in quarter turns (the caller snaps deg).
   */
  private rotated(strokes: Stroke[], cx: number, cy: number, deg: number): Stroke[] {
    const quarter = Math.round(deg / 90);
    const exact = Math.abs(deg - quarter * 90) < 1e-6;
    const rad = (deg * Math.PI) / 180, c = Math.cos(rad), sn = Math.sin(rad);
    const turn = (x: number, y: number): [number, number] => [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c];
    return strokes.map((s) => {
      if (isDiagram(s) || (isFree(s) && exact)) {
        let out = [s];
        for (let i = 0; i < ((quarter % 4) + 4) % 4; i++) out = rotateStrokes(out, cx, cy);
        return out[0];
      }
      if (isFree(s)) {
        const pts = s.pts.slice();
        for (let i = 0; i < pts.length; i += 3) {
          const [x, y] = turn(pts[i], pts[i + 1]);
          pts[i] = r2(x);
          pts[i + 1] = r2(y);
        }
        return { ...s, pts };
      }
      // Upright items: move their middle along the turn.
      const b = this.entries.get(s.id)?.box;
      if (!b) return s;
      const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2;
      const [nx, ny] = turn(mx, my);
      return transformStrokes([s], 0, 0, 1, nx - mx, ny - my)[0];
    });
  }

  private follow(changed: Stroke[]): { changed: Stroke[]; followers: Stroke[] } {
    return followWires(changed, [...this.entries.values()].map((e) => e.stroke));
  }

  /** Replace the picked strokes by `after` (same ids), re-routing attached wires, in one undoable step. */
  private changePicked(after: Stroke[]): void {
    const before = this.pickedStrokes;
    if (!before.length) return;
    const r = this.follow(after);
    const olds = [...before, ...r.followers.map((f) => this.entries.get(f.id)!.stroke)];
    this.replace(olds, [...r.changed, ...r.followers]);
    this.setPick(r.changed.map((s) => s.id), false);
  }

  /** Turn the picked strokes 90° clockwise (symbols turn, wires follow, text stays upright). */
  rotatePicked(): void {
    const c = this.pivot();
    if (c) this.changePicked(this.rotated(this.pickedStrokes, c[0], c[1], 90));
  }

  /** Mirror the picked strokes left-right. */
  flipPicked(): void {
    const c = this.pivot();
    if (c) this.changePicked(flipStrokes(this.pickedStrokes, c[0]));
  }

  /** Turning point: a lone symbol turns about its own centre (its label is not part of it), a group about the middle. */
  private pivot(): [number, number] | null {
    const picked = this.pickedStrokes, p = this.picked?.box;
    if (!p || !picked.length) return null;
    const one = picked.length === 1 && picked[0].kind === "symbol" ? picked[0] : null;
    if (one) return [one.pts[0], one.pts[1]];
    const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
    return picked.some(isDiagram) ? [snap(cx), snap(cy)] : [cx, cy];
  }

  /** Swap one stroke for an edited copy with the same id (symbol label or value), keeping it picked. */
  updateStroke(next: Stroke): void {
    const prev = this.entries.get(next.id)?.stroke;
    if (!prev) return;
    this.replace([prev], [next]);
    if (this.picked?.ids.includes(next.id)) this.setPick(this.picked.ids, false);
  }

  /** A stroke by id, as it is now. */
  strokeById(id: string): Stroke | null {
    return this.entries.get(id)?.stroke ?? null;
  }

  /** Where a client (screen) point is in the drawing. */
  worldOfClient(cx: number, cy: number): { x: number; y: number } | null {
    const r = this.live.getBoundingClientRect();
    if (cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
    return { x: (cx - r.left - this.tx) / this.s, y: (cy - r.top - this.ty) / this.s };
  }

  /** Show the ghost of what is being placed under a client point (dragging from the library). */
  ghostAtClient(cx: number, cy: number): boolean {
    const w = this.worldOfClient(cx, cy);
    this.hover = w;
    this.schedule();
    return !!w;
  }

  /** Put down what is being placed at a client point; false when the point is off the board. */
  placeAtClient(cx: number, cy: number): boolean {
    const w = this.worldOfClient(cx, cy);
    if (!w || !this.placing) return false;
    this.opts.onPlace(snap(w.x), snap(w.y), this.placing);
    return true;
  }

  /** The middle of what is on screen, in world units (where a template goes when tapped in the library). */
  get viewCenter(): { x: number; y: number } {
    return { x: snap((this.w / 2 - this.tx) / this.s), y: snap((this.h / 2 - this.ty) / this.s) };
  }

  /** Every symbol port in the drawing, in world space. */
  private ports(near?: { x: number; y: number }, within = Infinity): (WireEnd & { box: number[] })[] {
    const out: (WireEnd & { box: number[] })[] = [];
    for (const e of this.entries.values()) {
      const s = e.stroke;
      if (s.kind !== "symbol") continue;
      if (near && (near.x < e.box[0] - within || near.x > e.box[2] + within || near.y < e.box[1] - within || near.y > e.box[3] + within)) continue;
      const def = getSymbol(s.sym);
      if (!def) continue;
      for (const p of worldPorts(s, def)) out.push({ x: p.x, y: p.y, dir: p.dir, ref: { id: s.id, port: p.n }, box: e.box });
    }
    return out;
  }

  /** Wire tool: snap a point to a nearby port, onto a nearby wire, or to the grid. */
  private snapEnd(x: number, y: number): WireEnd {
    const reach = 18 / this.s;
    let best: WireEnd | null = null, bd = reach;
    for (const p of this.ports({ x, y }, reach)) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= bd) { bd = d; best = { x: p.x, y: p.y, dir: p.dir, ref: p.ref }; }
    }
    if (best) return best;
    const gx = snap(x), gy = snap(y);
    for (const e of this.entries.values()) {
      const w = e.stroke;
      if (w.kind !== "wire") continue;
      for (let i = 0; i + 5 < w.pts.length; i += 3) {
        const x0 = w.pts[i], y0 = w.pts[i + 1], x1 = w.pts[i + 3], y1 = w.pts[i + 4];
        if (x0 === x1 && Math.abs(x - x0) <= 10 / this.s && gy >= Math.min(y0, y1) && gy <= Math.max(y0, y1)) return { x: x0, y: gy };
        if (y0 === y1 && Math.abs(y - y0) <= 10 / this.s && gx >= Math.min(x0, x1) && gx <= Math.max(x0, x1)) return { x: gx, y: y0 };
      }
    }
    return { x: gx, y: gy };
  }

  private wirePoints(a: WireEnd, b: WireEnd): number[][] {
    return route([a.x, a.y], [b.x, b.y], a.dir, b.dir);
  }

  private commit(ops: StrokeOp[], inverse: StrokeOp[], alreadyApplied = false): void {
    // Disabled (no drawing, or paused because Obsidian took it out of the note): nothing changes.
    if (!this.enabled) {
      if (alreadyApplied) this.applyInternal(inverse);
      return;
    }
    if (!alreadyApplied) this.applyInternal(ops);
    this.undoStack.push({ ops, inverse });
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    this.opts.onOp(ops);
    this.opts.onHistory();
  }

  undo(): void {
    if (!this.enabled) return;
    const it = this.undoStack.pop();
    if (!it) return;
    this.applyInternal(it.inverse);
    this.redoStack.push(it);
    this.opts.onOp(it.inverse);
    this.opts.onHistory();
  }

  redo(): void {
    if (!this.enabled) return;
    const it = this.redoStack.pop();
    if (!it) return;
    this.applyInternal(it.ops);
    this.undoStack.push(it);
    this.opts.onOp(it.ops);
    this.opts.onHistory();
  }

  clear(): void {
    if (this.entries.size === 0) return;
    const strokes = [...this.entries.values()].map((e) => e.stroke);
    this.commit([{ op: "remove", ids: strokes.map((s) => s.id) }], [{ op: "add", strokes }]);
  }

  /** Swap strokes for others in one undoable step (handwriting -> text or maths, edits). */
  /** Take these strokes out (those still on the board), as one undoable step. */
  removeStrokes(ids: string[]): number {
    const strokes = ids.map((id) => this.entries.get(id)?.stroke).filter((s): s is Stroke => !!s);
    if (strokes.length) this.commit([{ op: "remove", ids: strokes.map((s) => s.id) }], [{ op: "add", strokes }]);
    return strokes.length;
  }

  replace(remove: Stroke[], add: Stroke[]): void {
    const ops: StrokeOp[] = [{ op: "remove", ids: remove.map((s) => s.id) }, { op: "add", strokes: add }];
    const inverse: StrokeOp[] = [{ op: "remove", ids: add.map((s) => s.id) }, { op: "add", strokes: remove }];
    this.commit(ops, inverse);
  }

  // ---------- selection + preview (text and maths tools, editors) ----------
  clearSelection(): void {
    this.selection = null;
    this.preview = null;
    this.previewEntry = null;
    this.invalidate();
  }

  /** Show `stroke` (not committed) in place of the strokes in `hide`. */
  setPreview(stroke: Stroke | null, hide: string[]): void {
    this.preview = { stroke, hide: new Set(hide) };
    this.previewEntry = stroke ? this.entry(stroke) : null;
    this.invalidate();
  }

  /** The box (world units) a stroke would take, without adding it. */
  boxFor(s: Stroke): Box {
    const b = this.entry(s).box;
    return { x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] };
  }

  // ---------- view ----------
  private resize(): void {
    const r = this.el.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.w = r.width;
    this.h = r.height;
    for (const c of [this.base, this.live]) {
      c.width = Math.max(1, Math.round(r.width * this.dpr));
      c.height = Math.max(1, Math.round(r.height * this.dpr));
    }
    this.invalidate();
  }

  get viewSize(): { width: number; height: number } {
    return { width: Math.round(this.w), height: Math.round(this.h) };
  }

  /** Reset to 100% with the drawing's content in view. */
  fit(): void {
    this.s = 1;
    let x0 = Infinity, y0 = Infinity;
    for (const e of this.entries.values()) {
      x0 = Math.min(x0, e.box[0]);
      y0 = Math.min(y0, e.box[1]);
    }
    this.tx = Number.isFinite(x0) && (x0 < 0 || y0 < 0 || x0 > this.w * 0.8 || y0 > this.h * 0.8) ? -x0 + 24 : 0;
    this.ty = Number.isFinite(y0) && (x0 < 0 || y0 < 0 || x0 > this.w * 0.8 || y0 > this.h * 0.8) ? -y0 + 24 : 0;
    this.invalidate();
  }

  get zoom(): number {
    return this.s;
  }

  private zoomAt(factor: number, cx: number, cy: number): void {
    const ns = Math.min(6, Math.max(0.25, this.s * factor));
    const k = ns / this.s;
    this.tx = cx - (cx - this.tx) * k;
    this.ty = cy - (cy - this.ty) * k;
    this.s = ns;
  }

  invalidate(): void {
    this.baseDirty = true;
    this.schedule();
  }

  private schedule(): void {
    if (!this.frame) this.frame = window.requestAnimationFrame(() => this.paint());
  }

  private inkColor(c: string): string {
    return c === "auto" ? (this.dark.matches ? AUTO_INK_DARK : AUTO_INK_LIGHT) : c;
  }

  private paintEntry(g: CanvasRenderingContext2D, e: Entry): void {
    const s = e.stroke;
    let color = this.inkColor(s.color);
    if (s.kind === "text" && s.note) {
      const [x0, y0, x1, y1] = e.box;
      const nc = noteColors(s);
      g.beginPath();
      if (typeof g.roundRect === "function") g.roundRect(x0, y0, x1 - x0, y1 - y0, Math.min(10, (y1 - y0) * 0.12));
      else g.rect(x0, y0, x1 - x0, y1 - y0); // Safari before 16
      g.fillStyle = nc.fill;
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = nc.edge;
      g.stroke();
      if (s.color === "auto") color = NOTE_INK;
    }
    if (s.kind === "symbol" && e.look) {
      this.paintSymbol(g, e, color);
      return;
    }
    if (s.kind === "math") {
      const k = s.size ?? 24;
      g.save();
      g.translate(s.pts[0], s.pts[1]);
      g.scale(k, k);
      g.fillStyle = color;
      g.fill(e.path);
      g.restore();
      return;
    }
    if (s.kind === "wire") {
      g.strokeStyle = color;
      g.lineWidth = lineWidth(s);
      g.lineCap = "round";
      g.lineJoin = "round";
      g.stroke(e.path);
      if (e.fill) {
        g.fillStyle = color;
        g.fill(e.fill);
      }
      return;
    }
    if (s.kind === "shape") {
      g.strokeStyle = color;
      g.lineWidth = s.width * SHAPE_WIDTH;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.stroke(e.path);
    } else if (s.kind === "text" && !fontBook.get(s.font)) {
      // font still loading: plain text so nothing disappears
      g.fillStyle = color;
      g.font = `${s.size ?? 24}px "IB Kalam", cursive`;
      (s.text ?? "").split("\n").forEach((l, i) => g.fillText(l, s.pts[0], s.pts[1] + i * (s.size ?? 24) * 1.3));
    } else {
      g.fillStyle = color;
      g.globalAlpha *= s.kind === "hl" ? HL_OPACITY : 1;
      g.fill(e.path);
    }
  }

  private paint(): void {
    this.frame = 0;
    const drag = this.dragging?.moved ? this.dragging.preview : null;
    if (this.baseDirty) {
      this.baseDirty = false;
      const g = this.bctx;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.base.width, this.base.height);
      g.setTransform(this.dpr * this.s, 0, 0, this.dpr * this.s, this.dpr * this.tx, this.dpr * this.ty);
      if (this.background === "grid") this.paintGrid(g);
      const erased = this.erasing?.ids;
      const hidden = this.preview?.hide;
      const selected = this.selection && !this.preview ? new Set(this.selection.strokes.map((s) => s.id)) : null;
      const moving = drag ? new Set([...(this.picked?.ids ?? []), ...drag.followers.map((f) => f.id)]) : null;
      for (const e of this.entries.values()) {
        if (erased?.has(e.stroke.id) || hidden?.has(e.stroke.id) || moving?.has(e.stroke.id)) continue;
        g.globalAlpha = selected?.has(e.stroke.id) ? 0.45 : 1;
        this.paintEntry(g, e);
      }
      g.globalAlpha = 1;
      if (this.previewEntry) this.paintEntry(g, this.previewEntry);
      g.globalAlpha = 1;
      if (!this.dots) {
        const visible: Stroke[] = [];
        for (const e of this.entries.values()) if (!moving?.has(e.stroke.id) && !hidden?.has(e.stroke.id)) visible.push(e.stroke);
        this.dots = junctionDots(visible);
      }
      this.paintDots(g, this.dots);
    }
    const l = this.lctx;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.clearRect(0, 0, this.live.width, this.live.height);
    l.setTransform(this.dpr * this.s, 0, 0, this.dpr * this.s, this.dpr * this.tx, this.dpr * this.ty);
    l.globalAlpha = 1;
    if (this.active && this.active.pts.length) {
      l.fillStyle = this.inkColor(this.active.color);
      l.globalAlpha = this.active.kind === "hl" ? HL_OPACITY : 1;
      l.fill(new Path2D(strokePath(this.active, false)));
      l.globalAlpha = 1;
    }
    if (this.shaping && this.shaping.stroke.pts.length) this.paintEntry(l, { stroke: this.shaping.stroke, path: new Path2D(shapePath(this.shaping.stroke)), box: [0, 0, 0, 0] });
    if (this.lasso && this.lasso.pts.length >= 4) {
      const p = this.lasso.pts;
      l.beginPath();
      l.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) l.lineTo(p[i], p[i + 1]);
      this.dashed(l);
      l.stroke();
      l.setLineDash([]);
    }
    if (drag) for (const e of drag.entries) this.paintEntry(l, e);
    this.paintWireTool(l);
    this.paintGhost(l);
    if (this.picked && this.tool === "select") this.paintFrame(l, drag);
    else this.paintHoverHint(l);
    const sel = this.selection?.box;
    const box = this.previewEntry ? this.previewEntry.box : sel ? [sel.x, sel.y, sel.x + sel.w, sel.y + sel.h] : null;
    if (box) {
      const pad = 6 / this.s;
      this.dashed(l);
      l.strokeRect(box[0] - pad, box[1] - pad, box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad);
      l.setLineDash([]);
    }
  }

  /** The selection frame: outline, each item's own outline when several are picked, handles, readout. */
  private paintFrame(l: CanvasRenderingContext2D, drag: DragPreview | null): void {
    const pad = PAD / this.s;
    const b = drag?.box ?? this.picked!.box;
    const f = { x: b.x - pad, y: b.y - pad, w: b.w + 2 * pad, h: b.h + 2 * pad };
    const ids = this.picked!.ids;
    if (ids.length > 1 && !drag) {
      l.lineWidth = 1 / this.s;
      l.strokeStyle = "rgba(79,140,255,.45)";
      for (const id of ids) {
        const e = this.entries.get(id);
        if (e) l.strokeRect(e.box[0], e.box[1], e.box[2] - e.box[0], e.box[3] - e.box[1]);
      }
    }
    l.lineWidth = 1.5 / this.s;
    l.strokeStyle = SELECT_BLUE;
    l.strokeRect(f.x, f.y, f.w, f.h);
    const d = this.dragging;
    const handles = d?.moved ? [] : this.handlesFor(this.pickedStrokes);
    if (handles.includes("rot")) {
      const [rx, ry] = this.handlePoint(f, "rot");
      l.beginPath();
      l.moveTo(rx, f.y);
      l.lineTo(rx, ry);
      l.stroke();
      l.beginPath();
      l.arc(rx, ry, 6 / this.s, 0, Math.PI * 2);
      l.fillStyle = "#ffffff";
      l.fill();
      l.stroke();
      // a small turning arrow inside
      l.beginPath();
      l.arc(rx, ry, 3 / this.s, -Math.PI * 0.9, Math.PI * 0.5);
      l.lineWidth = 1.2 / this.s;
      l.stroke();
      l.lineWidth = 1.5 / this.s;
    }
    const hs = HANDLE / this.s;
    for (const h of handles) {
      if (h === "rot") continue;
      const [hx, hy] = this.handlePoint(f, h);
      l.fillStyle = "#ffffff";
      l.fillRect(hx - hs / 2, hy - hs / 2, hs, hs);
      l.strokeRect(hx - hs / 2, hy - hs / 2, hs, hs);
    }
    if (d?.moved && d.mode !== "move") {
      const text = d.mode === "rotate" ? `${Math.round(((d.deg % 360) + 360) % 360)}°` : d.mode === "scale" ? `${Math.round(d.kx * 100)}%` : `${Math.round(d.kx * 100)}% × ${Math.round(d.ky * 100)}%`;
      this.readout(l, text, f.x + f.w / 2, f.y + f.h + 22 / this.s);
    }
  }

  /** A small label in screen pixels at a world point. */
  private readout(l: CanvasRenderingContext2D, text: string, x: number, y: number): void {
    l.save();
    l.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const p = this.screenOf(x, y);
    l.font = "600 12px system-ui, -apple-system, sans-serif";
    const w = l.measureText(text).width + 14;
    l.fillStyle = "rgba(20,23,31,.88)";
    l.beginPath();
    if (typeof l.roundRect === "function") l.roundRect(p.x - w / 2, p.y - 10, w, 20, 6);
    else l.rect(p.x - w / 2, p.y - 10, w, 20);
    l.fill();
    l.fillStyle = "#ffffff";
    l.textAlign = "center";
    l.textBaseline = "middle";
    l.fillText(text, p.x, p.y + 0.5);
    l.restore();
  }

  /** Select tool with nothing picked: outline what the pointer would pick. */
  private paintHoverHint(l: CanvasRenderingContext2D): void {
    if (this.tool !== "select" || !this.hover || this.busy || this.placing) return;
    const hit = this.hitTest(this.hover.x, this.hover.y);
    const e = hit ? this.entries.get(hit.id) : null;
    if (!e) return;
    l.lineWidth = 1 / this.s;
    l.strokeStyle = "rgba(79,140,255,.6)";
    const pad = 4 / this.s;
    l.strokeRect(e.box[0] - pad, e.box[1] - pad, e.box[2] - e.box[0] + 2 * pad, e.box[3] - e.box[1] + 2 * pad);
  }

  private paintSymbol(g: CanvasRenderingContext2D, e: Entry, color: string): void {
    const look = e.look!;
    g.save();
    g.transform(look.m[0], look.m[1], look.m[2], look.m[3], look.m[4], look.m[5]);
    g.lineWidth = look.lw;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = color;
    g.stroke(e.path);
    if (e.fill) {
      g.fillStyle = color;
      g.fill(e.fill);
    }
    g.restore();
    g.fillStyle = color;
    g.textBaseline = "middle";
    for (const t of look.texts) {
      g.font = `${t.size}px ${SYMBOL_FONT}`;
      g.textAlign = t.anchor === "middle" ? "center" : t.anchor === "end" ? "right" : "left";
      if (t.angle) {
        g.save();
        g.translate(t.x, t.y);
        g.rotate((t.angle * Math.PI) / 180);
        g.fillText(t.t, 0, 0);
        g.restore();
      } else g.fillText(t.t, t.x, t.y);
    }
  }

  private paintDots(g: CanvasRenderingContext2D, dots: { x: number; y: number; r: number }[]): void {
    if (!dots.length) return;
    g.beginPath();
    for (const d of dots) {
      g.moveTo(d.x + d.r, d.y);
      g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    }
    g.fillStyle = this.inkColor("auto");
    g.fill();
  }

  /** Wire tool: the wire being drawn, and the ports it can snap to near the pointer. */
  private paintWireTool(l: CanvasRenderingContext2D): void {
    if (this.tool !== "wire" || !this.enabled) return;
    const at = this.wiring?.b ?? (this.hover ? this.snapEnd(this.hover.x, this.hover.y) : null);
    const near = this.wiring?.b ?? this.hover;
    if (near) {
      l.fillStyle = "rgba(79,140,255,.85)";
      for (const p of this.ports(near, 80 / this.s)) {
        l.beginPath();
        l.arc(p.x, p.y, 3 / this.s, 0, Math.PI * 2);
        l.fill();
      }
    }
    if (this.wiring) {
      const s: Stroke = { id: "wiring", t: 0, color: this.color as Stroke["color"], width: this.width, pen: false, kind: "wire", pts: flat(this.wirePoints(this.wiring.a, this.wiring.b)) };
      if (this.wireArrow) s.arrow = this.wireArrow;
      this.paintEntry(l, this.entry(s));
    }
    if (at) {
      l.beginPath();
      l.arc(at.x, at.y, (at.ref ? 7 : 4) / this.s, 0, Math.PI * 2);
      l.lineWidth = 2 / this.s;
      l.strokeStyle = SELECT_BLUE;
      l.stroke();
    }
  }

  /** Placing from the library: a faint copy under the pointer. */
  private paintGhost(l: CanvasRenderingContext2D): void {
    const what = this.placing, h = this.hover;
    if (!what || !h) return;
    const x = snap(h.x), y = snap(h.y);
    let strokes: Stroke[];
    if ("sym" in what) strokes = [{ id: "ghost", t: 0, color: this.color as Stroke["color"], width: 2.5, pen: false, kind: "symbol", sym: what.sym, pts: [x, y, 0] }];
    else if ("note" in what) strokes = [ghostNote(x, y, what.note)];
    else strokes = this.opts.ghostOf?.(x, y, what) ?? [];
    l.globalAlpha = 0.45;
    for (const s of strokes) this.paintEntry(l, this.entry(s));
    l.globalAlpha = 1;
  }

  private dashed(l: CanvasRenderingContext2D): void {
    l.setLineDash([6 / this.s, 5 / this.s]);
    l.lineWidth = 1.5 / this.s;
    l.strokeStyle = SELECT_BLUE;
  }

  private paintGrid(g: CanvasRenderingContext2D): void {
    let step = GRID_SIZE;
    while (step * this.s < 12) step *= 4; // keep lines readable when zoomed out
    const x0 = -this.tx / this.s, y0 = -this.ty / this.s;
    const x1 = x0 + this.w / this.s, y1 = y0 + this.h / this.s;
    g.beginPath();
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      g.moveTo(x, y0);
      g.lineTo(x, y1);
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      g.moveTo(x0, y);
      g.lineTo(x1, y);
    }
    g.lineWidth = 1 / this.s;
    g.strokeStyle = this.dark.matches ? "rgba(255,255,255,0.10)" : "rgba(30,60,120,0.13)";
    g.stroke();
  }

  // ---------- cursor (mouse and hovering Pencil) ----------
  /** Show what pressing here would do: resize, turn, move, or draw. */
  updateCursor(): void {
    let c = "default";
    const d = this.dragging;
    if (!this.enabled) c = "default";
    else if (d) c = d.handle ? (d.handle === "rot" ? "grabbing" : CURSORS[d.handle]) : d.moved ? "move" : "default";
    else if (this.placing) c = "copy";
    else if (this.tool === "select") {
      const h = this.hover;
      const handle = h ? this.handleAt(h.x, h.y) : null;
      c = handle ? CURSORS[handle] : h && (this.insideFrame(h.x, h.y) || this.hitTest(h.x, h.y)) ? "move" : "default";
    } else c = "crosshair";
    if (this.live.style.cursor !== c) this.live.style.cursor = c;
  }

  // ---------- input ----------
  private world(e: PointerEvent): [number, number] {
    const r = this.live.getBoundingClientRect();
    return [(e.clientX - r.left - this.tx) / this.s, (e.clientY - r.top - this.ty) / this.s];
  }

  private isGestureTouch(e: PointerEvent): boolean {
    return e.pointerType === "touch" && !this.fingerDraws;
  }

  private get busy(): boolean {
    return !!(this.active || this.erasing || this.shaping || this.lasso || this.dragging || this.tapping || this.wiring);
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === "pen" && !this.penSeen) {
      this.penSeen = true;
      this.opts.onPenSeen();
    }
    if (this.isGestureTouch(e)) {
      if (this.busy) return; // palm resting while writing
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.live.setPointerCapture(e.pointerId);
      this.gesture = null;
      const [wx, wy] = this.world(e);
      this.fingerTap = this.touches.size === 1 && this.enabled && (this.tool === "select" || this.placing) ? { pointer: e.pointerId, x: wx, y: wy, cx: e.clientX, cy: e.clientY } : null;
      return;
    }
    if (!this.enabled || this.busy) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (e.pointerType === "pen") {
      // A palm that touched down first must not keep panning while the pen writes.
      this.touches.clear();
      this.gesture = null;
    }
    this.live.setPointerCapture(e.pointerId);
    const [x, y] = this.world(e);
    if (this.placing) {
      this.tapping = { pointer: e.pointerId, x, y, moved: false };
      return;
    }
    const eraser = this.tool === "eraser" || (e.buttons & 32) !== 0;
    if (eraser) {
      this.erasing = { pointer: e.pointerId, ids: new Set(), removed: [] };
      this.eraseAt(x, y);
      return;
    }
    if (this.tool === "select") {
      this.selectDown(e.pointerId, x, y, e.shiftKey);
      return;
    }
    if (this.tool === "wire") {
      const a = this.snapEnd(x, y);
      this.wiring = { pointer: e.pointerId, a, b: a };
      this.schedule();
      return;
    }
    if (this.tool === "text" || this.tool === "math") {
      if (this.preview) return; // finish or cancel the open panel first
      this.selection = null;
      this.lasso = { pointer: e.pointerId, pts: [r2(x), r2(y)], add: false };
      this.invalidate();
      return;
    }
    if (this.tool === "shape") {
      const stroke: Stroke = { id: randomToken(12), t: Date.now(), color: this.color as Stroke["color"], width: this.width, pen: false, kind: "shape", pts: [] };
      this.shaping = { pointer: e.pointerId, x0: x, y0: y, stroke };
      this.updateShape(x, y);
      return;
    }
    this.activePointer = e.pointerId;
    this.active = { id: randomToken(12), t: Date.now(), color: this.color as Stroke["color"], width: this.width, pen: e.pointerType === "pen", pts: [] };
    if (this.tool === "hl") this.active.kind = "hl";
    this.addPoint(e);
    this.schedule();
  }

  /**
   * Select tool, pen or mouse down:
   *  - on a handle: resize, stretch or turn;
   *  - inside the frame: move (a tap without moving picks the item under it);
   *  - on an item: pick it and move it in the same gesture (Shift: add or remove it instead);
   *  - on empty paper: draw a lasso (Shift: add to what is picked).
   */
  private selectDown(pointer: number, x: number, y: number, shift: boolean): void {
    const handle = this.handleAt(x, y);
    if (handle) return this.startDrag(pointer, x, y, handle, shift, null);
    if (this.picked && this.insideFrame(x, y) && !shift) return this.startDrag(pointer, x, y, null, shift, { x, y });
    const hit = this.hitTest(x, y);
    if (hit) {
      if (shift) {
        const ids = this.picked?.ids ?? [];
        this.setPick(ids.includes(hit.id) ? ids.filter((i) => i !== hit.id) : [...ids, hit.id]);
        return;
      }
      if (!this.picked?.ids.includes(hit.id)) this.setPick([hit.id]);
      return this.startDrag(pointer, x, y, null, shift, { x, y });
    }
    this.lasso = { pointer, pts: [r2(x), r2(y)], add: shift };
    this.invalidate();
  }

  private move(e: PointerEvent): void {
    if (this.touches.has(e.pointerId)) {
      const ft = this.fingerTap;
      if (ft && (ft.pointer !== e.pointerId || Math.hypot(e.clientX - ft.cx, e.clientY - ft.cy) > 10)) this.fingerTap = null;
      this.touchMove(e);
      return;
    }
    if (!this.busy && e.pointerType !== "touch") {
      const [hx, hy] = this.world(e);
      this.hover = { x: hx, y: hy };
      this.updateCursor();
      if (this.tool === "wire" || this.placing || this.tool === "select") this.schedule();
    }
    // getCoalescedEvents (Safari 18.2+) recovers the Pencil's full sample rate.
    // Its events can carry a wrong pointerId on iOS 18.2, so match on the parent event only.
    const samples = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
    const list = samples.length ? samples : [e];
    if (this.active && e.pointerId === this.activePointer) {
      for (const ev of list) this.addPoint(ev);
      this.schedule();
    } else if (this.erasing && e.pointerId === this.erasing.pointer) {
      for (const ev of list) this.eraseAt(...this.world(ev));
    } else if (this.shaping && e.pointerId === this.shaping.pointer) {
      this.updateShape(...this.world(e));
    } else if (this.wiring && e.pointerId === this.wiring.pointer) {
      const [x, y] = this.world(e);
      this.wiring.b = this.snapEnd(x, y);
      this.schedule();
    } else if (this.dragging && e.pointerId === this.dragging.pointer) {
      this.dragMove(...this.world(e), e.shiftKey);
    } else if (this.tapping && e.pointerId === this.tapping.pointer) {
      const [x, y] = this.world(e);
      if (Math.hypot(x - this.tapping.x, y - this.tapping.y) > 10 / this.s) this.tapping.moved = true;
    } else if (this.lasso && e.pointerId === this.lasso.pointer) {
      const p = this.lasso.pts;
      for (const ev of list) {
        const [x, y] = this.world(ev);
        if ((x - p[p.length - 2]) ** 2 + (y - p[p.length - 1]) ** 2 > 9 / (this.s * this.s)) p.push(r2(x), r2(y));
      }
      this.schedule();
    }
  }

  private dragMove(x: number, y: number, shift: boolean): void {
    const d = this.dragging!, p = this.picked?.box;
    if (!p) return;
    if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 4 / this.s) return;
    const first = !d.moved;
    d.moved = true;
    d.tapAt = null;
    // Diagrams stay on the grid, so ports keep lining up with wires.
    const picked = this.pickedStrokes;
    const grid = picked.some(isDiagram);
    if (d.mode === "move") {
      d.dx = grid ? snap(x - d.x0) : x - d.x0;
      d.dy = grid ? snap(y - d.y0) : y - d.y0;
    } else if (d.mode === "scale") {
      // Projection on the diagonal from the fixed corner: the corner follows the pointer.
      const hx = d.x0 - d.ax, hy = d.y0 - d.ay, len = hx * hx + hy * hy;
      let k = len > 0 ? ((x - d.ax) * hx + (y - d.ay) * hy) / len : 1;
      k = Math.min(10, Math.max(0.1, k));
      if (grid) k = Math.max(0.25, Math.round(k * 4) / 4);
      d.kx = d.ky = k;
    } else if (d.mode === "stretch") {
      const h = d.handle!;
      const kx = h === "e" || h === "w" ? (x - d.ax) / (d.x0 - d.ax || 1) : 1;
      const ky = h === "n" || h === "s" ? (y - d.ay) / (d.y0 - d.ay || 1) : 1;
      d.kx = Math.min(20, Math.max(0.05, kx));
      d.ky = Math.min(20, Math.max(0.05, ky));
    } else {
      const a0 = Math.atan2(d.y0 - d.ay, d.x0 - d.ax), a1 = Math.atan2(y - d.ay, x - d.ax);
      let deg = ((a1 - a0) * 180) / Math.PI;
      if (grid) deg = Math.round(deg / 90) * 90;
      else if (shift) deg = Math.round(deg / 15) * 15;
      else {
        // Settle on 45° steps when close, so straight is easy to hit.
        const near = Math.round(deg / 45) * 45;
        if (Math.abs(deg - near) < 4) deg = near;
      }
      d.deg = deg;
    }
    d.preview = this.computeDrag();
    if (first) {
      this.dots = null;
      this.invalidate(); // take the moving items off the base layer once
    } else this.schedule(); // after that only the live layer changes
    this.updateCursor();
  }

  private up(e: PointerEvent): void {
    if (this.touches.delete(e.pointerId)) {
      this.gesture = null;
      const ft = this.fingerTap;
      this.fingerTap = null;
      if (ft && ft.pointer === e.pointerId && e.type === "pointerup" && this.touches.size === 0) this.tap(ft.x, ft.y, false);
      return;
    }
    if (this.active && e.pointerId === this.activePointer) {
      // pointercancel from Safari still ends a valid stroke: keep what was drawn.
      const s = this.active;
      this.active = null;
      this.activePointer = -1;
      if (s.pts.length) this.commit([{ op: "add", strokes: [s] }], [{ op: "remove", ids: [s.id] }]);
      this.schedule();
    } else if (this.erasing && e.pointerId === this.erasing.pointer) {
      const er = this.erasing;
      this.erasing = null;
      if (er.removed.length) {
        for (const s of er.removed) this.entries.delete(s.id);
        this.commit([{ op: "remove", ids: er.removed.map((s) => s.id) }], [{ op: "add", strokes: er.removed }], true);
      }
      this.invalidate();
    } else if (this.shaping && e.pointerId === this.shaping.pointer) {
      const sh = this.shaping;
      this.shaping = null;
      const p = sh.stroke.pts;
      let len = 0;
      for (let i = 3; i < p.length; i += 3) len += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]);
      if (len > 4) this.commit([{ op: "add", strokes: [sh.stroke] }], [{ op: "remove", ids: [sh.stroke.id] }]);
      this.schedule();
    } else if (this.wiring && e.pointerId === this.wiring.pointer) {
      const { a, b } = this.wiring;
      this.wiring = null;
      if ((a.x !== b.x || a.y !== b.y) && e.type !== "pointercancel") {
        const s: Stroke = { id: randomToken(12), t: Date.now(), color: this.color as Stroke["color"], width: this.width, pen: false, kind: "wire", pts: flat(this.wirePoints(a, b)) };
        if (a.ref) s.from = a.ref;
        if (b.ref) s.to = b.ref;
        if (this.wireArrow) s.arrow = this.wireArrow;
        this.commit([{ op: "add", strokes: [s] }], [{ op: "remove", ids: [s.id] }]);
      }
      this.schedule();
    } else if (this.dragging && e.pointerId === this.dragging.pointer) {
      const d = this.dragging;
      const after = d.moved ? d.preview : null;
      const before = this.pickedStrokes;
      this.dragging = null;
      this.dots = null;
      if (after && after.changed.length && e.type !== "pointercancel") {
        const olds = [...before, ...after.followers.map((f) => this.entries.get(f.id)!.stroke)];
        this.replace(olds, [...after.changed, ...after.followers]);
        this.setPick(after.changed.map((s) => s.id), false);
      } else if (d.tapAt && e.type === "pointerup") this.tap(d.tapAt.x, d.tapAt.y, d.shift);
      this.invalidate();
      this.updateCursor();
    } else if (this.tapping && e.pointerId === this.tapping.pointer) {
      const t = this.tapping;
      this.tapping = null;
      if (!t.moved && e.type !== "pointercancel") this.tap(t.x, t.y, false);
    } else if (this.lasso && e.pointerId === this.lasso.pointer) {
      const { pts, add } = this.lasso;
      this.lasso = null;
      if (this.tool === "select") this.pickFromLasso(pts, add);
      else this.finishLasso(pts);
      this.schedule();
    }
  }

  /** A tap: place from the library, pick (select tool), or open what was tapped (text and maths tools). */
  private tap(x: number, y: number, shift: boolean): void {
    if (this.placing) {
      this.opts.onPlace(snap(x), snap(y), this.placing);
      return;
    }
    if (this.tool === "select") {
      const hit = this.hitTest(x, y);
      if (!hit) {
        if (!shift && !this.insideFrame(x, y)) this.setPick([]);
        return;
      }
      if (shift) return;
      // A second tap on the same thing opens its editor.
      const now = Date.now();
      if (this.lastTap?.id === hit.id && now - this.lastTap.at < 450 && isEditable(hit)) {
        this.lastTap = null;
        this.setPick([hit.id]);
        this.opts.onEdit(hit);
        return;
      }
      this.lastTap = { id: hit.id, at: now };
      this.setPick([hit.id]);
      return;
    }
    const hit = this.hitTest(x, y, (s) => (this.tool === "math" ? s.kind === "math" : s.kind === "text"));
    if (hit) this.opts.onTapItem(hit);
  }

  private cancelActive(): void {
    this.active = null;
    this.activePointer = -1;
    this.erasing = null;
    this.shaping = null;
    this.lasso = null;
    this.dragging = null;
    this.tapping = null;
    this.wiring = null;
    this.touches.clear();
    this.gesture = null;
    this.fingerTap = null;
  }

  private addPoint(e: PointerEvent): void {
    const s = this.active!;
    const [x, y] = this.world(e);
    let p = 0.5;
    if (e.pointerType === "pen") p = e.pressure > 0 ? e.pressure : s.pts.length ? s.pts[s.pts.length - 1] : 0.5;
    const n = s.pts.length;
    if (n >= 3) {
      const dx = x - s.pts[n - 3], dy = y - s.pts[n - 2];
      if (dx * dx + dy * dy < 0.09 / (this.s * this.s)) return; // sub-pixel jitter
    }
    s.pts.push(r2(x), r2(y), r2(Math.min(1, Math.max(0, p))));
  }

  private updateShape(x: number, y: number): void {
    const sh = this.shaping!;
    sh.stroke.pts = shapePoints(this.shape, sh.x0, sh.y0, x, y, this.width);
    this.schedule();
  }

  /** Text or maths tool: the circled handwriting, or a tap on an existing text item or equation. */
  private finishLasso(pts: number[]): void {
    let len = 0;
    for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (len < 12 / this.s) {
      this.tap(pts[0], pts[1], false);
      return;
    }
    const chosen: Stroke[] = [];
    for (const e of this.entries.values()) {
      const s = e.stroke;
      if (s.kind) continue; // only handwriting (pen ink) is recognised
      let inside = 0, total = 0;
      for (let i = 0; i < s.pts.length; i += 3, total++) if (pointInPolygon(s.pts[i], s.pts[i + 1], pts)) inside++;
      if (total && inside / total >= 0.6) chosen.push(s);
    }
    if (!chosen.length) {
      this.opts.onSelect(null);
      return;
    }
    const box = this.boxOf(chosen.map((s) => s.id))!;
    this.selection = { strokes: chosen, box };
    this.invalidate();
    this.opts.onSelect(this.selection);
  }

  private eraseAt(x: number, y: number): void {
    const er = this.erasing!;
    const rad = 10 / this.s;
    let hit = false;
    for (const e of this.entries.values()) {
      if (er.ids.has(e.stroke.id)) continue;
      const [x0, y0, x1, y1] = e.box;
      if (x < x0 - rad || x > x1 + rad || y < y0 - rad || y > y1 + rad) continue;
      const s = e.stroke;
      const near = s.kind === "text" || s.kind === "math" ? true : nearStroke(s, x, y, rad);
      if (near) {
        er.ids.add(s.id);
        er.removed.push(s);
        hit = true;
      }
    }
    if (hit) this.invalidate();
  }

  private touchMove(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId)!;
    const r = this.live.getBoundingClientRect();
    if (this.touches.size === 1) {
      this.tx += e.clientX - t.x;
      this.ty += e.clientY - t.y;
    }
    t.x = e.clientX;
    t.y = e.clientY;
    if (this.touches.size >= 2) {
      const [a, b] = [...this.touches.values()];
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.gesture) {
        this.tx += cx - this.gesture.cx;
        this.ty += cy - this.gesture.cy;
        if (this.gesture.dist > 0) this.zoomAt(dist / this.gesture.dist, cx, cy);
      }
      this.gesture = { dist, cx, cy };
    }
    this.invalidate();
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const r = this.live.getBoundingClientRect();
    if (e.ctrlKey) this.zoomAt(Math.exp(-e.deltaY / 200), e.clientX - r.left, e.clientY - r.top);
    else {
      this.tx -= e.deltaX;
      this.ty -= e.deltaY;
    }
    this.invalidate();
  }
}

/** The look of a blank sticky note while it is being placed. */
export function ghostNote(x: number, y: number, fill: NoteColor, size = 22, nw = 200): Stroke {
  const s: Stroke = { id: "ghostnote", t: 0, color: "auto", width: 1, pen: false, kind: "text", text: " ", font: "kalam", size, note: true, nw, pts: [x + size * 0.45, y + size * 0.45 + size * 0.95, 0] };
  if (fill !== "yellow") s.fill = fill;
  return s;
}

function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/** Points of a shape dragged from (x0, y0) to (x1, y1), as a flat [x, y, p] list. */
export function shapePoints(kind: ShapeKind, x0: number, y0: number, x1: number, y1: number, width: number): number[] {
  const P = (x: number, y: number) => [r2(x), r2(y), 0.5];
  switch (kind) {
    case "rect":
      return [...P(x0, y0), ...P(x1, y0), ...P(x1, y1), ...P(x0, y1), ...P(x0, y0)];
    case "ellipse": {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
      const out: number[] = [];
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        out.push(...P(cx + rx * Math.cos(a), cy + ry * Math.sin(a)));
      }
      return out;
    }
    case "arrow": {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const head = Math.min(len * 0.4, 10 + width * 3);
      const a = Math.atan2(y1 - y0, x1 - x0), spread = 0.45;
      return [
        ...P(x0, y0), ...P(x1, y1),
        ...P(x1 - head * Math.cos(a - spread), y1 - head * Math.sin(a - spread)),
        ...P(x1, y1),
        ...P(x1 - head * Math.cos(a + spread), y1 - head * Math.sin(a + spread)),
      ];
    }
    default:
      return [...P(x0, y0), ...P(x1, y1)];
  }
}

/** Ray casting; poly is a flat [x, y, ...] list (closed implicitly). */
export function pointInPolygon(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Is (x, y) on a stroke: inside a symbol's body, or within `rad` of a line? */
function nearStroke(s: Stroke, x: number, y: number, rad: number): boolean {
  if (s.kind === "symbol") {
    const b = symbolBox(s, getSymbol(s.sym) ?? { w: 48, h: 48 });
    return x >= b.x - rad && x <= b.x + b.w + rad && y >= b.y - rad && y <= b.y + b.h + rad;
  }
  if (s.kind === "wire") return strokeNear(s, x, y, rad + lineWidth(s));
  return strokeNear(s, x, y, rad + s.width * (s.kind === "shape" ? SHAPE_WIDTH : 1));
}

function strokeNear(s: Stroke, x: number, y: number, rad: number): boolean {
  const p = s.pts;
  const r2 = rad * rad;
  if (p.length === 3) return (p[0] - x) ** 2 + (p[1] - y) ** 2 <= r2;
  for (let i = 0; i + 5 < p.length; i += 3) {
    const ax = p[i], ay = p[i + 1], bx = p[i + 3], by = p[i + 4];
    const dx = bx - ax, dy = by - ay;
    const len = dx * dx + dy * dy;
    let t = len ? ((x - ax) * dx + (y - ay) * dy) / len : 0;
    t = Math.max(0, Math.min(1, t));
    const qx = ax + t * dx - x, qy = ay + t * dy - y;
    if (qx * qx + qy * qy <= r2) return true;
  }
  return false;
}
