// The library sidebar: search, shelves (recent, sticky notes, templates, the seven symbol
// categories), a drawing-standard filter, and tiles that are tapped (then the page) or dragged onto it.
import { NOTE_COLOR_IDS, type InkDrawing, type NoteColor, type Stroke } from "../../../shared/drawing";
import { NOTE_COLORS, renderSvg } from "../../../shared/render";
import { ALL_SYMBOLS, CATEGORIES, getSymbol, groupsOf, searchSymbols, type CategoryId, type Std, type SymbolDef } from "../../../shared/symbols";
import { instantiate, TEMPLATES, type Template } from "../../../shared/symbols/templates";
import { ghostNote, type Board, type Placing } from "../canvas/board";

export type Shelf = "recent" | "notes" | "templates" | CategoryId;

export interface LibraryState {
  shelf: Shelf;
  std: "" | Std;
  recent: string[];
}

export interface LibraryOptions {
  board: Board;
  state: LibraryState;
  /** Shelf, standard or recent list changed: save them. */
  onChange(): void;
  /** A tile was tapped: the board now waits for a tap on the page. */
  onArm(what: Placing | null, name: string): void;
}

const SHORT: Record<CategoryId, string> = {
  analog: "Analog", digital: "Digital", embedded: "Embedded", electrical: "Electrical", power: "Power", network: "Network", system: "System",
};
const RECENT_MAX = 18;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const dark = matchMedia("(prefers-color-scheme: dark)");

/** Tile picture: the symbol or template drawn by the same SVG exporter as the saved drawing. */
function tileImage(strokes: Stroke[]): string {
  const doc: InkDrawing = { format: "inkbridge", v: 1, id: "ink_000000", rev: 0, created: 0, modified: 0, width: 1, height: 1, bg: "blank", exportGrid: false, strokes };
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(renderSvg(doc, { exportWidth: 1 }));
}

const inkHex = (): Stroke["color"] => (dark.matches ? "#e8eaf0" : "#1b1f2a");

export class Library {
  readonly el = $("library");
  private body = $("libBody");
  private search = $<HTMLInputElement>("libSearch");
  private images = new Map<string, string>();
  private armed: { key: string; what: Placing } | null = null;
  private drag: { pointer: number; x: number; y: number; what: Placing; name: string; key: string; active: boolean } | null = null;

