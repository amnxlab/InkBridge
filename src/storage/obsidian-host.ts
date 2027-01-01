// DrawingHost backed by the Obsidian Vault API.
import { App, FileSystemAdapter, MarkdownView, Notice, TFile, TFolder, normalizePath } from "obsidian";
import { createHash, randomBytes } from "crypto";
import { newDrawingId, randomId, validateDrawing, type InkDrawing } from "../../shared/drawing";
import { renderSvg, type TextRenderer } from "../../shared/render";
import type { DrawingHost } from "../sessions/host";
import type { InkBridgeSettings } from "../settings/settings";
import { safeFolder } from "../settings/settings";
import type { LivePreview } from "../rendering/live-preview";
import { referencesDrawing, removeEmbed } from "./markdown";

const fill = (a: Uint8Array) => {
  a.set(randomBytes(a.length));
  return a;
};

export class ObsidianHost implements DrawingHost {
  /** Note the active session was started in; checked first when looking for the anchor. */
  hintNote: string | null = null;
  /** Draws text strokes with the bundled handwriting fonts. */
  textRenderer: TextRenderer | undefined;

  constructor(
    private app: App,
    private settings: () => InkBridgeSettings,
    private saveSettings: () => Promise<void>,
    private pluginDir: string,
    private preview: LivePreview,
    readonly log: (m: string) => void,
  ) {}

  folder(): string {
    return safeFolder(this.settings().folder, this.app.vault.configDir) ?? "InkBridge";
  }

  private find(name: string): TFile | null {
    const inFolder = this.app.vault.getAbstractFileByPath(normalizePath(`${this.folder()}/${name}`));
    if (inFolder instanceof TFile) return inFolder;
    // Moved elsewhere in the vault: resolve it the way Obsidian resolves ![[name]].
    const moved = this.app.metadataCache.getFirstLinkpathDest(name, "");
    return moved && moved.name === name ? moved : null;
  }

  /** Whether ink_<id>.json, the editable source, is in the vault (in the folder or moved elsewhere). */
  hasSource(id: string): boolean {
    return this.find(id + ".json") !== null;
  }

  svgFile(id: string): TFile | null {
    return this.find(id + ".svg");
  }

  async ensureFolder(path: string): Promise<void> {
    let cur = "";
    for (const part of path.split("/")) {
      cur = cur ? `${cur}/${part}` : part;
      const f = this.app.vault.getAbstractFileByPath(cur);
      if (!f) await this.app.vault.createFolder(cur).catch(() => undefined);
      else if (!(f instanceof TFolder)) throw new Error(`${cur} exists and is not a folder`);
    }
  }

  private async writeText(existing: TFile | null, dir: string, name: string, data: string): Promise<TFile> {
    if (existing) {
      await this.app.vault.process(existing, () => data);
      return existing;
    }
    await this.ensureFolder(dir);
    return this.app.vault.create(normalizePath(`${dir}/${name}`), data);
  }

  async loadDrawing(id: string): Promise<InkDrawing | null> {
    const f = this.find(id + ".json");
    if (!f) return null;
    // A corrupt file throws: better to stop than to overwrite it as if it were absent.
    return validateDrawing(JSON.parse(await this.app.vault.read(f)));
  }

  async saveDrawing(doc: InkDrawing, svg: string): Promise<void> {
    const json = this.find(doc.id + ".json");
    const svgF = this.find(doc.id + ".svg");
    const dir = json?.parent?.path ?? svgF?.parent?.path ?? this.folder();
    // JSON first: it is the source of truth; the SVG can always be regenerated from it.
    await this.writeText(json, dir === "/" ? "" : dir, doc.id + ".json", JSON.stringify(doc));
    await this.writeText(svgF, dir === "/" ? "" : dir, doc.id + ".svg", svg);
  }

  async saveSvg(id: string, svg: string): Promise<void> {
    await this.writeText(this.find(id + ".svg"), this.folder(), id + ".svg", svg);
  }

  async createPlaceholder(doc: InkDrawing): Promise<TFile> {
    return this.writeText(null, this.folder(), doc.id + ".svg", this.renderSvg(doc, "InkBridge — draw on your iPad"));
  }

  async deleteDrawing(id: string, blank = false): Promise<void> {
    for (const ext of [".json", ".svg"]) {
      const f = this.find(id + ext);
      if (!f) continue;
      // A blank new drawing's file is the placeholder InkBridge wrote a moment ago: nothing of the
      // user's is in it, so it is deleted outright. Sending it to the system trash fails on vaults
      // on a network drive (Windows has no Recycle Bin there): Obsidian then shows an error and
      // the file stays behind. Anything with ink still follows the "Deleted files" setting.
      if (blank) await this.app.vault.delete(f);
      else await this.app.fileManager.trashFile(f);
    }
  }

