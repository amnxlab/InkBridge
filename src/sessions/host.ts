import type { InkDrawing } from "../../shared/drawing";
import type { NoteInfo } from "../../shared/protocol";

/**
 * Everything the session manager needs from the outside world. The plugin implements
 * it with the Obsidian Vault API; tests implement it on a temporary folder.
 */
export interface DrawingHost {
  /** Committed editable source, wherever the JSON currently lives in the vault. */
  loadDrawing(id: string): Promise<InkDrawing | null>;
  /** Write committed JSON + SVG (create in the drawings folder if new, otherwise in place). */
  saveDrawing(doc: InkDrawing, svg: string): Promise<void>;
  /** Overwrite (or create) only the rendered SVG, used for autosave/preview. */
  saveSvg(id: string, svg: string): Promise<void>;
  /**
   * Delete both files of a drawing, if they exist. Through the user's "Deleted files" setting,
   * except `blank`: a new drawing with nothing drawn, whose only file is InkBridge's own placeholder.
   */
  deleteDrawing(id: string, blank?: boolean): Promise<void>;
  /** Vault paths of notes whose text embeds `<id>.svg`. */
  notesReferencing(id: string): Promise<string[]>;
  /** Remove the embed line of a drawing from a note. */
  removeEmbed(notePath: string, id: string): Promise<boolean>;

  loadDraft(): Promise<unknown>;
  saveDraft(draft: unknown): Promise<void>;
  clearDraft(): Promise<void>;

  /** Drawings that were saved but have no place in a note yet. */
  addUnplaced(id: string, reason: string): Promise<void>;

  newDrawingId(): string;
  newSessionId(): string;
  notify(message: string): void;
  /** Live preview in open notes; null restores the file-based image. */
  livePreview(id: string, svg: string | null): void;
  renderSvg(doc: InkDrawing, placeholder?: string): string;
  log(message: string): void;
  /**
   * Identifies this vault. A draft from another vault (the plugin folder was copied while a
   * drawing was unfinished) is left alone instead of being restored into the wrong vault.
   */
  vaultKey?(): string;
  now(): number;
}

export interface SessionDraft {
  kind: "inkbridge-draft";
  version: 1;
  savedAt: number;
  sessionId: string;
  drawingId: string;
  mode: "new" | "edit";
  note: NoteInfo | null;
  baseRev: number;
  seq: number;
  doc: InkDrawing;
  /** Which vault wrote the draft (see DrawingHost.vaultKey). */
  vault?: string;
}
