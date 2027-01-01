import { Editor, MarkdownView, Notice, Plugin, TFile, normalizePath } from "obsidian";
import * as os from "os";
import * as path from "path";
import { promises as fs } from "fs";
import { emptyDrawing } from "../shared/drawing";
import { PROTOCOL_VERSION, type ClientMessage, type NoteInfo, type ServerMessage } from "../shared/protocol";
import { DeviceStore } from "./connection/device-store";
import { lanAddresses } from "./connection/net";
import { InkServer, requestRelease, type Asset, type ClientConn } from "./connection/server";
// Written by scripts/build.mjs before bundling (not committed): the iPad page and fonts, base64-encoded.
import * as generated from "./generated/assets";
import { LivePreview } from "./rendering/live-preview";
import { SessionManager } from "./sessions/manager";
import { DEFAULT_SETTINGS, type InkBridgeSettings } from "./settings/settings";
import { InkBridgeSettingTab } from "./settings/tab";
import { drawingIdsIn, drawingIdsNearLine, insertMathBlock, planInsertion, planMathBlock } from "./storage/markdown";
import { ObsidianHost } from "./storage/obsidian-host";
import { ConfirmModal, PairingModal, PickModal, StatusModal } from "./ui/modals";
import { EditButton, type EditTarget } from "./ui/edit-button";
import { FONTS, FontBook, toArrayBuffer } from "../shared/fonts";
import { WindowsInkRecognizer, type Recognizer } from "./recognition/windows-ink";
import { makeRecognizeHandler } from "./recognition/handler";
// Written by scripts/build.mjs (not committed): the maths worker (MathJax + ONNX Runtime Web), as code text.
import * as mathWorker from "./generated/math-worker";
import { MathEngine, workerFromCode } from "./math/engine";
import { makeMathHandler } from "./math/handler";
import { downloadFile } from "./math/download";
import { MODEL_BYTES, MathModel, type ModelStorage } from "./math/model";

export default class InkBridgePlugin extends Plugin {
  override settings: InkBridgeSettings = { ...DEFAULT_SETTINGS };
  store!: DeviceStore;
  manager!: SessionManager;
  host!: ObsidianHost;
  server: InkServer | null = null;
  serverError: string | null = null;
  private preview!: LivePreview;
  private editButton!: EditButton;
  private assets: Record<string, Asset> = {};
  private listeners = new Set<() => void>();
  private statusEl!: HTMLElement;
  private lastNote: string | null = null;
  private unloading = false;
  private anchorTimer = 0;
  private anchorChecked: string | null = null;
  private recognizer: Recognizer | null = null;
  private recognize = makeRecognizeHandler(() => this.getRecognizer(), (m) => console.warn("InkBridge:", m));
  mathModel!: MathModel;
  private mathEngine!: MathEngine;
  private mathHandler!: ReturnType<typeof makeMathHandler>;
  private mathNotice: Notice | null = null;