  constructor(readonly opts: LibraryOptions) {
    this.search.placeholder = `Search ${ALL_SYMBOLS.length} symbols`;
    this.buildShelves();
    this.search.addEventListener("input", () => this.render());
    $("libClear").addEventListener("click", () => {
      this.search.value = "";
      this.render();
      this.search.focus();
    });
    for (const b of this.el.querySelectorAll<HTMLElement>("[data-std]"))
      b.addEventListener("click", () => {
        this.opts.state.std = (b.dataset.std ?? "") as LibraryState["std"];
        this.opts.onChange();
        this.render();
      });
    dark.addEventListener("change", () => {
      this.images.clear();
      if (this.open) this.render();
    });
    // Tiles: a tap arms the board, a drag carries the part onto the page.
    this.body.addEventListener("pointerdown", (e) => this.down(e));
    this.body.addEventListener("pointermove", (e) => this.move(e));
    this.body.addEventListener("pointerup", (e) => this.up(e));
    this.body.addEventListener("pointercancel", (e) => this.cancelDrag(e));
    this.body.addEventListener("click", (e) => {
      // Keyboard (Enter/Space on a focused tile); pointer taps are handled on pointerup.
      if (e.detail !== 0) return;
      const t = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
      if (t) this.arm(t.dataset.key!);
    });
    this.body.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  get open(): boolean {
    return !this.el.hidden;
  }

  setOpen(open: boolean): void {
    this.el.hidden = !open;
    document.body.classList.toggle("lib-open", open);
    if (open) this.render();
    else this.disarm();
  }

  /** The board placed what was armed (or the tool changed): clear the highlight. */
  disarm(): void {
    if (!this.armed) return;
    this.armed = null;
    this.opts.board.placing = null;
    this.mark();
  }

  /** Remember a symbol that was just placed. */
  remember(id: string): void {
    const st = this.opts.state;
    st.recent = [id, ...st.recent.filter((x) => x !== id)].slice(0, RECENT_MAX);
    this.opts.onChange();
    if (this.open && st.shelf === "recent" && !this.search.value.trim()) this.render();
  }

  private buildShelves(): void {
    const shelves: { id: Shelf; name: string; title: string }[] = [
      { id: "recent", name: "Recent", title: "Recently placed symbols" },
      { id: "notes", name: "Notes", title: "Sticky notes" },
      { id: "templates", name: "Templates", title: "Ready-made diagrams" },
      ...CATEGORIES.map((c) => ({ id: c.id, name: SHORT[c.id], title: c.name })),
    ];
    $("libShelves").replaceChildren(...shelves.map((s) => {
      const b = document.createElement("button");
      b.dataset.shelf = s.id;
      b.textContent = s.name;
      b.title = s.title;
      b.addEventListener("click", () => {
        this.opts.state.shelf = s.id;
        this.search.value = "";
        this.opts.onChange();
        this.render();
        this.body.scrollTop = 0;
      });
      return b;
    }));
  }

  render(): void {
    const st = this.opts.state;
    const std = st.std || undefined;
    for (const b of this.el.querySelectorAll<HTMLElement>("[data-shelf]")) b.classList.toggle("on", b.dataset.shelf === st.shelf);
    for (const b of this.el.querySelectorAll<HTMLElement>("[data-std]")) b.classList.toggle("on", (b.dataset.std ?? "") === st.std);
    const q = this.search.value.trim();
    $("libClear").hidden = !q;
    // IEC / ANSI only means something for symbols.
    this.el.querySelector<HTMLElement>(".lib-std")!.hidden = !q && (st.shelf === "notes" || st.shelf === "templates");
    const out: HTMLElement[] = [];
    if (q) {
      const hits = searchSymbols(q, { std, limit: 120 });
      const tpl = TEMPLATES.filter((t) => q.toLowerCase().split(/\s+/).every((w) => `${t.name} ${t.tags}`.toLowerCase().includes(w)));
      if (/^(sticky|notes?|post)/i.test(q)) out.push(this.heading("Sticky notes"), this.noteGrid());
      out.push(this.heading(hits.length ? `${hits.length}${hits.length === 120 ? "+" : ""} symbol${hits.length > 1 ? "s" : ""}` : "No symbols match"));
      if (hits.length) out.push(this.grid(hits, true));
      if (tpl.length) out.push(this.heading("Templates"), this.templateGrid(tpl));
    } else if (st.shelf === "recent") {
      const recent = st.recent.map((id) => getSymbol(id)).filter((s): s is SymbolDef => !!s && (!std || !s.std || s.std === std));
      if (recent.length) out.push(this.grid(recent, true));
      else out.push(this.note("Symbols you place show up here. Pick a category above, or search."));
    } else if (st.shelf === "notes") {
      out.push(this.note("Tap a colour, then tap the page (or drag a note onto it) and write. Select a note to move it, recolour it, or drag its side handles to make it wider."));
      out.push(this.noteGrid());
    } else if (st.shelf === "templates") {
      out.push(this.note("Complete circuits and diagrams. Every part stays editable."));
      out.push(this.templateGrid(TEMPLATES));
    } else {
      for (const g of groupsOf(st.shelf, std)) out.push(this.heading(g.name), this.grid(g.symbols, false));
    }
    this.body.replaceChildren(...out);
    this.mark();
  }

  private heading(t: string): HTMLElement {
    const h = document.createElement("div");
    h.className = "lib-group";
    h.textContent = t;
    return h;
  }

  private note(t: string): HTMLElement {
    const p = document.createElement("p");
    p.className = "lib-note";
    p.textContent = t;
    return p;
  }

  private grid(symbols: SymbolDef[], showCat: boolean): HTMLElement {
    const g = document.createElement("div");
    g.className = "lib-grid";
    for (const s of symbols) {
      const img = this.images.get(s.id) ?? tileImage([{ id: "t", t: 0, color: inkHex(), width: 3, pen: false, kind: "symbol", sym: s.id, pts: [0, 0, 0] }]);
      this.images.set(s.id, img);
      const cat = showCat ? CATEGORIES.find((c) => c.id === s.cat)?.name : "";
      g.append(this.tile(`s:${s.id}`, img, s.name, `${s.name}${s.std ? ` (${s.std})` : ""}${cat ? ` · ${cat}` : ""}${s.group ? ` · ${s.group}` : ""}`));
    }
    return g;
  }

  private templateGrid(list: Template[]): HTMLElement {
    const g = document.createElement("div");
    g.className = "lib-grid wide";
    let n = 0;
    for (const t of list) {
      const key = `t:${t.id}`;
      const img = this.images.get(key) ?? tileImage(instantiate(t, 0, 0, { id: () => `x${n++}`, now: 0, color: inkHex(), width: 3 }));
      this.images.set(key, img);
      g.append(this.tile(key, img, t.name, t.name));
    }
    return g;
  }

  private noteGrid(): HTMLElement {
    const g = document.createElement("div");
    g.className = "lib-grid notes";
    for (const id of NOTE_COLOR_IDS) {
      const key = `n:${id}`;
      const sample: Stroke = { ...ghostNote(0, 0, id, 22, 150), id: "notetile", text: "Note" };
      const img = this.images.get(key) ?? tileImage([sample]);
      this.images.set(key, img);
      g.append(this.tile(key, img, NOTE_COLORS[id].name, `${NOTE_COLORS[id].name} sticky note`));
    }
    return g;
  }

  private tile(key: string, src: string, name: string, title: string): HTMLElement {
    const b = document.createElement("button");
    b.className = "lib-tile";
    b.dataset.key = key;
    b.title = title;
    b.setAttribute("aria-label", title);
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.draggable = false;
    const cap = document.createElement("span");
    cap.textContent = name;
    b.append(img, cap);
    return b;
  }

  private mark(): void {
    for (const t of this.body.querySelectorAll<HTMLElement>("[data-key]")) t.classList.toggle("on", t.dataset.key === this.armed?.key);
  }

  private resolve(key: string): { what: Placing; name: string } | null {
    if (key.startsWith("n:")) {
      const id = key.slice(2) as NoteColor;
      return (NOTE_COLOR_IDS as readonly string[]).includes(id) ? { what: { note: id }, name: `${NOTE_COLORS[id].name} sticky note` } : null;
    }
    if (key.startsWith("s:")) {
      const s = getSymbol(key.slice(2));
      return s ? { what: { sym: s.id }, name: s.name } : null;
    }
    const t = TEMPLATES.find((x) => x.id === key.slice(2));
    return t ? { what: { template: t.id }, name: t.name } : null;
  }

  /** Tap on a tile: wait for a tap on the page (tapping the same tile again cancels). */
  private arm(key: string): void {
    const r = this.resolve(key);
    if (!r) return;
    if (this.armed?.key === key) {
      this.disarm();
      this.opts.onArm(null, "");
      return;
    }
    this.armed = { key, what: r.what };
    this.opts.board.placing = r.what;
    this.mark();
    this.opts.onArm(r.what, r.name);
  }

  private down(e: PointerEvent): void {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-key]");
    if (!t || this.drag || (e.pointerType === "mouse" && e.button !== 0)) return;
    const r = this.resolve(t.dataset.key!);
    if (!r) return;
    this.drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, what: r.what, name: r.name, key: t.dataset.key!, active: false };
  }

  private move(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    if (!d.active) {
      // Sideways out of the panel is a drag; up and down scrolls the list (touch-action: pan-y).
      if (Math.abs(e.clientX - d.x) < 12) return;
      d.active = true;
      try { (e.target as HTMLElement).setPointerCapture(e.pointerId); } catch { /* the tile was re-rendered */ }
      this.opts.board.placing = d.what;
      document.body.classList.add("lib-dragging");
    }
    this.opts.board.ghostAtClient(e.clientX, e.clientY);
  }

  private up(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    this.drag = null;
    document.body.classList.remove("lib-dragging");
    if (!d.active) {
      this.arm(d.key);
      return;
    }
    const board = this.opts.board;
    this.armed = null;
    if (!board.placeAtClient(e.clientX, e.clientY)) {
      board.placing = null;
      board.ghostAtClient(-1, -1);
    }
    this.mark();
  }

  private cancelDrag(e: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    this.drag = null;
    document.body.classList.remove("lib-dragging");
    if (d.active) {
      this.opts.board.placing = this.armed?.what ?? null;
      this.opts.board.ghostAtClient(-1, -1);
    }
  }
}
