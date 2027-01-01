// One active drawing session at a time (MVP). The session is pinned to the drawing id
// that was inserted into the note when it started, so switching or renaming notes never
// redirects ink. All mutations run through a single queue to keep file writes ordered.
import {
  LIMITS, ValidationError, applyOps, totalPoints, validateDrawing,
  type InkDrawing, type StrokeOp,
} from "../../shared/drawing";
import { PROTOCOL_VERSION, type ClientMessage, type NoteInfo, type ServerMessage, type SessionInfo, type SessionState } from "../../shared/protocol";
import type { ClientConn } from "../connection/server";
import type { DrawingHost, SessionDraft } from "./host";

export interface Broadcaster {
  broadcast(msg: ServerMessage): void;
  clients(): ClientConn[];
}

interface Session {
  sessionId: string;
  drawingId: string;
  mode: "new" | "edit";
  note: NoteInfo | null;
  state: SessionState;
  doc: InkDrawing;
  baseRev: number;
  seq: number;
  owner: string | null; // deviceId currently drawing
  dirty: boolean;
  /** No note embeds the drawing any more (the user deleted it there): ink is refused until it is back. */
  detached: boolean;
}

export interface ManagerOptions {
  autosaveMs: number;
  previewMs?: number;
}

export type ManagerEvent = { type: "state"; state: SessionState; session: SessionInfo | null };

const V = PROTOCOL_VERSION;

export class SessionManager {
  private session: Session | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private autosaveTimer: number | null = null;
  private previewTimer: number | null = null;
  private listeners = new Set<(e: ManagerEvent) => void>();
  private net: Broadcaster | null = null;

  constructor(private host: DrawingHost, private opts: ManagerOptions) {}

  attach(net: Broadcaster | null): void {
    this.net = net;
  }

