// The handwriting surface.
//  - base canvas: grid + finished strokes (cached Path2D per stroke)
//  - live canvas: what is being drawn right now (stroke, shape, lasso, selection box)
// Apple Pencil arrives as pointerType "pen" with real pressure. Fingers pan/zoom
// unless "finger draws" is on; touches are ignored while the pen is down (palm rejection).
import { transformStrokes, type Stroke, type StrokeOp, type InkDrawing } from "../../../shared/drawing";
import { AUTO_INK_DARK, AUTO_INK_LIGHT, GRID_SIZE, HL_OPACITY, NOTE_EDGE, NOTE_FILL, NOTE_INK, SHAPE_WIDTH, noteRect, shapePath, strokePath, type Box } from "../../../shared/render";
import { estimateTextBox } from "../../../shared/text";
import { randomToken, type ShapeKind, type Tool } from "../connection/store";
import { ensureFont, fontBook } from "../fonts";

interface Entry { stroke: Stroke; path: Path2D; box: [number, number, number, number] }
interface UndoItem { ops: StrokeOp[]; inverse: StrokeOp[] }

export interface Selection {
  strokes: Stroke[];
  box: { x: number; y: number; w: number; h: number };
}

export interface BoardOptions {
  onOp(ops: StrokeOp[]): void;
  onHistory(): void;
  onPenSeen(): void;
  /** Text tool: handwriting was circled (null = nothing handwritten inside the lasso). */
  onSelect(sel: Selection | null): void;
  /** Text or type tool: an existing text item was tapped. */
  onTapText(s: Stroke): void;
  /** Type tool: an empty spot was tapped (world coordinates). */
  onTypeAt(x: number, y: number): void;
  /** Select tool: the picked strokes changed (empty = nothing picked). */
  onPick(strokes: Stroke[]): void;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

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

  private active: Stroke | null = null;
  private activePointer = -1;
  private erasing: { pointer: number; ids: Set<string>; removed: Stroke[] } | null = null;
  private shaping: { pointer: number; x0: number; y0: number; stroke: Stroke } | null = null;
  private lasso: { pointer: number; pts: number[] } | null = null;
  private selection: Selection | null = null;
  private preview: { stroke: Stroke | null; hide: Set<string> } | null = null;
  private previewEntry: Entry | null = null;
  private picked: { ids: string[]; box: Box } | null = null;
  private dragging: { pointer: number; mode: "move" | "scale"; x0: number; y0: number; dx: number; dy: number; k: number; moved: boolean } | null = null;
  private tapping: { pointer: number; x: number; y: number; moved: boolean } | null = null;
  private touches = new Map<number, { x: number; y: number }>();
  /** A lone finger that may turn out to be a tap (type and select tools work with a finger tap). */
  private fingerTap: { pointer: number; x: number; y: number; cx: number; cy: number } | null = null;
  private gesture: { dist: number; cx: number; cy: number } | null = null;
  private frame = 0;
  private baseDirty = false;
  private dark = matchMedia("(prefers-color-scheme: dark)");

