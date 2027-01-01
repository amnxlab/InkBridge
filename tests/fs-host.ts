// A DrawingHost on a plain folder, standing in for the Obsidian vault in tests.
import { promises as fs } from "fs";
import * as path from "path";
import { randomBytes } from "crypto";
import { newDrawingId, randomId, validateDrawing, type InkDrawing } from "../shared/drawing";
import { renderSvg } from "../shared/render";
import { FONTS, FontBook, toArrayBuffer } from "../shared/fonts";
import { readFileSync } from "fs";
import type { DrawingHost } from "../src/sessions/host";
import { referencesDrawing, removeEmbed } from "../src/storage/markdown";

const fill = (a: Uint8Array) => {
  a.set(randomBytes(a.length));
  return a;
};

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith(".")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

export class FsHost implements DrawingHost {
  notices: string[] = [];
  logs: string[] = [];
  unplaced: { id: string; reason: string }[] = [];
  previews = new Map<string, string | null>();
  failWrites = false;
  readonly folder: string;
  readonly draftFile: string;

  constructor(readonly root: string, folder = "InkBridge") {
    this.folder = path.join(root, folder);
    this.draftFile = path.join(root, ".obsidian", "plugins", "inkbridge", "drafts", "session.json");
  }

  rel(p: string) {
    return path.relative(this.root, p).split(path.sep).join("/");
  }

  async findFile(name: string): Promise<string | null> {
    return (await walk(this.root)).find((p) => path.basename(p) === name) ?? null;
  }

  async loadDrawing(id: string) {
    const f = await this.findFile(id + ".json");
    return f ? validateDrawing(JSON.parse(await fs.readFile(f, "utf8"))) : null;
  }

  async saveDrawing(doc: InkDrawing, svg: string) {
    if (this.failWrites) throw new Error("disk full (simulated)");
    const existing = await this.findFile(doc.id + ".json");
    const svgExisting = await this.findFile(doc.id + ".svg");
    const dir = existing ? path.dirname(existing) : svgExisting ? path.dirname(svgExisting) : this.folder;
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, doc.id + ".json"), JSON.stringify(doc));
    await fs.writeFile(path.join(dir, doc.id + ".svg"), svg);
  }

  async saveSvg(id: string, svg: string) {
    if (this.failWrites) throw new Error("disk full (simulated)");
    const f = (await this.findFile(id + ".svg")) ?? path.join(this.folder, id + ".svg");
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, svg);
  }

  /** [id, blank] of every delete, so tests can see which way a drawing went. */
  deletes: [string, boolean][] = [];

  async deleteDrawing(id: string, blank = false) {
    this.deletes.push([id, blank]);
    for (const ext of [".json", ".svg"]) {
      const f = await this.findFile(id + ext);
      if (f) await fs.unlink(f);
    }
  }

  async notesReferencing(id: string) {
    const out: string[] = [];
    for (const f of await walk(this.root)) if (f.endsWith(".md") && referencesDrawing(await fs.readFile(f, "utf8"), id)) out.push(this.rel(f));
    return out;
  }

  async removeEmbed(notePath: string, id: string) {
    const f = path.join(this.root, notePath);
    const r = removeEmbed(await fs.readFile(f, "utf8"), id);
    if (r.removed) await fs.writeFile(f, r.text);
    return r.removed;
  }

  async loadDraft() {
    try {
      return JSON.parse(await fs.readFile(this.draftFile, "utf8"));
    } catch {
      return null;
    }
  }
  async saveDraft(d: unknown) {
    await fs.mkdir(path.dirname(this.draftFile), { recursive: true });
    await fs.writeFile(this.draftFile, JSON.stringify(d));
  }
  async clearDraft() {
    await fs.rm(this.draftFile, { force: true });
  }
  async addUnplaced(id: string, reason: string) {
    this.unplaced.push({ id, reason });
  }
  newDrawingId() {
    return newDrawingId(fill);
  }
  newSessionId() {
    return "ses_" + randomId(16, fill);
  }
  notify(m: string) {
    this.notices.push(m);
  }
  livePreview(id: string, svg: string | null) {
    this.previews.set(id, svg);
  }
  vaultKey(): string {
    return path.resolve(this.root);
  }
  renderSvg(doc: InkDrawing, placeholder?: string) {
    return renderSvg(doc, { exportWidth: 680, placeholder, text: fontBook.renderer });
  }
  log(m: string) {
    this.logs.push(m);
  }
  now() {
    return Date.now();
  }
}

/** Fonts straight from assets/fonts (the plugin reads the same files from its bundled assets). */
const fontBook = new FontBook((id) => {
  try {
    return toArrayBuffer(readFileSync(path.join(__dirname, "..", "assets", "fonts", FONTS[id].file)));
  } catch {
    return null;
  }
});
