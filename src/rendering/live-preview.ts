// Live preview without touching the disk: while a session runs, every rendered
// <img> of the drawing's SVG embed (Live Preview, Reading view, any pane) shows a
// blob URL of the latest render. When the session ends the image goes back to the
// vault file. A MutationObserver re-applies it when Obsidian re-renders the embed.
import type { App, TFile } from "obsidian";

interface Live { url: string; file: () => TFile | null }

export class LivePreview {
  private live = new Map<string, Live>();
  private observer: MutationObserver | null = null;
  private frame = 0;

  constructor(private app: App) {}

  set(id: string, svg: string | null, file: () => TFile | null): void {
    const prev = this.live.get(id);
    if (svg === null) {
      if (prev) URL.revokeObjectURL(prev.url);
      this.live.delete(id);
      this.restore(id, file());
      if (this.live.size === 0) this.stopObserving();
      return;
    }
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    this.live.set(id, { url, file });
    this.patch();
    if (prev) window.setTimeout(() => URL.revokeObjectURL(prev.url), 2000); // let in-flight loads finish
    this.startObserving();
  }

  private images(id: string): HTMLImageElement[] {
    const sel = [`img[data-inkbridge-id="${id}"]`, `img[src*="${id}.svg"]`, `.internal-embed[src*="${id}.svg"] img`].join(",");
    return Array.from(document.querySelectorAll<HTMLImageElement>(sel));
  }

  private patch(): void {
    for (const [id, l] of this.live) {
      for (const img of this.images(id)) {
        img.dataset.inkbridgeId = id;
        if (img.getAttribute("src") !== l.url) img.setAttribute("src", l.url);
        img.addClass("inkbridge-live");
      }
    }
  }

  private restore(id: string, file: TFile | null): void {
    for (const img of this.images(id)) {
      img.removeClass("inkbridge-live");
      delete img.dataset.inkbridgeId;
      if (file) img.setAttribute("src", this.app.vault.getResourcePath(file)); // includes ?mtime, bypasses cache
    }
  }

  private startObserving(): void {
    if (this.observer) return;
    this.observer = new MutationObserver(() => {
      if (!this.frame) this.frame = window.requestAnimationFrame(() => {
        this.frame = 0;
        this.patch();
      });
    });
    this.observer.observe(document.body, { childList: true, subtree: true });
  }

  private stopObserving(): void {
    this.observer?.disconnect();
    this.observer = null;
  }

  dispose(): void {
    for (const [id, l] of this.live) {
      URL.revokeObjectURL(l.url);
      this.restore(id, l.file());
    }
    this.live.clear();
    this.stopObserving();
  }
}
