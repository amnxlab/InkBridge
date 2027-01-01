// "Edit on iPad" on every InkBridge picture in a note. Hover a drawing in Live Preview or
// Reading view and a button appears over its top-left corner (Obsidian keeps its own image
// buttons, Zoom in and the source toggle, at the top right); it opens the drawing on the
// iPad with its original strokes (from ink_<id>.json). One floating button per window, so
// Obsidian's rendered embeds are never changed. A picture is recognised as a drawing by its
// file name (ink_<id>.svg) or, when the file was renamed, by the flag inside the SVG.
import { MarkdownView, TFile, setIcon, type App } from "obsidian";
import { drawingIdInName, drawingIdInSvg } from "../storage/markdown";

export interface EditTarget {
  id: string;
  view: MarkdownView;
  /** Set when the picture was renamed away from ink_<id>.svg (found by its flag). */
  renamed: TFile | null;
}

export interface EditButtonDeps {
  enabled(): boolean;
  /** Whether ink_<id>.json, the editable source, is in the vault. */
  hasSource(id: string): boolean;
  /** Whether this drawing is open on the iPad right now (then it needs no button). */
  isOpen(id: string): boolean;
  edit(target: EditTarget): void;
}

const ID_ATTR = /^ink_[a-z0-9]{6,24}$/;

export class EditButton {
  private buttons = new Map<Document, HTMLButtonElement>();
  private current: { img: HTMLImageElement; target: EditTarget } | null = null;
  private hideTimer = 0;
  private flags = new Map<string, { mtime: number; id: string | null }>();

  constructor(private app: App, private deps: EditButtonDeps) {}

  /** mouseover anywhere in a window: show the button over an InkBridge picture, hide it otherwise. */
  over(e: MouseEvent): void {
    // Checked by shape, not instanceof: pop-out windows have their own Element class.
    const el = e.target as Element | null;
    if (typeof el?.closest !== "function") return;
    if (el.closest(".inkbridge-edit-button")) return this.keep();
    const img = el.closest("img");
    if (!img || !this.deps.enabled()) return this.hideSoon();
    // Same picture: refresh the button anyway, its state may have changed (saved, opened, finished).
    if (this.current?.img === img) return this.show(img, this.current.target);
    void this.resolve(img).then((t) => {
      if (t && img.isConnected && img.matches(":hover")) this.show(img, t);
    });
  }

  hide(): void {
    window.clearTimeout(this.hideTimer);
    this.current = null;
    for (const b of this.buttons.values()) b.removeClass("is-shown");
  }

  dispose(): void {
    this.hide();
    for (const b of this.buttons.values()) b.remove();
    this.buttons.clear();
  }

  private keep(): void {
    window.clearTimeout(this.hideTimer);
  }

  private hideSoon(): void {
    if (!this.current) return;
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), 300);
  }

  /** Which drawing a picture is, and in which note it is shown. Null for anything else. */
  private async resolve(img: HTMLImageElement): Promise<EditTarget | null> {
    let view: MarkdownView | null = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (!view && leaf.view instanceof MarkdownView && leaf.view.containerEl.contains(img)) view = leaf.view;
    });
    const v = view as MarkdownView | null;
    if (!v?.file) return null;
    const embed = img.closest(".internal-embed");
    const src = embed?.getAttribute("src") ?? "";
    let imgPath = "";
    try {
      imgPath = decodeURIComponent((img.getAttribute("src") ?? "").split("?")[0]);
    } catch {
      /* not a file URL */
    }
    // During a drawing session the picture is a blob URL tagged with its id (see live-preview.ts).
    const tagged = img.dataset.inkbridgeId && ID_ATTR.test(img.dataset.inkbridgeId) ? img.dataset.inkbridgeId : null;
    const id = tagged ?? drawingIdInName(src) ?? drawingIdInName(imgPath);
    if (id) return { id, view: v, renamed: null };
    // Renamed picture: follow the embed to its file and read the flag inside it.
    if (!src) return null;
    const file = this.app.metadataCache.getFirstLinkpathDest(src.split(/[#|]/)[0], v.file.path);
    if (!(file instanceof TFile) || file.extension.toLowerCase() !== "svg") return null;
    const flagged = await this.flagOf(file);
    return flagged ? { id: flagged, view: v, renamed: file } : null;
  }

  private async flagOf(file: TFile): Promise<string | null> {
    const hit = this.flags.get(file.path);
    if (hit && hit.mtime === file.stat.mtime) return hit.id;
    const id = drawingIdInSvg(await this.app.vault.cachedRead(file));
    this.flags.set(file.path, { mtime: file.stat.mtime, id });
    return id;
  }

  private show(img: HTMLImageElement, target: EditTarget): void {
    const r = img.getBoundingClientRect();
    if (r.width < 48 || r.height < 24 || this.deps.isOpen(target.id)) return this.hide();
    const b = this.button(img.ownerDocument);
    const ok = this.deps.hasSource(target.id);
    b.toggleClass("is-missing", !ok);
    b.querySelector(".inkbridge-edit-label")?.setText(ok ? "Edit on iPad" : "Source missing");
    b.setAttribute(
      "aria-label",
      ok ? `Open this drawing (${target.id}) on the iPad with its original strokes` : `${target.id}.json, the editable source, is not in the vault, so this picture can't be edited`,
    );
    this.current = { img, target };
    this.keep();
    b.addClass("is-shown");
    // Top left: Obsidian shows its own image buttons at the top right.
    b.setCssStyles({ top: `${Math.round(r.top + 6)}px`, left: `${Math.round(r.left + 6)}px` });
  }

  private button(doc: Document): HTMLButtonElement {
    let b = this.buttons.get(doc);
    if (b?.isConnected) return b;
    b = doc.body.createEl("button", { cls: "inkbridge-edit-button", attr: { type: "button" } });
    setIcon(b.createSpan({ cls: "inkbridge-edit-icon" }), "pencil");
    b.createSpan({ cls: "inkbridge-edit-label", text: "Edit on iPad" });
    // Keep the editor's cursor and selection where they are.
    b.addEventListener("mousedown", (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const c = this.current;
      this.hide();
      if (c && this.deps.hasSource(c.target.id)) this.deps.edit(c.target);
    });
    b.addEventListener("mouseleave", () => this.hideSoon());
    this.buttons.set(doc, b);
    return b;
  }
}