  override async onload(): Promise<void> {
    await this.loadSettings();
    const companion = (generated as { COMPANION_ASSETS: Record<string, { type: string; b64: string }> }).COMPANION_ASSETS;
    for (const [p, a] of Object.entries(companion)) this.assets[p] = { type: a.type, body: Buffer.from(a.b64, "base64") };
    // Trusted devices are per computer, so one pairing serves every vault.
    this.store = new DeviceStore(path.join(os.homedir(), ".inkbridge"));
    await this.store.load().catch((e) => console.error("InkBridge: device store", e));
    this.preview = new LivePreview(this.app);
    const pluginDir = this.manifest.dir ?? normalizePath(`${this.app.vault.configDir}/plugins/${this.manifest.id}`);
    this.host = new ObsidianHost(this.app, () => this.settings, () => this.saveSettings(), pluginDir, this.preview, (m) => console.warn("InkBridge:", m));
    // The same handwriting fonts the iPad uses, so text in the SVG looks exactly like on the iPad.
    const fonts = new FontBook((id) => {
      const a = this.assets["/fonts/" + FONTS[id].file];
      return a ? toArrayBuffer(a.body as Buffer) : null;
    });
    this.host.textRenderer = fonts.renderer;
    // "Edit on iPad" over every InkBridge picture in a note (main window and pop-outs).
    this.editButton = new EditButton(this.app, {
      enabled: () => this.settings.editButton,
      hasSource: (id) => this.host.hasSource(id),
      isOpen: (id) => this.manager.info?.drawingId === id,
      edit: (t) => void this.editFromPicture(t),
    });
    const watch = (doc: Document) => {
      this.registerDomEvent(doc, "mouseover", (e) => this.editButton.over(e));
      this.registerDomEvent(doc, "scroll", () => this.editButton.hide(), { capture: true });
    };
    watch(activeDocument);
    this.registerEvent(this.app.workspace.on("window-open", (w) => watch(w.doc)));
    this.setUpMath(pluginDir);
    this.manager = new SessionManager(this.host, { autosaveMs: this.settings.autosaveSeconds * 1000 });
    this.manager.on((e) => {
      this.host.hintNote = e.session?.note?.path ?? null;
      // a new or restored session: check once that its embed is in a note
      if (e.session && e.session.sessionId !== this.anchorChecked) {
        this.anchorChecked = e.session.sessionId;
        this.checkAnchorSoon();
      }
      this.changed();
    });

    this.addSettingTab(new InkBridgeSettingTab(this.app, this));
    this.registerCommands();
    this.statusEl = this.addStatusBarItem();
    this.statusEl.addClass("inkbridge-statusbar", "mod-clickable");
    this.statusEl.onclick = () => new StatusModal(this.app, this).open();
    // Ribbon: start a drawing in the open note (or show the status when no note is open).
    this.addRibbonIcon("pen-tool", "Start writing on the iPad", () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView) ?? this.noteView();
      if (view) void this.startWriting(view.editor, view);
      else new StatusModal(this.app, this).open();
    });
    // Right-click in a note: start a drawing at that spot, or edit the drawing on that line.
    this.registerEvent(
      this.app.workspace.on("editor-menu", (menu, editor, info) => {
        if (!(info instanceof MarkdownView)) return;
        const view = info;
        menu.addItem((item) => item.setTitle("Start writing on the iPad").setIcon("pen-tool").setSection("insert").onClick(() => void this.startWriting(editor, view)));
        if (drawingIdsNearLine(editor.getValue().split("\n"), editor.getCursor().line).length)
          menu.addItem((item) => item.setTitle("Edit drawing on the iPad").setIcon("pencil").setSection("insert").onClick(() => void this.editDrawing(editor, view)));
      }),
    );

    // Follow mode: tell the iPad which note the next drawing would go to.
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.pushActiveNote()));
    this.registerEvent(this.app.workspace.on("file-open", () => this.pushActiveNote()));
    // Pinned mode: a session follows its note through renames/moves.
    this.registerEvent(this.app.vault.on("rename", (f, oldPath) => {
      if (f instanceof TFile) this.manager.noteRenamed(oldPath, f.path, f.name);
      this.checkAnchorSoon();
    }));
    // Guard: if the drawing's embed is deleted from the note while it is open, the iPad pauses.
    this.registerEvent(this.app.workspace.on("editor-change", () => this.checkAnchorSoon()));
    this.registerEvent(this.app.vault.on("modify", () => this.checkAnchorSoon()));
    this.registerEvent(this.app.vault.on("delete", () => this.checkAnchorSoon()));

    this.app.workspace.onLayoutReady(async () => {
      const restored = await this.manager.restoreDraft(this.settings.restoreDrafts).catch((e) => {
        console.error("InkBridge: draft restore failed", e);
        return null;
      });
      if (restored) new Notice(`InkBridge: unfinished drawing restored (${restored.note?.name ?? restored.drawingId}). Open InkBridge on the iPad to continue, or use Connection status → Finish/Cancel.`, 12_000);
      if (this.settings.serverEnabled && this.settings.autoStart) await this.ensureServer(false);
      this.changed();
      // The maths model comes with the plugin: fetched once, in the background, after start-up.
      if (this.settings.mathRecognition && (await this.mathModel.refresh()) !== "ready") void this.downloadMath();
    });
  }

  override onunload(): void {
    this.unloading = true;
    window.clearTimeout(this.anchorTimer);
    void this.manager.flush().finally(() => this.manager.dispose());
    void this.server?.stop();
    this.server = null;
    this.preview.dispose();
    this.editButton?.dispose();
    this.recognizer?.dispose();
    this.recognizer = null;
    this.mathModel?.cancel();
    this.mathEngine?.stop();
    this.mathNotice?.hide();
  }

  // ---------- maths ----------
  private setUpMath(pluginDir: string): void {
    const a = this.app.vault.adapter;
    const storage: ModelStorage = {
      exists: (p) => a.exists(p),
      read: (p) => a.readBinary(p),
      write: (p, d) => a.writeBinary(p, d),
      rename: (f, t) => a.rename(f, t),
      remove: (p) => a.remove(p),
      mkdir: async (p) => { if (!(await a.exists(p))) await a.mkdir(p); },
      size: async (p) => (await a.stat(p))?.size ?? null,
    };
    this.mathModel = new MathModel(storage, normalizePath(`${pluginDir}/math`), downloadFile);
    const code = (mathWorker as { MATH_WORKER: string }).MATH_WORKER;
    this.mathEngine = new MathEngine(workerFromCode(code), this.mathModel, (m) => console.warn("InkBridge:", m));
    let wasReady = false;
    this.mathModel.on(() => {
      // Removed or broken: drop the loaded copy. Only on that change, not on every download-progress
      // event: the worker also typesets typed LaTeX, which must keep working while the model downloads.
      const ready = this.mathModel.state === "ready";
      if (wasReady && !ready) this.mathEngine.stop();
      wasReady = ready;
      this.changed();
    });
    void this.mathModel.refresh();
    this.mathHandler = makeMathHandler({
      render: (tex) => this.mathEngine.render(tex),
      recognize: (strokes) => this.mathEngine.recognize(strokes),
      modelState: () => this.mathModel.refresh(),
      enabled: () => this.settings.mathRecognition,
      progress: () => this.mathModel.progress,
      startDownload: () => void this.downloadMath(),
      log: (m) => console.warn("InkBridge:", m),
    });
  }

  /**
   * Fetch the maths model (once; the files are then kept in the plugin folder). Runs on its own
   * when the plugin starts, when ∑ is used before it is there, and from Settings. A notice shows
   * the progress and the result.
   */
  async downloadMath(): Promise<void> {
    const m = this.mathModel;
    if (this.unloading || !this.settings.mathRecognition || m.state === "downloading" || (await m.refresh()) === "ready") return;
    const size = `${Math.round(MODEL_BYTES / 1_000_000)} MB`;
    const notice = (this.mathNotice ??= new Notice("", 0));
    const show = () => notice.setMessage(`InkBridge: downloading the handwriting-to-maths model (one time, ${size})… ${Math.round(m.progress * 100)}%`);
    show();
    const off = m.on(show);
    const ok = await m.download();
    off();
    notice.setMessage(ok ? "InkBridge: handwriting to maths is ready. Circle an equation with ∑ on the iPad." : `InkBridge: the maths model did not download (${m.error ?? "unknown error"}). It will try again next time Obsidian starts, or use Settings → InkBridge → Download now.`);
    window.setTimeout(() => {
      notice.hide();
      if (this.mathNotice === notice) this.mathNotice = null;
    }, ok ? 6000 : 15_000);
  }

  /** After notes stop changing for a moment: is the open drawing still in a note? (A quick cut and paste of the embed does not pause the iPad; a slower one pauses it until the paste.) */
  private checkAnchorSoon(): void {
    if (!this.manager.info || this.unloading) return;
    window.clearTimeout(this.anchorTimer);
    this.anchorTimer = window.setTimeout(() => {
      void this.manager.checkAnchor().catch((e) => console.error("InkBridge: anchor check failed", e));
    }, 1200);
  }

  /** "Add to note" from the maths sheet: a display-maths block under the drawing in its note. */
  private async insertMath(c: ClientConn, m: Extract<ClientMessage, { type: "INSERT_MATH" }>): Promise<void> {
    const reply = (ok: boolean, message: string) => c.send({ v: PROTOCOL_VERSION, type: "MATH_INSERTED", ok, message });
    const s = this.manager.info;
    if (!s || s.sessionId !== m.sessionId || !s.note) return reply(false, "No open drawing to add it under.");
    const file = this.app.vault.getAbstractFileByPath(s.note.path);
    if (!(file instanceof TFile)) return reply(false, `${s.note.name} was not found.`);
    let under = false;
    try {
      // Open in an editor: change it there. The embed may not be saved to disk yet, and the editor
      // keeps the user's cursor and undo history.
      const view = this.app.workspace.getLeavesOfType("markdown").map((l) => l.view).find((v): v is MarkdownView => v instanceof MarkdownView && v.file?.path === file.path);
      if (view) {
        const ed = view.editor;
        const { after, block } = planMathBlock(ed.getValue(), s.drawingId, m.tex);
        under = after >= 0;
        if (under) ed.replaceRange("\n\n" + block.join("\n"), { line: after, ch: ed.getLine(after).length });
        else {
          const last = ed.lastLine();
          ed.replaceRange((ed.getLine(last).trim() ? "\n\n" : "\n") + block.join("\n") + "\n", { line: last, ch: ed.getLine(last).length });
        }
      } else {
        await this.app.vault.process(file, (text) => {
          const r = insertMathBlock(text, s.drawingId, m.tex);
          under = r.underDrawing;
          return r.text;
        });
      }
    } catch (e) {
      return reply(false, `Couldn't change ${s.note.name}: ${(e as Error).message}`);
    }
    reply(true, under ? `Added under the drawing in ${s.note.name}` : `Added at the end of ${s.note.name}`);
  }

  /** Windows' built-in handwriting recognizer, started on first use. Null where unavailable. */
  private getRecognizer(): Recognizer | null {
    if (!this.settings.recognition || !WindowsInkRecognizer.supported() || this.unloading) return null;
    this.recognizer ??= new WindowsInkRecognizer((m) => console.warn("InkBridge:", m));
    return this.recognizer;
  }

  // ---------- settings ----------
  async loadSettings(): Promise<void> {
    const data = ((await this.loadData()) ?? {}) as Partial<InkBridgeSettings>;
    this.settings = { ...DEFAULT_SETTINGS, ...data, unplaced: Array.isArray(data.unplaced) ? data.unplaced : [] };
  }
  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private changed(): void {
    this.renderStatusBar();
    for (const fn of this.listeners) fn();
  }

  // ---------- server ----------
  addresses(): { url: string; kind: string; iface: string }[] {
    if (!this.server?.running) return [];
    const scheme = this.server.secure ? "https" : "http";
    const port = this.server.port;
    const out = lanAddresses().map((a) => ({ url: `${scheme}://${a.address}:${port}`, kind: a.kind, iface: a.iface }));
    if (this.settings.tlsHostname) out.unshift({ url: `${scheme}://${this.settings.tlsHostname}:${port}`, kind: "lan", iface: "certificate name" });
    return out;
  }

  /**
   * Make sure the server runs. `explicit` = the user asked for it right now (Start writing,
   * Pair, enable); then, if another vault on this PC holds the port and is idle, take it over.
   */
  async ensureServer(explicit: boolean): Promise<boolean> {
    if (this.server?.running) return true;
    if (!this.settings.serverEnabled) {
      this.serverError = "Server is disabled in Settings → InkBridge.";
      this.changed();
      return false;
    }
    let tls: { cert: Buffer; key: Buffer } | null = null;
    if (this.settings.tlsCert && this.settings.tlsKey) {
      try {
        tls = { cert: await fs.readFile(this.settings.tlsCert), key: await fs.readFile(this.settings.tlsKey) };
      } catch (e) {
        this.serverError = "Could not read the TLS certificate/key: " + (e as Error).message;
        new Notice("InkBridge: " + this.serverError);
        this.changed();
        return false;
      }
    }
    const server = new InkServer({
      port: this.settings.port,
      tls,
      hostname: this.settings.tlsHostname,
      assets: this.assets,
      store: this.store,
      hooks: {
        welcome: (c) => this.welcome(c, !!tls),
        onAuthenticated: (c) => { this.manager.clientConnected(c); this.changed(); },
        onMessage: (c, m) => this.route(c, m),
        onClosed: (c) => { this.manager.clientClosed(c); this.changed(); },
        onPairingChanged: () => this.changed(),
        canRelease: () => this.manager.disposable,
        onReleased: () => {
          if (this.server === server) this.server = null;
          this.manager.attach(null);
          this.serverError = "Handed over to InkBridge in another vault. Use Start writing here to take it back.";
          if (!this.unloading) new Notice("InkBridge: the iPad connection moved to another vault.");
          this.changed();
        },
        log: (m) => console.warn("InkBridge:", m),
      },
    });
    const attempt = async () => server.start();
    try {
      await attempt();
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "EADDRINUSE" && explicit) {
        const r = await requestRelease(this.settings.port, await this.store.localSecret(), !!tls);
        if (r === "released") {
          await sleep(300);
          try {
            await attempt();
          } catch (e2) {
            return this.serverFailed(e2 as NodeJS.ErrnoException);
          }
        } else if (r === "refused") {
          this.serverError = `Port ${this.settings.port} is used by InkBridge in another vault that has a drawing in progress. Finish it there first.`;
          new Notice("InkBridge: " + this.serverError, 10_000);
          this.changed();
          return false;
        } else return this.serverFailed(e as NodeJS.ErrnoException);
      } else return this.serverFailed(e as NodeJS.ErrnoException);
    }
    this.server = server;
    this.serverError = null;
    this.manager.attach(server);
    this.changed();
    return true;
  }

  private welcome(c: ClientConn, secure: boolean): ServerMessage {
    return {
      v: PROTOCOL_VERSION, type: "WELCOME", vault: this.app.vault.getName(), deviceName: c.deviceName ?? "", note: this.activeNote(),
      session: this.manager.info, secure,
      defaults: { penWidth: this.settings.penWidth, penColor: this.settings.penColor, background: this.settings.background, exportGrid: this.settings.exportGrid },
      features: { recognize: this.settings.recognition && WindowsInkRecognizer.supported(), math: true },
    };
  }

  /** A message from the iPad. */
  private route(c: ClientConn, m: ClientMessage): void | Promise<void> {
    switch (m.type) {
      case "RECOGNIZE":
        return this.recognize(c, m);
      case "RECOGNIZE_MATH":
      case "RENDER_MATH":
        return this.mathHandler(c, m);
      case "INSERT_MATH":
        return this.insertMath(c, m);
      case "DRAWING_REQUEST":
        return this.startFromDevice(c);
      default:
        return this.manager.handleMessage(c, m);
    }
  }

  private serverFailed(e: NodeJS.ErrnoException): false {
    this.serverError =
      e.code === "EADDRINUSE"
        ? `Port ${this.settings.port} is already in use (another app, or InkBridge in another vault). Pick another port or close it.`
        : e.code === "EACCES"
          ? `Not allowed to listen on port ${this.settings.port}.`
          : `Server failed to start: ${e.message}`;
    new Notice("InkBridge: " + this.serverError, 10_000);
    this.changed();
    return false;
  }

  async stopServer(): Promise<void> {
    const s = this.server;
    this.server = null;
    this.manager.attach(null);
    await s?.stop();
    this.serverError = null;
    this.changed();
  }

  async restartServer(): Promise<void> {
    await this.stopServer();
    await this.ensureServer(true);
  }

  async revokeDevice(id: string): Promise<void> {
    await this.store.revoke(id);
    this.server?.disconnectDevice(id, true);
    new Notice("InkBridge: device revoked.");
    this.changed();
  }

  private renderStatusBar(): void {
    if (!this.statusEl) return;
    const n = this.server?.clients().length ?? 0;
    const s = this.manager?.info;
    let text: string;
    if (!this.server?.running) text = "✎ InkBridge off";
    else if (s) text = `✎ ${s.state === "drawing" ? "Drawing" : s.state} → ${s.note?.name ?? "?"}`;
    else text = n ? "✎ iPad connected" : "✎ InkBridge ready";
    this.statusEl.setText(text);
    this.statusEl.setAttr("aria-label", this.serverError ?? "InkBridge connection status");
  }

  // ---------- notes ----------
  private activeNote(): NoteInfo | null {
    const f = this.app.workspace.getActiveViewOfType(MarkdownView)?.file ?? this.app.workspace.getActiveFile();
    return f && f.extension === "md" ? { name: f.name, path: f.path } : null;
  }

  private pushActiveNote(): void {
    const note = this.activeNote();
    if (!note || note.path === this.lastNote) return; // keep the last note while focus is elsewhere
    this.lastNote = note.path;
    this.server?.broadcast({ v: PROTOCOL_VERSION, type: "ACTIVE_NOTE_CHANGED", note });
  }

  // ---------- commands ----------
  private registerCommands(): void {
    this.addCommand({
      id: "start-writing",
      name: "Start writing",
      // Suggested hotkey Ctrl+Alt+I is NOT set here, so no existing binding is overridden.
      // Assign it in Settings → Hotkeys (the installer can add it when it is free).
      editorCallback: (editor, view) => {
        if (view instanceof MarkdownView) void this.startWriting(editor, view);
      },
    });
    this.addCommand({
      id: "edit-drawing",
      name: "Edit drawing",
      editorCallback: (editor, view) => {
        if (view instanceof MarkdownView) void this.editDrawing(editor, view);
      },
    });
    this.addCommand({ id: "connection-status", name: "Connection status", callback: () => new StatusModal(this.app, this).open() });
    this.addCommand({ id: "pair-device", name: "Pair new device", callback: () => new PairingModal(this.app, this).open() });
    this.addCommand({
      id: "disconnect-device",
      name: "Disconnect device",
      callback: async () => {
        await this.store.load();
        const devices = this.store.list();
        if (!devices.length) return void new Notice("InkBridge: no paired devices.");
        const connected = new Set((this.server?.clients() ?? []).map((c) => c.deviceId));
        type Item = { id: string; name: string; revoke: boolean };
        const items: Item[] = devices.flatMap((d) => [
          ...(connected.has(d.id) ? [{ id: d.id, name: `Disconnect ${d.name} (it may reconnect)`, revoke: false }] : []),
          { id: d.id, name: `Revoke ${d.name} (must pair again)`, revoke: true },
        ]);
        new PickModal<Item>(this.app, items, (i) => i.name, (i) => {
          if (i.revoke) void this.revokeDevice(i.id);
          else this.server?.disconnectDevice(i.id, false);
        }, "Choose a device…").open();
      },
    });
    this.addCommand({
      id: "finish-drawing",
      name: "Finish current drawing (save from Obsidian)",
      checkCallback: (checking) => {
        if (!this.manager.active) return false;
        if (!checking) void this.manager.finishFromObsidian();
        return true;
      },
    });
    this.addCommand({
      id: "cancel-drawing",
      name: "Cancel current drawing",
      checkCallback: (checking) => {
        if (!this.manager.active) return false;
        if (!checking) this.confirmCancel();
        return true;
      },
    });
    this.addCommand({
      id: "insert-unplaced",
      name: "Insert unplaced drawing here",
      editorCallback: (editor, view) => {
        if (view instanceof MarkdownView) this.insertUnplaced(editor, view);
      },
    });
  }

  confirmCancel(): void {
    const s = this.manager.info;
    if (!s) return;
    if (s.doc.strokes.length === 0) return void this.manager.cancel();
    new ConfirmModal(this.app, s.mode === "new" ? `Discard this drawing (${s.doc.strokes.length} strokes) and remove it from the note?` : "Discard the unsaved changes to this drawing?", "Discard", () => void this.manager.cancel()).open();
  }

  private noteOf(view: MarkdownView): NoteInfo | null {
    return view.file ? { name: view.file.name, path: view.file.path } : null;
  }

  /** The note the iPad shows: the active Markdown view, else the last one that was active. */
  private noteView(): MarkdownView | null {
    const active = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (active?.file) return active;
    let found: MarkdownView | null = null;
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const v = leaf.view;
      if (v instanceof MarkdownView && v.file && (found === null || v.file.path === this.lastNote)) found = v;
    }
    return found;
  }

  /** "New drawing" tapped on the iPad: start one at the cursor of the note it shows. */
  private async startFromDevice(c: ClientConn): Promise<void> {
    const fail = (message: string) => c.send({ v: PROTOCOL_VERSION, type: "SESSION_ERROR", code: "start_failed", message });
    await this.manager.settled(); // strokes sent just before the request count as ink
    const view = this.noteView();
    if (!view) return fail("Open a note in Obsidian first, then tap New drawing again.");
    const cur = this.manager.info;
    if (cur && !this.manager.disposable) return fail(`A drawing is already open in ${cur.note?.name ?? "another note"}. Finish it first.`);
    await this.startWriting(view.editor, view);
  }

  async startWriting(editor: Editor, view: MarkdownView): Promise<void> {
    const note = this.noteOf(view);
    if (!note || !view.file) return;
    const cur = this.manager.info;
    if (cur) {
      if (this.manager.disposable) await this.manager.cancel(); // nothing drawn yet: move it here
      else {
        new Notice(`InkBridge: a drawing is in progress in ${cur.note?.name ?? "another note"}. Finish or cancel it first.`, 8000);
        return;
      }
    }
    if (!(await this.ensureServer(true))) return;
    const id = this.host.newDrawingId();
    const doc = emptyDrawing(id, 1180, 820, this.settings.background, this.settings.exportGrid);
    let svg: TFile;
    try {
      svg = await this.host.createPlaceholder(doc); // must exist before the embed, or it renders as missing
    } catch (e) {
      new Notice("InkBridge: could not create the drawing file: " + (e as Error).message);
      return;
    }
    let link = this.app.fileManager.generateMarkdownLink(svg, view.file.path);
    if (!link.startsWith("!")) link = "!" + link;
    const pos = editor.getCursor();
    const plan = planInsertion(editor.getLine(pos.line), link);
    if (plan.atLineEnd) {
      editor.replaceRange(plan.text, { line: pos.line, ch: editor.getLine(pos.line).length });
      editor.setCursor({ line: pos.line + 2, ch: 0 });
    } else {
      editor.replaceRange(plan.text, { line: pos.line, ch: 0 });
      editor.setCursor({ line: pos.line + 1, ch: 0 });
    }
    await this.manager.startNew(doc, note);
    const connected = (this.server?.clients().length ?? 0) > 0;
    new Notice(connected ? `InkBridge: write on your iPad → ${note.name}` : "InkBridge: drawing ready — open InkBridge on your iPad.", 4000);
  }

  async editDrawing(editor: Editor, view: MarkdownView): Promise<void> {
    const note = this.noteOf(view);
    if (!note) return;
    const lines = editor.getValue().split("\n");
    let ids = drawingIdsNearLine(lines, editor.getCursor().line);
    if (ids.length === 0) ids = drawingIdsIn(editor.getValue());
    if (ids.length === 0) return void new Notice("InkBridge: no InkBridge drawing in this note. Put the cursor on a drawing's line.");
    if (ids.length === 1 || drawingIdsNearLine(lines, editor.getCursor().line, 0).length === 1) void this.editById(ids[0], note);
    else new PickModal(this.app, ids, (i) => i, (i) => void this.editById(i, note), "Which drawing?").open();
  }

  /** Open a saved drawing on the iPad with its original strokes, pinned to `note`. */
  async editById(id: string, note: NoteInfo): Promise<void> {
    const cur = this.manager.info;
    if (cur) {
      if (cur.drawingId === id) return void new Notice("InkBridge: this drawing is already open on the iPad.");
      if (this.manager.disposable) await this.manager.cancel();
      else return void new Notice(`InkBridge: finish or cancel the drawing in ${cur.note?.name ?? "another note"} first.`);
    }
    let doc;
    try {
      doc = await this.host.loadDrawing(id);
    } catch (e) {
      return void new Notice(`InkBridge: ${id}.json is unreadable (${(e as Error).message}). Not opening it, to avoid overwriting it.`);
    }
    if (!doc) return void new Notice(`InkBridge: ${id}.json (the editable source) was not found, so this drawing can't be edited.`);
    if (!(await this.ensureServer(true))) return;
    await this.manager.startEdit(doc, note);
    const connected = (this.server?.clients().length ?? 0) > 0;
    new Notice(connected ? `InkBridge: editing ${id} on the iPad.` : `InkBridge: ${id} is ready to edit — open InkBridge on your iPad.`, 4000);
  }

  /** The "Edit on iPad" button over a picture. A renamed picture is renamed back first (with a question). */
  private async editFromPicture(t: EditTarget): Promise<void> {
    const note = this.noteOf(t.view);
    if (!note) return;
    if (!t.renamed) return this.editById(t.id, note);
    const file = t.renamed;
    const dir = file.parent && file.parent.path !== "/" ? `${file.parent.path}/` : "";
    const back = normalizePath(`${dir}${t.id}.svg`);
    if (this.app.vault.getAbstractFileByPath(back) || this.host.svgFile(t.id)) {
      return void new Notice(`InkBridge: this picture is drawing ${t.id}, but another ${t.id}.svg is already in the vault, so it can't take its name back. Edit that one instead.`, 10_000);
    }
    new ConfirmModal(
      this.app,
      `This picture is InkBridge drawing ${t.id}, renamed to “${file.name}”. InkBridge keeps a drawing and its editable source (${t.id}.json) together by the drawing's name. Rename the picture back to ${t.id}.svg and open it on the iPad? Links to it in your notes are updated.`,
      "Rename back and edit",
      () => void this.app.fileManager.renameFile(file, back).then(() => this.editById(t.id, note)),
      { cancel: "Cancel", destructive: false },
    ).open();
  }

  private insertUnplaced(editor: Editor, view: MarkdownView): void {
    const items = this.settings.unplaced.filter((u) => this.host.svgFile(u.id));
    if (items.length !== this.settings.unplaced.length) {
      this.settings.unplaced = items;
      void this.saveSettings();
    }
    if (!items.length || !view.file) return void new Notice("InkBridge: no unplaced drawings.");
    const sourcePath = view.file.path;
    new PickModal(this.app, items, (u) => `${u.id} — ${u.reason} (${new Date(u.at).toLocaleString()})`, (u) => {
      const f = this.host.svgFile(u.id);
      if (!f) return;
      let link = this.app.fileManager.generateMarkdownLink(f, sourcePath);
      if (!link.startsWith("!")) link = "!" + link;
      const pos = editor.getCursor();
      const plan = planInsertion(editor.getLine(pos.line), link);
      editor.replaceRange(plan.text, plan.atLineEnd ? { line: pos.line, ch: editor.getLine(pos.line).length } : { line: pos.line, ch: 0 });
      this.settings.unplaced = this.settings.unplaced.filter((x) => x.id !== u.id);
      void this.saveSettings();
    }, "Choose a drawing to insert…").open();
  }
}

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