  on(fn: (e: ManagerEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setAutosaveInterval(ms: number): void {
    this.opts.autosaveMs = ms;
    if (this.autosaveTimer) this.armAutosave();
  }

  get info(): SessionInfo | null {
    const s = this.session;
    return s ? { sessionId: s.sessionId, drawingId: s.drawingId, mode: s.mode, state: s.state, note: s.note, seq: s.seq, doc: s.doc, ...(s.detached ? { detached: true } : {}) } : null;
  }
  get active(): boolean {
    return this.session !== null;
  }
  /** True when the session has no unsaved ink worth protecting. */
  get disposable(): boolean {
    const s = this.session;
    return !s || (s.mode === "new" && s.doc.strokes.length === 0);
  }

  private run<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.queue.then(fn, fn);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private emit(): void {
    const e: ManagerEvent = { type: "state", state: this.session?.state ?? "idle", session: this.info };
    for (const fn of this.listeners) fn(e);
  }

  private setState(state: SessionState): void {
    const s = this.session;
    if (!s) return;
    s.state = state;
    this.net?.broadcast({ v: V, type: "SESSION_STATE", sessionId: s.sessionId, state, note: s.note });
    this.emit();
  }

  private ownerConnected(): boolean {
    const s = this.session;
    return !!s?.owner && !!this.net?.clients().some((c) => c.deviceId === s.owner);
  }

  // ---------- starting ----------
  /** The embed + placeholder SVG for `doc.id` already exist in `note`. */
  startNew(doc: InkDrawing, note: NoteInfo): Promise<SessionInfo> {
    return this.run(async () => {
      if (this.session) throw new Error("A drawing session is already active");
      this.begin({ mode: "new", doc, note, baseRev: 0 });
      return this.info!;
    });
  }

  startEdit(doc: InkDrawing, note: NoteInfo | null): Promise<SessionInfo> {
    return this.run(async () => {
      if (this.session) throw new Error("A drawing session is already active");
      this.begin({ mode: "edit", doc, note, baseRev: doc.rev });
      return this.info!;
    });
  }

  private begin(a: { mode: "new" | "edit"; doc: InkDrawing; note: NoteInfo | null; baseRev: number; sessionId?: string; seq?: number; state?: SessionState }): void {
    this.session = {
      sessionId: a.sessionId ?? this.host.newSessionId(),
      drawingId: a.doc.id,
      mode: a.mode,
      note: a.note,
      state: a.state ?? "ready",
      doc: a.doc,
      baseRev: a.baseRev,
      seq: a.seq ?? 0,
      owner: null,
      dirty: a.state === "recovering",
      detached: false,
    };
    this.armAutosave();
    this.offerSession();
    this.emit();
  }

  /** Send the current session to every connected device. */
  private offerSession(to?: ClientConn): void {
    const info = this.info;
    if (!info) return;
    const msg: ServerMessage = info.mode === "edit" ? { v: V, type: "DRAWING_OPEN", session: info } : { v: V, type: "DRAWING_START", session: info };
    if (to) to.send(msg);
    else this.net?.broadcast(msg);
  }

  // ---------- network events ----------
  clientConnected(_c: ClientConn): void {
    // WELCOME already carried the session; nothing else to do.
  }

  clientClosed(c: ClientConn): void {
    const s = this.session;
    if (!s || s.owner !== c.deviceId) return;
    if (this.ownerConnected()) return; // another tab of the same device is still there
    if (s.state === "drawing" || s.state === "ready") this.setState("disconnected");
  }

  handleMessage(c: ClientConn, msg: ClientMessage): Promise<void> {
    return this.run(() => this.dispatch(c, msg));
  }

  /**
   * Is the drawing still embedded in a note? Called (debounced) when notes change. If the user deleted
   * the embed, the iPad is told to stop drawing and new ink is refused, so nothing is drawn into a
   * drawing that no note shows. Undo in the note brings the embed back, and drawing continues.
   */
  checkAnchor(): Promise<void> {
    return this.run(async () => {
      const s = this.session;
      if (!s || s.state === "saving" || s.state === "completed") return;
      const inNote = (await this.host.notesReferencing(s.drawingId)).length > 0;
      if (this.session !== s || inNote === !s.detached) return;
      s.detached = !inNote;
      this.net?.broadcast({ v: V, type: "DRAWING_DETACHED", sessionId: s.sessionId, detached: s.detached });
      if (s.detached) this.host.notify("InkBridge: the drawing was taken out of the note, so the iPad is paused. Undo in the note to keep drawing, or finish or cancel it on the iPad.");
      else {
        s.dirty = true; // rewrite the picture, which autosave leaves alone while detached
        await this.autosave();
      }
      this.emit();
    });
  }

  private refuseDetached(c: ClientConn, s: Session): void {
    c.send({ v: V, type: "DRAWING_DETACHED", sessionId: s.sessionId, detached: true }); // an iPad that missed it
    this.err(c, "detached", "This drawing was taken out of the note in Obsidian. Undo there to keep drawing.", s.sessionId);
  }

  private err(c: ClientConn, code: string, message: string, sessionId?: string): void {
    c.send({ v: V, type: "SESSION_ERROR", code, message, sessionId });
  }

  private async dispatch(c: ClientConn, msg: ClientMessage): Promise<void> {
    // Answered by the plugin (recognition, maths, new drawing).
    if (msg.type === "AUTH" || msg.type === "HEARTBEAT" || msg.type === "RECOGNIZE" || msg.type === "RECOGNIZE_MATH" || msg.type === "RENDER_MATH" || msg.type === "INSERT_MATH" || msg.type === "DRAWING_REQUEST") return;
    const s = this.session;

    if (msg.type === "DRAWING_RESUME" && (!s || s.sessionId !== msg.sessionId)) {
      // The iPad holds ink for a session Obsidian no longer knows (e.g. Obsidian restarted
      // and the server draft was lost, or a newer session replaced it). Never discard it.
      await this.recoverOrphan(msg.doc);
      c.send({ v: V, type: "DRAWING_ENDED", sessionId: msg.sessionId, reason: "recovered", detail: "Saved in Obsidian as a recovered drawing." });
      if (this.session) this.offerSession(c);
      return;
    }

    if (!s || s.sessionId !== msg.sessionId) {
      this.err(c, "stale_session", "That drawing session is no longer active.", msg.sessionId);
      if (s) this.offerSession(c);
      return;
    }

    // Ownership: one device draws; another device may take over only if the owner is gone.
    const claims = msg.type === "DRAWING_STARTED" || msg.type === "DRAWING_LOADED" || msg.type === "DRAWING_RESUME";
    if (s.owner && s.owner !== c.deviceId) {
      if (!claims || this.ownerConnected()) {
        this.err(c, "not_owner", "Another device is drawing this session.", s.sessionId);
        return;
      }
    }

    switch (msg.type) {
      case "DRAWING_STARTED":
      case "DRAWING_LOADED":
        s.owner = c.deviceId;
        if (s.state !== "drawing") this.setState("drawing");
        return;

      case "STROKE_BATCH":
        if (s.detached) return this.refuseDetached(c, s);
        s.owner = c.deviceId;
        if (msg.seq <= s.seq) {
          c.send({ v: V, type: "DRAWING_ACK", sessionId: s.sessionId, seq: s.seq }); // duplicate
          return;
        }
        if (msg.seq !== s.seq + 1) {
          c.send({ v: V, type: "DRAWING_RESYNC", sessionId: s.sessionId, seq: s.seq }); // gap: ask for a snapshot
          return;
        }
        try {
          this.applyBatch(s, msg.ops);
        } catch (e) {
          this.err(c, "rejected_ops", (e as Error).message, s.sessionId);
          c.send({ v: V, type: "DRAWING_RESYNC", sessionId: s.sessionId, seq: s.seq });
          return;
        }
        s.seq = msg.seq;
        this.touched(s);
        if (s.state !== "drawing") this.setState("drawing");
        c.send({ v: V, type: "DRAWING_ACK", sessionId: s.sessionId, seq: s.seq });
        return;

      case "DRAWING_SAVE":
      case "DRAWING_RESUME":
      case "DRAWING_FINISH": {
        // Finishing (kept as an unplaced drawing) and resuming after a reconnect are allowed: no ink is lost.
        if (msg.type === "DRAWING_SAVE" && s.detached) return this.refuseDetached(c, s);
        if (msg.doc.id !== s.drawingId) {
          this.err(c, "wrong_drawing", "Snapshot does not belong to this session.", s.sessionId);
          return;
        }
        if (msg.seq < s.seq) {
          // The iPad is behind Obsidian (it lost local state). Obsidian's copy wins; resend it.
          this.offerSession(c);
          if (msg.type !== "DRAWING_FINISH") return;
        } else {
          this.adoptSnapshot(s, msg.doc, msg.seq);
        }
        s.owner = c.deviceId;
        c.send({ v: V, type: "DRAWING_ACK", sessionId: s.sessionId, seq: s.seq });
        if (msg.type === "DRAWING_FINISH") {
          await this.commit(c, msg.removeEmpty === true);
          return;
        }
        if (msg.type === "DRAWING_SAVE") await this.autosave();
        if (s.state !== "drawing") this.setState("drawing");
        return;
      }

      case "DRAWING_CANCEL":
        await this.cancelNow();
        return;
    }
  }

  private applyBatch(s: Session, ops: StrokeOp[]): void {
    const copy: InkDrawing = { ...s.doc, strokes: s.doc.strokes.slice() };
    applyOps(copy, ops);
    if (totalPoints(copy) > LIMITS.maxTotalPoints) throw new ValidationError("drawing too large");
    s.doc = copy;
  }

  private adoptSnapshot(s: Session, doc: InkDrawing, seq: number): void {
    // Keep identity and revision bookkeeping from Obsidian; take content from the iPad.
    s.doc = { ...s.doc, strokes: doc.strokes, bg: doc.bg, exportGrid: doc.exportGrid, width: doc.width, height: doc.height };
    s.seq = seq;
    this.touched(s);
  }

  private touched(s: Session): void {
    s.dirty = true;
    s.doc.modified = this.host.now();
    if (!this.previewTimer) {
      this.previewTimer = window.setTimeout(() => {
        this.previewTimer = null;
        const cur = this.session;
        if (cur) this.host.livePreview(cur.drawingId, this.render(cur));
      }, this.opts.previewMs ?? 150);
    }
  }

  private render(s: Session): string {
    return this.host.renderSvg(s.doc, s.mode === "new" ? "InkBridge — draw on your iPad" : undefined);
  }

  // ---------- autosave & drafts ----------
  private armAutosave(): void {
    if (this.autosaveTimer) window.clearInterval(this.autosaveTimer);
    this.autosaveTimer = window.setInterval(() => void this.run(() => this.autosave()), Math.max(1000, this.opts.autosaveMs));
  }

  private draftOf(s: Session): SessionDraft {
    return {
      kind: "inkbridge-draft", version: 1, savedAt: this.host.now(), sessionId: s.sessionId, drawingId: s.drawingId,
      mode: s.mode, note: s.note, baseRev: s.baseRev, seq: s.seq, doc: s.doc, vault: this.host.vaultKey?.(),
    };
  }

  /** Pending (uncommitted) save: draft JSON outside the vault + refreshed SVG in the vault. */
  private async autosave(): Promise<void> {
    const s = this.session;
    if (!s || !s.dirty) return;
    s.dirty = false;
    try {
      await this.host.saveDraft(this.draftOf(s));
      // detached: the user deleted it from the note (maybe the file too), so don't write the picture back
      if (!s.detached) await this.host.saveSvg(s.drawingId, this.render(s));
      this.net?.broadcast({ v: V, type: "DRAWING_SAVED", sessionId: s.sessionId, drawingId: s.drawingId, seq: s.seq, committed: false, rev: s.baseRev });
    } catch (e) {
      s.dirty = true;
      this.host.log("autosave failed: " + (e as Error).message);
    }
  }

  /** Called on plugin unload: persist the draft so nothing is lost. */
  /** Resolves once every message received so far has been applied. */
  settled(): Promise<void> {
    return this.run(async () => undefined);
  }

  flush(): Promise<void> {
    return this.run(async () => {
      if (this.session) {
        this.session.dirty = true;
        await this.autosave();
      }
    });
  }

  dispose(): void {
    if (this.autosaveTimer) window.clearInterval(this.autosaveTimer);
    if (this.previewTimer) window.clearTimeout(this.previewTimer);
    this.autosaveTimer = this.previewTimer = null;
  }

  /** On startup: bring back a session interrupted by closing/crashing Obsidian. */
  restoreDraft(resume: boolean): Promise<SessionInfo | null> {
    return this.run(async () => {
      const raw = (await this.host.loadDraft()) as Partial<SessionDraft> | null;
      if (!raw || raw.kind !== "inkbridge-draft") return null;
      const here = this.host.vaultKey?.();
      if (raw.vault && here && raw.vault !== here) {
        this.host.log("ignoring a draft written by another vault (plugin folder copied mid-drawing)");
        await this.host.clearDraft();
        return null;
      }
      let doc: InkDrawing;
      try {
        doc = validateDrawing(raw.doc);
      } catch (e) {
        this.host.log("draft unreadable: " + (e as Error).message);
        return null; // leave the file in place for manual inspection
      }
      if (!resume) {
        await this.recoverOrphan(doc);
        await this.host.clearDraft();
        return null;
      }
      this.begin({
        mode: raw.mode === "edit" ? "edit" : "new",
        doc,
        note: raw.note ?? null,
        baseRev: typeof raw.baseRev === "number" ? raw.baseRev : doc.rev,
        sessionId: typeof raw.sessionId === "string" ? raw.sessionId : undefined,
        seq: typeof raw.seq === "number" ? raw.seq : 0,
        state: "recovering",
      });
      return this.info;
    });
  }

  // ---------- note bookkeeping ----------
  noteRenamed(oldPath: string, newPath: string, newName: string): void {
    const s = this.session;
    if (s?.note?.path === oldPath) {
      s.note = { path: newPath, name: newName };
      this.net?.broadcast({ v: V, type: "SESSION_STATE", sessionId: s.sessionId, state: s.state, note: s.note });
      this.emit();
    }
  }

  // ---------- finishing ----------
  finishFromObsidian(): Promise<void> {
    return this.run(() => this.commit(null));
  }

  cancel(): Promise<void> {
    return this.run(() => this.cancelNow());
  }

  /** removeEmpty: an edited drawing left empty is taken out of its note (the iPad asked first). */
  private async commit(c: ClientConn | null, removeEmpty = false): Promise<void> {
    const s = this.session;
    if (!s) return;
    if (s.doc.strokes.length === 0 && (s.mode === "new" || removeEmpty)) {
      // e.g. the only thing drawn was an equation, and Add to note moved it into the note
      await this.cancelNow(
        s.mode === "new" ? "Nothing was left in the drawing, so no picture was added." : "The empty drawing was removed from the note.",
        true,
      );
      return;
    }
    this.setState("saving");
    let finalId = s.drawingId;
    let rev: number;
    /** Said to the iPad when the drawing was saved but sits in no note: "Saved to Obsidian" alone would mislead. */
    let where: string | undefined;
    try {
      const onDisk = await this.host.loadDrawing(s.drawingId);
      const conflict = onDisk !== null && onDisk.rev !== s.baseRev;
      if (conflict) {
        // Someone committed this drawing meanwhile. Keep theirs, save ours as a copy.
        finalId = this.host.newDrawingId();
        const copy: InkDrawing = { ...s.doc, id: finalId, rev: 1, created: this.host.now() };
        await this.host.saveDrawing(copy, this.host.renderSvg(copy));
        await this.host.saveSvg(s.drawingId, this.host.renderSvg(onDisk));
        await this.host.addUnplaced(finalId, `conflict with ${s.drawingId}`);
        where = `saved as a copy (${finalId}), not in a note: in Obsidian, run “Insert unplaced drawing here”`;
        this.host.notify(`InkBridge: ${s.drawingId} changed elsewhere. Your version was saved as ${finalId} — use “Insert unplaced drawing here”.`);
        rev = 1;
      } else {
        rev = s.baseRev + 1;
        s.doc = { ...s.doc, rev, modified: this.host.now() };
        await this.host.saveDrawing(s.doc, this.host.renderSvg(s.doc));
        const notes = await this.host.notesReferencing(s.drawingId);
        if (notes.length === 0) {
          await this.host.addUnplaced(s.drawingId, "anchor missing");
          where = "not in a note: in Obsidian, put the cursor where it belongs and run “Insert unplaced drawing here”";
          this.host.notify(`InkBridge: the drawing's place in the note is gone. It is saved — put the cursor where it belongs and run “Insert unplaced drawing here”.`);
        }
      }
    } catch (e) {
      this.host.log("commit failed: " + (e as Error).message);
      s.dirty = true;
      await this.autosave().catch(() => undefined);
      this.setState("error");
      const message = "Saving failed in Obsidian: " + (e as Error).message + ". Your drawing is kept; try Finish again.";
      if (c) this.err(c, "save_failed", message, s.sessionId);
      this.host.notify("InkBridge: " + message);
      return;
    }
    this.host.livePreview(s.drawingId, null);
    await this.host.clearDraft().catch(() => undefined);
    this.net?.broadcast({ v: V, type: "DRAWING_SAVED", sessionId: s.sessionId, drawingId: finalId, seq: s.seq, committed: true, rev });
    this.setState("completed");
    this.net?.broadcast({ v: V, type: "DRAWING_ENDED", sessionId: s.sessionId, reason: "finished", ...(where ? { detail: where } : {}) });
    this.end();
  }

  /** discard: also remove an edited drawing (its embeds and files), not only a new one. */
  private async cancelNow(message?: string, discard = false): Promise<void> {
    const s = this.session;
    if (!s) return;
    try {
      if (s.mode === "new" || discard) {
        for (const p of await this.host.notesReferencing(s.drawingId)) await this.host.removeEmbed(p, s.drawingId);
        await this.host.deleteDrawing(s.drawingId, s.mode === "new" && s.doc.strokes.length === 0);
      } else {
        const committed = await this.host.loadDrawing(s.drawingId);
        if (committed) await this.host.saveSvg(s.drawingId, this.host.renderSvg(committed));
      }
    } catch (e) {
      this.host.log("cancel cleanup failed: " + (e as Error).message);
    }
    this.host.livePreview(s.drawingId, null);
    await this.host.clearDraft().catch(() => undefined);
    this.net?.broadcast({ v: V, type: "DRAWING_ENDED", sessionId: s.sessionId, reason: "cancelled", detail: message });
    if (message) this.host.notify("InkBridge: " + message);
    this.end();
  }

  private end(): void {
    this.dispose();
    this.session = null;
    this.emit();
  }

  /** Save ink that arrived without a live session. Never overwrites committed work. */
  private async recoverOrphan(doc: InkDrawing): Promise<void> {
    if (doc.strokes.length === 0) return;
    const existing = await this.host.loadDrawing(doc.id);
    if (!existing) {
      // A new drawing whose placeholder may still sit in its note: finish it in place.
      const d: InkDrawing = { ...doc, rev: 1, modified: this.host.now() };
      await this.host.saveDrawing(d, this.host.renderSvg(d));
      const notes = await this.host.notesReferencing(doc.id);
      if (notes.length === 0) await this.host.addUnplaced(doc.id, "recovered");
      this.host.notify(`InkBridge: recovered drawing ${doc.id}` + (notes.length ? ` in ${notes[0]}.` : ` — use “Insert unplaced drawing here”.`));
      return;
    }
    if (sameStrokes(existing, doc)) return;
    const id = this.host.newDrawingId();
    const copy: InkDrawing = { ...doc, id, rev: 1, created: this.host.now(), modified: this.host.now() };
    await this.host.saveDrawing(copy, this.host.renderSvg(copy));
    await this.host.addUnplaced(id, `recovered edit of ${doc.id}`);
    this.host.notify(`InkBridge: recovered unsaved edits of ${doc.id} as ${id} — use “Insert unplaced drawing here”.`);
  }
}

function sameStrokes(a: InkDrawing, b: InkDrawing): boolean {
  if (a.strokes.length !== b.strokes.length) return false;
  const ids = new Set(a.strokes.map((s) => s.id));
  return b.strokes.every((s) => ids.has(s.id));
}