  /** Live editor text if the note is open (it may not be saved yet), else the file. */
  private async noteText(file: TFile): Promise<string> {
    let text: string | null = null;
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (text === null && leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path) text = leaf.view.editor.getValue();
    });
    return text ?? this.app.vault.read(file);
  }

  async notesReferencing(id: string): Promise<string[]> {
    const candidates = new Set<string>();
    if (this.hintNote) candidates.add(this.hintNote);
    const svg = this.svgFile(id);
    if (svg) {
      for (const [src, targets] of Object.entries(this.app.metadataCache.resolvedLinks)) if (targets[svg.path]) candidates.add(src);
    }
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view instanceof MarkdownView && leaf.view.file) candidates.add(leaf.view.file.path);
    });
    const out: string[] = [];
    for (const p of candidates) {
      const f = this.app.vault.getAbstractFileByPath(p);
      if (f instanceof TFile && f.extension === "md" && referencesDrawing(await this.noteText(f), id)) out.push(p);
    }
    if (out.length === 0 && svg) {
      // The link index can lag behind a note that was just written: let it settle once, then look again.
      await this.linksSettled();
      for (const [src, targets] of Object.entries(this.app.metadataCache.resolvedLinks)) {
        if (!targets[svg.path] || out.includes(src)) continue;
        const f = this.app.vault.getAbstractFileByPath(src);
        if (f instanceof TFile && f.extension === "md" && referencesDrawing(await this.noteText(f), id)) out.push(src);
      }
    }
    return out;
  }

  private linksSettled(ms = 1500): Promise<void> {
    return new Promise((done) => {
      const cache = this.app.metadataCache;
      const finish = (): void => { cache.offref(ref); window.clearTimeout(timer); done(); };
      const ref = cache.on("resolved", finish);
      const timer = window.setTimeout(finish, ms);
    });
  }

  async removeEmbed(notePath: string, id: string): Promise<boolean> {
    const f = this.app.vault.getAbstractFileByPath(notePath);
    if (!(f instanceof TFile)) return false;
    let done = false;
    // Prefer the open editor so the user keeps undo history and nothing races the editor's save.
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (done || !(leaf.view instanceof MarkdownView) || leaf.view.file?.path !== notePath) return;
      const ed = leaf.view.editor;
      const r = removeEmbed(ed.getValue(), id);
      if (!r.removed) return;
      const lines = ed.getValue().split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (!referencesDrawing(lines[i], id)) continue;
        const single = removeEmbed(lines[i], id).text;
        if (single === "" && lines[i] !== "") {
          const to = i + 1 < lines.length ? { line: i + 1, ch: 0 } : { line: i, ch: lines[i].length };
          ed.replaceRange("", { line: i, ch: 0 }, to);
        } else ed.replaceRange(single, { line: i, ch: 0 }, { line: i, ch: lines[i].length });
        done = true;
        break;
      }
    });
    if (done) return true;
    let removed = false;
    await this.app.vault.process(f, (text) => {
      const r = removeEmbed(text, id);
      removed = r.removed;
      return r.text;
    });
    return removed;
  }

  private draftPath(): string {
    return normalizePath(`${this.pluginDir}/drafts/session.json`);
  }

  async loadDraft(): Promise<unknown> {
    const p = this.draftPath();
    if (!(await this.app.vault.adapter.exists(p))) return null;
    try {
      return JSON.parse(await this.app.vault.adapter.read(p));
    } catch (e) {
      this.log("draft unreadable: " + (e as Error).message);
      return null;
    }
  }

  async saveDraft(d: unknown): Promise<void> {
    const dir = normalizePath(`${this.pluginDir}/drafts`);
    if (!(await this.app.vault.adapter.exists(dir))) await this.app.vault.adapter.mkdir(dir);
    await this.app.vault.adapter.write(this.draftPath(), JSON.stringify(d));
  }

  async clearDraft(): Promise<void> {
    const p = this.draftPath();
    if (await this.app.vault.adapter.exists(p)) await this.app.vault.adapter.remove(p);
  }

  async addUnplaced(id: string, reason: string): Promise<void> {
    const s = this.settings();
    if (!s.unplaced.some((u) => u.id === id)) s.unplaced.push({ id, reason, at: Date.now() });
    await this.saveSettings();
  }

  newDrawingId(): string {
    let id = newDrawingId(fill);
    while (this.find(id + ".svg") || this.find(id + ".json")) id = newDrawingId(fill);
    return id;
  }
  newSessionId(): string {
    return "ses_" + randomId(16, fill);
  }
  notify(message: string): void {
    new Notice(message, 10_000);
  }
  livePreview(id: string, svg: string | null): void {
    this.preview.set(id, svg, () => this.svgFile(id));
  }
  renderSvg(doc: InkDrawing, placeholder?: string): string {
    return renderSvg(doc, { exportWidth: this.settings().exportWidth, placeholder, text: this.textRenderer });
  }
  now(): number {
    return Date.now();
  }
  /** Hash of the vault's folder on disk: stable for this vault, different for a copy elsewhere. */
  vaultKey(): string {
    const a = this.app.vault.adapter;
    const where = a instanceof FileSystemAdapter ? a.getBasePath() : this.app.vault.getName();
    return createHash("sha256").update(where).digest("hex").slice(0, 16);
  }
}