  constructor(container: HTMLElement, private opts: BoardOptions) {
    this.el = container;
    this.base = document.createElement("canvas");
    this.live = document.createElement("canvas");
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
      const b = s.note ? noteRect(t, s.size ?? 24) : t;
      return { stroke: s, path: new Path2D(layout?.d ?? ""), box: [b.x, b.y, b.x + b.w, b.y + b.h] };
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 3) {
      x0 = Math.min(x0, s.pts[i]); y0 = Math.min(y0, s.pts[i + 1]);
      x1 = Math.max(x1, s.pts[i]); y1 = Math.max(y1, s.pts[i + 1]);
    }
    const pad = s.width * (s.kind === "shape" ? SHAPE_WIDTH : 1.5);
    const path = new Path2D(s.kind === "shape" ? shapePath(s) : strokePath(s));
    return { stroke: s, path, box: [x0 - pad, y0 - pad, x1 + pad, y1 + pad] };
  }

  /** Re-layout text items (a font finished loading). */
  refreshText(): void {
    for (const [id, e] of this.entries) if (e.stroke.kind === "text") this.entries.set(id, this.entry(e.stroke));
    if (this.preview?.stroke) this.previewEntry = this.entry(this.preview.stroke);
    this.invalidate();
  }

  private applyInternal(ops: StrokeOp[]): void {
    for (const op of ops) {
      if (op.op === "add") for (const s of op.strokes) this.entries.set(s.id, this.entry(s));
      else for (const id of op.ids) this.entries.delete(id);
    }
    if (this.picked) this.setPick(this.picked.ids.filter((id) => this.entries.has(id)), false);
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

  private setPick(ids: string[], notify = true): void {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of ids) {
      const b = this.entries.get(id)?.box;
      if (!b) continue;
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
    const prev = this.picked?.ids.join() ?? "";
    this.picked = Number.isFinite(x0) ? { ids, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } } : null;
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

  /** Where a world point is on screen, relative to the board element. */
  screenOf(x: number, y: number): { x: number; y: number } {
    return { x: x * this.s + this.tx, y: y * this.s + this.ty };
  }

  /** The topmost stroke under a world point. */
  private hitTest(x: number, y: number, onlyText = false): Stroke | null {
    const rad = 10 / this.s;
    for (const e of [...this.entries.values()].reverse()) {
      const s = e.stroke;
      if (onlyText && s.kind !== "text") continue;
      const [x0, y0, x1, y1] = e.box;
      if (x < x0 - rad || x > x1 + rad || y < y0 - rad || y > y1 + rad) continue;
      if (s.kind === "text" || strokeNear(s, x, y, rad + s.width * (s.kind === "shape" ? SHAPE_WIDTH : 1))) return s;
    }
    return null;
  }

  private pickFromLasso(pts: number[]): void {
    let len = 0;
    for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (len < 12 / this.s) {
      const hit = this.hitTest(pts[0], pts[1]);
      this.setPick(hit ? [hit.id] : []);
      return;
    }
    const ids: string[] = [];
    for (const e of this.entries.values()) {
      const s = e.stroke;
      if (s.kind === "text") {
        if (pointInPolygon((e.box[0] + e.box[2]) / 2, (e.box[1] + e.box[3]) / 2, pts)) ids.push(s.id);
        continue;
      }
      let inside = 0, total = 0;
      for (let i = 0; i < s.pts.length; i += 3, total++) if (pointInPolygon(s.pts[i], s.pts[i + 1], pts)) inside++;
      if (total && inside / total >= 0.5) ids.push(s.id);
    }
    this.setPick(ids);
  }

  /** The picked strokes as they would be after the current drag. */
  private draggedStrokes(): Stroke[] {
    const d = this.dragging, p = this.picked;
    if (!d || !p) return [];
    return transformStrokes(this.pickedStrokes, p.box.x, p.box.y, d.k, d.dx, d.dy);
  }

  private commit(ops: StrokeOp[], inverse: StrokeOp[], alreadyApplied = false): void {
    if (!alreadyApplied) this.applyInternal(ops);
    this.undoStack.push({ ops, inverse });
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack = [];
    this.opts.onOp(ops);
    this.opts.onHistory();
  }

  undo(): void {
    const it = this.undoStack.pop();
    if (!it) return;
    this.applyInternal(it.inverse);
    this.redoStack.push(it);
    this.opts.onOp(it.inverse);
    this.opts.onHistory();
  }

  redo(): void {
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

  /** Swap strokes for others in one undoable step (handwriting -> text, text edits). */
  replace(remove: Stroke[], add: Stroke[]): void {
    const ops: StrokeOp[] = [{ op: "remove", ids: remove.map((s) => s.id) }, { op: "add", strokes: add }];
    const inverse: StrokeOp[] = [{ op: "remove", ids: add.map((s) => s.id) }, { op: "add", strokes: remove }];
    this.commit(ops, inverse);
  }

  // ---------- selection + preview (text tool) ----------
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
      g.beginPath();
      if (typeof g.roundRect === "function") g.roundRect(x0, y0, x1 - x0, y1 - y0, Math.min(10, (y1 - y0) * 0.12));
      else g.rect(x0, y0, x1 - x0, y1 - y0); // Safari before 16
      g.fillStyle = NOTE_FILL;
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = NOTE_EDGE;
      g.stroke();
      if (s.color === "auto") color = NOTE_INK;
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
      const moving = this.dragging?.moved ? new Set(this.picked?.ids ?? []) : null;
      for (const e of this.entries.values()) {
        if (erased?.has(e.stroke.id) || hidden?.has(e.stroke.id) || moving?.has(e.stroke.id)) continue;
        g.globalAlpha = selected?.has(e.stroke.id) ? 0.45 : 1;
        this.paintEntry(g, e);
      }
      g.globalAlpha = 1;
      if (this.previewEntry) this.paintEntry(g, this.previewEntry);
      g.globalAlpha = 1;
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
    if (this.dragging?.moved) for (const s of this.draggedStrokes()) this.paintEntry(l, this.entry(s));
    if (this.picked && this.tool === "select") {
      const d = this.dragging?.moved ? this.dragging : null;
      const p = this.picked.box;
      const k = d?.k ?? 1, dx = d?.dx ?? 0, dy = d?.dy ?? 0;
      const pad = 8 / this.s;
      const x = p.x + dx - pad, y = p.y + dy - pad, w = p.w * k + 2 * pad, h = p.h * k + 2 * pad;
      this.dashed(l);
      l.strokeRect(x, y, w, h);
      l.setLineDash([]);
      l.beginPath();
      l.arc(x + w, y + h, 7 / this.s, 0, Math.PI * 2); // resize handle
      l.fillStyle = "#4f8cff";
      l.fill();
      l.lineWidth = 2 / this.s;
      l.strokeStyle = "#ffffff";
      l.stroke();
    }
    const sel = this.selection?.box;
    const box = this.previewEntry ? this.previewEntry.box : sel ? [sel.x, sel.y, sel.x + sel.w, sel.y + sel.h] : null;
    if (box) {
      const pad = 6 / this.s;
      this.dashed(l);
      l.strokeRect(box[0] - pad, box[1] - pad, box[2] - box[0] + 2 * pad, box[3] - box[1] + 2 * pad);
      l.setLineDash([]);
    }
  }

  private dashed(l: CanvasRenderingContext2D): void {
    l.setLineDash([6 / this.s, 5 / this.s]);
    l.lineWidth = 1.5 / this.s;
    l.strokeStyle = "#4f8cff";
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

  // ---------- input ----------
  private world(e: PointerEvent): [number, number] {
    const r = this.live.getBoundingClientRect();
    return [(e.clientX - r.left - this.tx) / this.s, (e.clientY - r.top - this.ty) / this.s];
  }

  private isGestureTouch(e: PointerEvent): boolean {
    return e.pointerType === "touch" && !this.fingerDraws;
  }

  private get busy(): boolean {
    return !!(this.active || this.erasing || this.shaping || this.lasso || this.dragging || this.tapping);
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
      this.fingerTap = this.touches.size === 1 && this.enabled && (this.tool === "type" || this.tool === "select") ? { pointer: e.pointerId, x: wx, y: wy, cx: e.clientX, cy: e.clientY } : null;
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
    const eraser = this.tool === "eraser" || (e.buttons & 32) !== 0;
    if (eraser) {
      this.erasing = { pointer: e.pointerId, ids: new Set(), removed: [] };
      this.eraseAt(x, y);
      return;
    }
    if (this.tool === "select") {
      const p = this.picked?.box;
      if (p) {
        const pad = 8 / this.s, grab = 16 / this.s;
        const hx = p.x + p.w + pad, hy = p.y + p.h + pad;
        const onHandle = Math.abs(x - hx) <= grab && Math.abs(y - hy) <= grab;
        const inside = x >= p.x - pad && x <= p.x + p.w + pad && y >= p.y - pad && y <= p.y + p.h + pad;
        if (onHandle || inside) {
          this.dragging = { pointer: e.pointerId, mode: onHandle ? "scale" : "move", x0: x, y0: y, dx: 0, dy: 0, k: 1, moved: false };
          return;
        }
      }
      this.lasso = { pointer: e.pointerId, pts: [r2(x), r2(y)] };
      this.invalidate();
      return;
    }
    if (this.tool === "type") {
      this.tapping = { pointer: e.pointerId, x, y, moved: false };
      return;
    }
    if (this.tool === "text") {
      if (this.preview) return; // finish or cancel the open text panel first
      this.selection = null;
      this.lasso = { pointer: e.pointerId, pts: [r2(x), r2(y)] };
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

  private move(e: PointerEvent): void {
    if (this.touches.has(e.pointerId)) {
      const ft = this.fingerTap;
      if (ft && (ft.pointer !== e.pointerId || Math.hypot(e.clientX - ft.cx, e.clientY - ft.cy) > 10)) this.fingerTap = null;
      this.touchMove(e);
      return;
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
    } else if (this.dragging && e.pointerId === this.dragging.pointer) {
      const d = this.dragging, p = this.picked!.box;
      const [x, y] = this.world(e);
      if (!d.moved && Math.hypot(x - d.x0, y - d.y0) < 4 / this.s) return;
      d.moved = true;
      if (d.mode === "move") {
        d.dx = x - d.x0;
        d.dy = y - d.y0;
      } else {
        const from = Math.hypot(d.x0 - p.x, d.y0 - p.y);
        d.k = from > 0 ? Math.min(10, Math.max(0.1, Math.hypot(x - p.x, y - p.y) / from)) : 1;
      }
      this.invalidate();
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

  private up(e: PointerEvent): void {
    if (this.touches.delete(e.pointerId)) {
      this.gesture = null;
      const ft = this.fingerTap;
      this.fingerTap = null;
      if (ft && ft.pointer === e.pointerId && e.type === "pointerup" && this.touches.size === 0) this.tap(ft.x, ft.y);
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
    } else if (this.dragging && e.pointerId === this.dragging.pointer) {
      const d = this.dragging;
      const after = d.moved ? this.draggedStrokes() : [];
      const before = this.pickedStrokes;
      this.dragging = null;
      if (after.length) {
        this.replace(before, after);
        this.setPick(after.map((s) => s.id), false);
      }
      this.invalidate();
    } else if (this.tapping && e.pointerId === this.tapping.pointer) {
      const t = this.tapping;
      this.tapping = null;
      if (!t.moved && e.type !== "pointercancel") this.tap(t.x, t.y);
    } else if (this.lasso && e.pointerId === this.lasso.pointer) {
      const pts = this.lasso.pts;
      this.lasso = null;
      if (this.tool === "select") this.pickFromLasso(pts);
      else this.finishLasso(pts);
      this.schedule();
    }
  }

  /** A tap with the type tool (text under it: edit it) or the select tool (pick what is under it). */
  private tap(x: number, y: number): void {
    if (this.tool === "select") {
      const hit = this.hitTest(x, y);
      this.setPick(hit ? [hit.id] : []);
      return;
    }
    const hit = this.hitTest(x, y, true);
    if (hit) this.opts.onTapText(hit);
    else this.opts.onTypeAt(x, y);
  }

  private cancelActive(): void {
    this.active = null;
    this.activePointer = -1;
    this.erasing = null;
    this.shaping = null;
    this.lasso = null;
    this.dragging = null;
    this.tapping = null;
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

  private finishLasso(pts: number[]): void {
    let len = 0;
    for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (len < 12 / this.s) {
      // a tap: edit the text item under it, if any
      const [x, y] = [pts[0], pts[1]];
      const hit = [...this.entries.values()].reverse().find((e) => e.stroke.kind === "text" && x >= e.box[0] - 6 && x <= e.box[2] + 6 && y >= e.box[1] - 6 && y <= e.box[3] + 6);
      if (hit) this.opts.onTapText(hit.stroke);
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
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of chosen) {
      const b = this.entries.get(s.id)!.box;
      x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]);
    }
    this.selection = { strokes: chosen, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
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
      const near = s.kind === "text" ? true : strokeNear(s, x, y, rad + s.width * (s.kind === "shape" ? SHAPE_WIDTH : 1));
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
