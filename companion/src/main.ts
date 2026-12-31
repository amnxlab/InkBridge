import { applyOps, cleanText, DEFAULT_FONT, FONT_IDS, isFontId, type FontId, type InkDrawing, type Stroke, type StrokeOp } from "../../shared/drawing";
import type { DrawingDefaults, NoteInfo, RecognizedLine, ServerMessage, SessionInfo } from "../../shared/protocol";
import { FONTS } from "../../shared/fonts";
import { Board, type Selection } from "./canvas/board";
import { Connection, pollPairing, requestPairing, type ConnState } from "./connection/client";
import { randomToken, store, type InkTool, type LocalSession, type Prefs, type ShapeKind, type Tool, type ToolStyle } from "./connection/store";
import { ensureFont, preloadFonts } from "./fonts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- palette ----------
const PALETTE: { c: string; name: string }[] = [
  { c: "auto", name: "Ink (adapts to light/dark)" }, { c: "#111111", name: "Black" }, { c: "#6b7280", name: "Grey" }, { c: "#ffffff", name: "White" },
  { c: "#1e3a8a", name: "Navy" }, { c: "#2563eb", name: "Blue" }, { c: "#0ea5e9", name: "Sky" }, { c: "#14b8a6", name: "Teal" },
  { c: "#16a34a", name: "Green" }, { c: "#84cc16", name: "Lime" }, { c: "#facc15", name: "Yellow" }, { c: "#f97316", name: "Orange" },
  { c: "#dc2626", name: "Red" }, { c: "#ec4899", name: "Pink" }, { c: "#9333ea", name: "Purple" }, { c: "#92400e", name: "Brown" },
];
const PRESETS: Record<InkTool, number[]> = { pen: [0.75, 1.5, 2.5, 4, 6, 9], hl: [6, 9, 12, 16, 22], shape: [1, 2, 3, 5, 8] };
const DEFAULT_STYLES: Record<InkTool, ToolStyle> = { pen: { color: "auto", width: 2.5 }, hl: { color: "#facc15", width: 12 }, shape: { color: "auto", width: 2.5 } };
const INK_TOOLS: InkTool[] = ["pen", "hl", "shape"];
const isInkTool = (t: Tool): t is InkTool => (INK_TOOLS as string[]).includes(t);

// ---------- state ----------
let session: LocalSession | null = store.session();
let followNote: NoteInfo | null = null;
let vaultName = "";
let canRecognize = false;
const firstRun = store.prefs() === null;
let finishing = false;
/** "Finish and start the next drawing": ask for a new one once Obsidian confirms the save. */
let finishNext = false;
/** A "New drawing" request is waiting for Obsidian's answer. */
let requesting = false;
const saved = store.prefs();
const prefs: Prefs = {
  tool: "pen", color: "auto", width: 2.5, fingerDraws: false, background: "grid",
  ...(saved ?? {}),
  styles: { ...DEFAULT_STYLES, ...(saved?.styles ?? {}) },
  recent: saved?.recent?.length ? saved.recent : ["auto", "#2563eb", "#dc2626", "#16a34a"],
  shape: saved?.shape ?? "line",
  font: isFontId(saved?.font) ? saved.font : DEFAULT_FONT,
};
if (!saved?.styles && saved) prefs.styles!.pen = { color: saved.color, width: saved.width }; // older prefs
if (prefs.tool === "text") prefs.tool = "pen"; // the text tool needs Obsidian's answer first
const style = (t: InkTool): ToolStyle => prefs.styles![t] ?? DEFAULT_STYLES[t];

// ---------- board ----------
const board = new Board($("board"), {
  onOp: (ops) => localOp(ops),
  onHistory: () => renderTools(),
  onPenSeen: () => renderTools(),
  onSelect: (sel) => onSelect(sel),
  onTapText: (s) => (board.tool !== "type" ? openTextEdit(s) : typing ? commitType() : openType(s.pts[0], s.pts[1], s)),
  onTypeAt: (x, y) => (typing ? commitType() : openType(x, y)),
  onPick: () => renderSelBar(),
});
Object.assign(board, { fingerDraws: prefs.fingerDraws, background: prefs.background, shape: prefs.shape });

// ---------- connection ----------
const conn = new Connection(() => store.creds(), {
  state: (s, detail) => onConnState(s, detail),
  message: (m) => onMessage(m),
});

function onConnState(s: ConnState, detail?: string): void {
  if (s === "unauthorized") {
    store.setCreds(null);
    showPair(detail === "revoked" ? "This iPad was removed in Obsidian. Pair again to continue — your unsaved ink is kept." : undefined);
  }
  renderStatus();
}

function onMessage(m: ServerMessage): void {
  switch (m.type) {
    case "WELCOME":
      vaultName = m.vault;
      followNote = m.note;
      canRecognize = !!m.features?.recognize;
      if (!canRecognize && board.tool === "text") selectTool("pen", false);
      if (firstRun && !saved) applyDefaults(m.defaults);
      hidePair();
      reconcile(m.session);
      preloadFonts();
      break;
    case "ACTIVE_NOTE_CHANGED":
      followNote = m.note;
      break;
    case "DRAWING_START":
    case "DRAWING_OPEN":
      adopt(m.session, true);
      break;
    case "SESSION_STATE":
      if (session && m.sessionId === session.sessionId) {
        session.note = m.note;
        persist();
      }
      break;
    case "DRAWING_ACK":
      if (session && m.sessionId === session.sessionId) {
        session.acked = Math.max(session.acked, m.seq);
        session.outbox = session.outbox.filter((b) => b.seq > m.seq);
        persist();
      }
      break;
    case "DRAWING_RESYNC":
      if (session && m.sessionId === session.sessionId) sendSnapshot("DRAWING_SAVE");
      break;
    case "DRAWING_SAVED":
      if (session && m.sessionId === session.sessionId && !m.committed) flashSaved("Autosaved");
      break;
    case "DRAWING_ENDED":
      if (session && m.sessionId === session.sessionId) {
        const msg = m.reason === "finished" ? "Saved to Obsidian ✓" : m.reason === "cancelled" ? "Drawing cancelled" : m.reason === "recovered" ? "Recovered ink saved in Obsidian ✓" : "Drawing closed";
        const next = finishNext && m.reason === "finished";
        finishNext = false;
        endLocal();
        toast(m.detail && m.reason !== "finished" ? `${msg} — ${m.detail}` : msg);
        if (next) requestDrawing();
      }
      break;
    case "SESSION_ERROR":
      finishing = false;
      finishNext = false;
      requesting = false;
      if (m.code === "save_failed") toast(m.message, true);
      else if (m.code !== "stale_session") toast(m.message, true);
      break;
    case "RECOGNIZED":
      onRecognized(m);
      break;
    case "DEVICE_REVOKED":
      break;
  }
  renderStatus();
  renderTools();
}

/** After (re)connecting: merge what this iPad holds with what Obsidian holds. Never drop local ink. */
function reconcile(remote: SessionInfo | null): void {
  if (session) {
    if (remote && remote.sessionId === session.sessionId) {
      if (session.seq >= remote.seq) {
        conn.send({ type: "DRAWING_RESUME", sessionId: session.sessionId, seq: session.seq, doc: session.doc });
        session.outbox = [];
        persist();
      } else adopt(remote, false); // Obsidian is ahead (this iPad lost local data)
      return;
    }
    // Obsidian no longer has this session. Hand our ink over so it is saved, then move on.
    if (session.doc.strokes.length > 0) {
      conn.send({ type: "DRAWING_RESUME", sessionId: session.sessionId, seq: session.seq, doc: session.doc });
      return; // DRAWING_ENDED(recovered) clears it; the server then offers its own session
    }
    endLocal();
  }
  if (remote) adopt(remote, true);
}

function adopt(info: SessionInfo, announce: boolean): void {
  if (session && session.sessionId !== info.sessionId && session.doc.strokes.length > 0 && session.outbox.length > 0) {
    conn.send({ type: "DRAWING_RESUME", sessionId: session.sessionId, seq: session.seq, doc: session.doc });
  }
  session = { sessionId: info.sessionId, drawingId: info.drawingId, mode: info.mode, note: info.note, doc: info.doc, seq: info.seq, acked: info.seq, outbox: [] };
  finishing = false;
  requesting = false;
  closeText();
  closeType();
  persist();
  board.load(session.doc);
  board.enabled = true;
  conn.send({ type: info.mode === "edit" ? "DRAWING_LOADED" : "DRAWING_STARTED", sessionId: info.sessionId });
  if (announce) toast(info.mode === "edit" ? `Editing drawing in ${info.note?.name ?? "note"}` : `Write now → ${info.note?.name ?? "note"}`);
  renderAll();
}

function endLocal(): void {
  session = null;
  finishing = false;
  closeText();
  closeType();
  store.setSession(null);
  board.load(emptyDoc());
  board.enabled = false;
  renderAll();
}

function emptyDoc(): InkDrawing {
  return { format: "inkbridge", v: 1, id: "ink_000000", rev: 0, created: 0, modified: 0, width: 1, height: 1, bg: "grid", exportGrid: false, strokes: [] };
}

// ---------- local edits ----------
function localOp(ops: StrokeOp[]): void {
  if (!session) return;
  const firstInk = session.mode === "new" && session.doc.strokes.length === 0;
  if (firstInk) {
    const v = board.viewSize; // record the canvas size the drawing was made on
    session.doc.width = Math.max(1, v.width);
    session.doc.height = Math.max(1, v.height);
  }
  applyOps(session.doc, ops);
  session.doc.bg = prefs.background;
  session.seq += 1;
  const batch = { seq: session.seq, ops };
  session.outbox.push(batch);
  if (firstInk) sendSnapshot("DRAWING_SAVE"); // first stroke: send canvas size + ink together
  else conn.send({ type: "STROKE_BATCH", sessionId: session.sessionId, seq: batch.seq, ops: batch.ops });
  persistSoon();
}

function sendSnapshot(type: "DRAWING_SAVE" | "DRAWING_FINISH"): boolean {
  if (!session) return false;
  const ok = conn.send({ type, sessionId: session.sessionId, seq: session.seq, doc: session.doc });
  if (ok) session.outbox = [];
  return ok;
}

let persistTimer = 0;
function persistSoon(): void {
  if (!persistTimer) persistTimer = window.setTimeout(() => { persistTimer = 0; persist(); }, 400);
}
function persist(): void {
  if (!session) return;
  if (!store.setSession(session)) toast("This iPad's storage is full — finish the drawing soon.", true);
}
window.addEventListener("pagehide", persist);
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && persist());

// ---------- tools ----------
function selectTool(t: Tool, save = true): void {
  if (t === "text" && !canRecognize) t = "pen";
  if (board.tool === "text" && t !== "text") closeText();
  if (t !== "type") commitType();
  if (t !== "select") board.clearPick();
  board.tool = t;
  if (isInkTool(t)) Object.assign(board, style(t));
  if (save) savePrefs();
  else renderTools();
}

/** The ink tool whose colour/width the palette and size controls change. */
function inkTool(): InkTool {
  return isInkTool(board.tool) ? board.tool : "pen";
}

/** Select and type keep their tool when a colour or size is picked; the others switch to the pen. */
const keepsTool = (t: Tool) => t === "select" || t === "type";

function setColor(c: string): void {
  const t = inkTool();
  prefs.styles![t] = { ...style(t), color: c };
  prefs.recent = [c, ...(prefs.recent ?? []).filter((x) => x !== c)].slice(0, 4);
  if (board.tool === "select" && board.pickedStrokes.length) board.recolorPicked(c);
  if (typing) {
    typing.color = c as Stroke["color"];
    styleType();
  }
  if (!isInkTool(board.tool) && !keepsTool(board.tool)) board.tool = t;
  Object.assign(board, style(t));
  savePrefs();
}

function setWidth(w: number): void {
  const t = inkTool();
  prefs.styles![t] = { ...style(t), width: Math.min(24, Math.max(0.5, w)) };
  if (!isInkTool(board.tool) && !keepsTool(board.tool)) board.tool = t;
  Object.assign(board, style(t));
  savePrefs();
}

/** The toolbar shape icon copies the drawing from the matching button in the shape menu. */
function shapeIconParts(kind: ShapeKind): Node[] {
  const svg = document.querySelector(`[data-shape="${kind}"] svg`);
  return svg ? Array.from(svg.children, (n) => n.cloneNode(true)) : [];
}

// ---------- UI rendering ----------
function renderStatus(): void {
  const dot = $("dot");
  const st = conn.state;
  dot.className = "dot " + (st === "connected" ? "ok" : st === "connecting" ? "wait" : "bad");
  const unsynced = session ? session.seq - session.acked : 0;
  $("statusText").textContent =
    st === "connected" ? vaultName || "Connected" : st === "connecting" ? "Connecting…" : st === "unauthorized" ? "Not paired" : "Offline — reconnecting";
  const target = $("target");
  if (session) {
    target.textContent = `${session.mode === "edit" ? "✎ Editing in" : "📌"} ${session.note?.name ?? "(note closed)"}`;
    target.title = session.note?.path ?? "";
  } else {
    target.textContent = followNote ? `Next: ${followNote.name}` : "No note open";
    target.title = followNote?.path ?? "";
  }
  const banner = $("banner");
  const offline = st !== "connected" && st !== "unauthorized";
  banner.hidden = !(offline && session);
  banner.textContent = unsynced > 0 ? `Offline — ${unsynced} change${unsynced > 1 ? "s" : ""} kept on this iPad, will sync on reconnect` : "Offline — your ink is kept on this iPad";
  // idle overlay
  const idle = $("idle");
  idle.hidden = !!session || st === "unauthorized";
  $("idleVault").textContent = st === "connected" ? `Connected to ${vaultName}` : st === "connecting" ? "Connecting to Obsidian…" : "Waiting for Obsidian on your computer…";
  $("idleNote").textContent = followNote ? followNote.name : "—";
  $("idleNote").title = followNote?.path ?? "";
  const nb = $<HTMLButtonElement>("newHere");
  nb.disabled = st !== "connected" || !followNote || requesting;
  nb.textContent = requesting ? "Starting…" : "New drawing here";
}

/** Ask Obsidian for a new drawing at the cursor of the note it shows. */
function requestDrawing(): void {
  if (session || requesting) return;
  if (!conn.send({ type: "DRAWING_REQUEST" })) return toast("Not connected to Obsidian.", true);
  requesting = true;
  renderStatus();
  window.setTimeout(() => { if (requesting) { requesting = false; renderStatus(); } }, 10000);
}

/** Colour swatch button. Built with the DOM: the page's CSP rejects inline style attributes. */
function swatch(c: string, data: Record<string, string>, label: string): HTMLButtonElement {
  const b = document.createElement("button");
  b.className = "swatch";
  b.title = label;
  b.setAttribute("aria-label", label);
  Object.assign(b.dataset, data);
  const i = document.createElement("i");
  if (c === "auto") i.className = "auto";
  else i.style.background = c;
  b.append(i);
  return b;
}

function renderTools(): void {
  for (const b of document.querySelectorAll<HTMLElement>("[data-tool]")) b.classList.toggle("on", b.dataset.tool === board.tool);
  $("textTool").hidden = !canRecognize;
  $("shapeIcon").replaceChildren(...shapeIconParts(board.shape));
  const st = style(inkTool());
  // recent colours (the colour values are our own palette/hex strings, validated below)
  const recent = $("recent");
  const want = (prefs.recent ?? []).filter((c) => c === "auto" || /^#[0-9a-f]{6}$/i.test(c));
  if (recent.dataset.list !== want.join(",")) {
    recent.dataset.list = want.join(",");
    recent.replaceChildren(...want.map((c) => swatch(c, { color: c }, c === "auto" ? "Ink (adapts to light/dark)" : PALETTE.find((p) => p.c === c)?.name ?? c)));
  }
  for (const b of document.querySelectorAll<HTMLElement>("[data-color]")) b.classList.toggle("on", b.dataset.color === st.color && isInkTool(board.tool));
  const dot = $("sizeDot");
  const px = Math.max(3, Math.min(22, st.width * (inkTool() === "hl" ? 1 : 2.2)));
  dot.style.width = dot.style.height = `${px}px`;
  dot.style.opacity = inkTool() === "hl" ? "0.55" : "1";
  dot.className = st.color === "auto" ? "auto" : "";
  dot.style.background = st.color === "auto" ? "" : st.color;
  $<HTMLButtonElement>("undo").disabled = !session || !board.canUndo;
  $<HTMLButtonElement>("redo").disabled = !session || !board.canRedo;
  $("gridBtn").classList.toggle("on", board.background === "grid");
  $("handBtn").classList.toggle("on", board.fingerDraws);
  $("handBtn").title = board.fingerDraws ? "Fingers draw (tap to make fingers pan/zoom)" : "Fingers pan & zoom (tap to let fingers draw)";
  const fin = $<HTMLButtonElement>("finish");
  fin.disabled = !session || finishing;
  fin.textContent = finishing ? "Saving…" : "Finish";
  $("exportGrid").classList.toggle("on", !!session?.doc.exportGrid);
  $("zoomLabel").textContent = Math.round(board.zoom * 100) + "%";
  if (!$("sizePop").hidden) renderSizePop();
  renderSelBar();
  fitBar();
}

// ---------- toolbar fit ----------
// The bar never scrolls on an iPad: it steps through compact levels (#bar.c1 … .c4 in app.css:
// tighter spacing, smaller buttons, fewer recent colours, narrower status) until everything fits.
const FIT_LEVELS = 4;
let fitKey = "";
function fitBar(force = false): void {
  const bar = $("bar");
  const tools = bar.querySelector<HTMLElement>(".tools");
  if (!tools) return;
  // Only what can change the bar's width; renderTools runs on every stroke and must stay cheap.
  const key = [innerWidth, $("textTool").hidden, $("recent").dataset.list ?? "", $("finish").textContent].join("|");
  if (!force && key === fitKey) return;
  fitKey = key;
  bar.classList.remove("overflow");
  for (let level = 0; level <= FIT_LEVELS; level++) {
    for (let i = 1; i <= FIT_LEVELS; i++) bar.classList.toggle(`c${i}`, i <= level);
    if (tools.scrollWidth <= tools.clientWidth) return;
  }
  // Narrower than any full-screen iPad (e.g. Split View): fall back to scrolling, left-aligned so
  // no tool ends up off-screen to the left, where a centred row cannot be scrolled to.
  bar.classList.add("overflow");
}
// Fires after layout with the bar's real width (window resize, rotation, Split View, Stage Manager).
// Changing the compact level never changes the bar's own width, so this cannot loop.
new ResizeObserver(() => fitBar(true)).observe($("bar"));
addEventListener("resize", () => fitBar(true));

function renderAll(): void {
  renderStatus();
  renderTools();
}

let toastTimer = 0;
function toast(text: string, error = false): void {
  const t = $("toast");
  t.textContent = text;
  t.className = "toast show" + (error ? " error" : "");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.className = "toast"), error ? 6000 : 2600);
}
let savedTimer = 0;
function flashSaved(text: string): void {
  const s = $("saved");
  s.textContent = text;
  s.classList.add("show");
  window.clearTimeout(savedTimer);
  savedTimer = window.setTimeout(() => s.classList.remove("show"), 1200);
}

function applyDefaults(d: DrawingDefaults): void {
  prefs.styles!.pen = { color: d.penColor, width: d.penWidth };
  board.background = d.background;
  if (board.tool === "pen") Object.assign(board, style("pen"));
  board.invalidate();
  savePrefs();
}

function savePrefs(): void {
  const st = style(inkTool());
  Object.assign(prefs, { tool: board.tool, color: st.color, width: st.width, fingerDraws: board.fingerDraws, background: board.background, shape: board.shape });
  store.setPrefs(prefs);
  renderTools();
}

// ---------- popovers ----------
const POPS = ["palettePop", "sizePop", "shapePop", "altPop"];
function closePops(except?: string): void {
  for (const id of POPS) if (id !== except) $(id).hidden = true;
}
function openPop(id: string, anchor: HTMLElement): void {
  const pop = $(id);
  const wasOpen = !pop.hidden;
  closePops(id);
  $("menu").classList.remove("show");
  if (wasOpen) {
    pop.hidden = true;
    return;
  }
  pop.hidden = false;
  const a = anchor.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, a.left + a.width / 2 - w / 2))}px`;
  pop.style.top = `${a.bottom + 6}px`;
}

function renderSizePop(): void {
  const t = inkTool();
  const st = style(t);
  $<HTMLInputElement>("sizeRange").value = String(st.width);
  $("sizeValue").textContent = `${st.width.toFixed(st.width < 2 ? 2 : 1).replace(/\.?0+$/, "")} — ${t === "hl" ? "highlighter" : t === "shape" ? "shapes" : "pen"}`;
  const prev = $("sizePreview");
  prev.style.height = `${Math.max(1, st.width * 2)}px`;
  prev.style.opacity = t === "hl" ? "0.4" : "1";
  prev.className = st.color === "auto" ? "auto" : "";
  prev.style.background = st.color === "auto" ? "" : st.color;
  const presets = $("sizePresets");
  if (presets.dataset.tool !== t) {
    presets.dataset.tool = t;
    presets.replaceChildren(...PRESETS[t].map((w) => {
      const b = document.createElement("button");
      b.dataset.psize = String(w);
      b.setAttribute("aria-label", `Thickness ${w}`);
      const i = document.createElement("i");
      i.style.height = `${Math.max(1, Math.min(18, w * (t === "hl" ? 0.8 : 2)))}px`;
      b.append(i);
      return b;
    }));
  }
  for (const b of presets.querySelectorAll<HTMLElement>("[data-psize]")) b.classList.toggle("on", Number(b.dataset.psize) === st.width);
}

$("paletteGrid").replaceChildren(...PALETTE.map((p) => swatch(p.c, { pcolor: p.c }, p.name)));

// ---------- handwriting -> text ----------
interface TextEdit {
  requestId: number;
  remove: Stroke[];
  editing: boolean;
  x: number;
  baseline: number;
  t: number;
  color: Stroke["color"];
  font: FontId;
  size: number;
  lines: RecognizedLine[];
  chosen: number[][];
  manual: boolean;
  timer: number;
  /** Box of the circled handwriting. */
  box?: Selection["box"];
}
let textEdit: TextEdit | null = null;
let requestSeq = 1;
const textInput = $<HTMLTextAreaElement>("textInput");

/** Thin points out (the recognizer needs shape, not every Pencil sample). */
function recognitionStrokes(strokes: Stroke[]): number[][] {
  return [...strokes].sort((a, b) => a.t - b.t).map((s) => {
    const out: number[] = [];
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = Math.round(s.pts[i] * 10) / 10, y = Math.round(s.pts[i + 1] * 10) / 10;
      const n = out.length;
      if (n && (x - out[n - 2]) ** 2 + (y - out[n - 1]) ** 2 < 1.5) continue;
      out.push(x, y);
    }
    return out;
  });
}

function mostCommonColor(strokes: Stroke[]): Stroke["color"] {
  const n = new Map<string, number>();
  for (const s of strokes) n.set(s.color, (n.get(s.color) ?? 0) + s.pts.length);
  return ([...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "auto") as Stroke["color"];
}

function onSelect(sel: Selection | null): void {
  if (!sel) {
    toast("Circle handwriting (pen ink) to turn it into text.");
    return;
  }
  if (conn.state !== "connected") {
    board.clearSelection();
    toast("Recognition runs in Obsidian on your computer. Connect first.", true);
    return;
  }
  const requestId = requestSeq++;
  textEdit = {
    requestId, remove: sel.strokes, editing: false, x: sel.box.x, baseline: sel.box.y + sel.box.h * 0.75, t: Math.min(...sel.strokes.map((s) => s.t)),
    color: mostCommonColor(sel.strokes), font: prefs.font ?? DEFAULT_FONT, size: Math.max(10, Math.min(160, Math.round(sel.box.h * 0.9))),
    lines: [], chosen: [], manual: false, timer: 0, box: sel.box,
  };
  conn.send({ type: "RECOGNIZE", requestId, strokes: recognitionStrokes(sel.strokes) });
  openSheet("Handwriting → text", "Reading your handwriting…");
  textInput.value = "";
  textInput.disabled = true;
  $<HTMLButtonElement>("textApply").disabled = true;
  textEdit.timer = window.setTimeout(() => {
    if (textEdit?.requestId === requestId && textInput.disabled) {
      textInput.disabled = false;
      $("textStatus").textContent = "No answer from Obsidian. Type the text instead.";
    }
  }, 25_000);
}

function onRecognized(m: Extract<ServerMessage, { type: "RECOGNIZED" }>): void {
  const te = textEdit;
  if (!te || m.requestId !== te.requestId) return;
  window.clearTimeout(te.timer);
  textInput.disabled = false;
  if (!m.ok) {
    $("textStatus").textContent = `${m.message} You can type the text instead.`;
    textInput.focus();
    return;
  }
  te.lines = m.lines;
  te.chosen = m.lines.map((l) => l.words.map(() => 0));
  // Size from the handwriting: one line of writing is about one em tall.
  const box = te.box;
  if (box) {
    const n = Math.max(1, m.lines.length);
    te.size = Math.max(10, Math.min(160, Math.round((box.h / n) * 0.95)));
    te.baseline = box.y + te.size * 0.78;
  }
  textInput.value = composeText(te);
  $("textStatus").textContent = m.lines.length ? "Check the text. Tap a word to see other readings." : "Couldn't read that. Type the text instead.";
  renderChips();
  syncTextControls();
  updatePreview();
}

function composeText(te: TextEdit): string {
  return te.lines.map((l, li) => l.words.map((c, wi) => c[te.chosen[li]?.[wi] ?? 0] ?? c[0]).join(" ")).join("\n");
}

function renderChips(): void {
  const box = $("wordChips");
  box.replaceChildren();
  const te = textEdit;
  if (!te || te.manual || te.editing) return;
  te.lines.forEach((l, li) =>
    l.words.forEach((c, wi) => {
      const b = document.createElement("button");
      b.className = "chip" + (c.length > 1 ? " more" : "");
      b.textContent = c[te.chosen[li][wi]] ?? c[0];
      if (c.length > 1) b.addEventListener("click", () => showAlternatives(b, li, wi));
      box.append(b);
    }),
  );
}

function showAlternatives(anchor: HTMLElement, li: number, wi: number): void {
  const te = textEdit;
  if (!te) return;
  const pop = $("altPop");
  pop.replaceChildren();
  te.lines[li].words[wi].forEach((cand, k) => {
    const b = document.createElement("button");
    b.textContent = cand;
    b.className = k === te.chosen[li][wi] ? "on" : "";
    b.addEventListener("click", () => {
      te.chosen[li][wi] = k;
      textInput.value = composeText(te);
      pop.hidden = true;
      renderChips();
      updatePreview();
    });
    pop.append(b);
  });
  pop.hidden = true;
  openPop("altPop", anchor);
  const a = anchor.getBoundingClientRect();
  pop.style.top = `${Math.max(8, a.top - pop.offsetHeight - 6)}px`; // above the chip (the sheet is at the bottom)
}

function openTextEdit(s: Stroke): void {
  if (!canRecognize && board.tool !== "text") return;
  textEdit = {
    requestId: -1, remove: [s], editing: true, x: s.pts[0], baseline: s.pts[1], t: s.t, color: s.color,
    font: s.font ?? DEFAULT_FONT, size: s.size ?? 24, lines: [], chosen: [], manual: true, timer: 0,
  };
  openSheet("Edit text", "Change the words, font or size.");
  textInput.disabled = false;
  textInput.value = s.text ?? "";
  renderChips();
  syncTextControls();
  updatePreview();
}

function buildTextStroke(): Stroke | null {
  const te = textEdit;
  const text = textInput.value.replace(/\s+$/g, "").replace(/^\n+/, "");
  if (!te || !text.trim()) return null;
  return { id: randomToken(12), t: te.t, color: te.color, width: 1, pen: false, kind: "text", text, font: te.font, size: te.size, pts: [Math.round(te.x * 100) / 100, Math.round(te.baseline * 100) / 100, 0] };
}

let previewStroke: Stroke | null = null;
function updatePreview(): void {
  const te = textEdit;
  if (!te) return;
  previewStroke = buildTextStroke();
  if (previewStroke) {
    const keep = previewStroke;
    void ensureFont(te.font).then(() => previewStroke === keep && board.setPreview(keep, te.remove.map((s) => s.id)));
  }
  board.setPreview(previewStroke, previewStroke ? te.remove.map((s) => s.id) : []);
  $<HTMLButtonElement>("textApply").disabled = !previewStroke;
}

function syncTextControls(): void {
  const te = textEdit;
  if (!te) return;
  $<HTMLInputElement>("textSize").value = String(te.size);
  for (const b of document.querySelectorAll<HTMLElement>("[data-font]")) b.classList.toggle("on", b.dataset.font === te.font);
  $("textApply").textContent = te.editing ? "Update text" : "Replace with text";
}

function openSheet(title: string, status: string): void {
  closePops();
  $("textTitle").textContent = title;
  $("textStatus").textContent = status;
  $("textSheet").hidden = false;
  $("wordChips").replaceChildren();
  syncTextControls();
}

function closeText(): void {
  if (textEdit) window.clearTimeout(textEdit.timer);
  textEdit = null;
  previewStroke = null;
  $("textSheet").hidden = true;
  $("altPop").hidden = true;
  board.clearSelection();
}

function applyText(): void {
  const te = textEdit;
  const s = buildTextStroke();
  if (!te || !s) return;
  prefs.font = te.font;
  board.replace(te.remove, [s]);
  closeText();
  savePrefs();
  toast(te.editing ? "Text updated" : "Handwriting replaced with text — Undo brings it back");
}

$("fontChoices").replaceChildren(...FONT_IDS.map((id) => {
  const b = document.createElement("button");
  b.dataset.font = id;
  b.className = `font f-${id}`;
  b.textContent = FONTS[id].label;
  return b;
}));
for (const b of document.querySelectorAll<HTMLElement>("[data-font]"))
  b.addEventListener("click", () => {
    if (!textEdit) return;
    textEdit.font = b.dataset.font as FontId;
    syncTextControls();
    updatePreview();
  });
$("textSize").addEventListener("input", () => {
  if (!textEdit) return;
  textEdit.size = Number($<HTMLInputElement>("textSize").value);
  updatePreview();
});
textInput.addEventListener("input", () => {
  if (!textEdit) return;
  if (!textEdit.manual) {
    textEdit.manual = true; // typed corrections win over the word chips
    renderChips();
  }
  updatePreview();
});

// ---------- type text (written straight onto the page) ----------
interface Typing {
  x: number;
  baseline: number;
  t: number;
  color: Stroke["color"];
  font: FontId;
  size: number;
  note: boolean;
  /** The text item being changed (hidden on the board while its editor is open). */
  edit: Stroke | null;
}
let typing: Typing | null = null;
let typeFrame = 0;
const typeInput = $<HTMLTextAreaElement>("typeInput");
const TYPE_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96, 128];

/** Open the text editor at a spot (new text) or over an existing text item. */
function openType(x: number, y: number, edit?: Stroke): void {
  if (!session) return;
  if (textEdit) closeText();
  commitType();
  const size = edit?.size ?? prefs.typeSize ?? 24;
  typing = {
    x: edit ? x : x - 2, baseline: edit ? y : y + size * 0.35, t: edit?.t ?? Date.now(),
    color: edit?.color ?? (style("pen").color as Stroke["color"]),
    font: edit?.font ?? prefs.font ?? DEFAULT_FONT, size, note: edit ? !!edit.note : !!prefs.typeNote, edit: edit ?? null,
  };
  board.clearPick();
  if (edit) board.setPreview(null, [edit.id]);
  typeInput.value = edit?.text ?? "";
  typeInput.hidden = false;
  $("typeBar").hidden = false;
  styleType();
  // Inside the tap's own event, so iPadOS shows the keyboard.
  typeInput.focus({ preventScroll: true });
  typeInput.setSelectionRange(typeInput.value.length, typeInput.value.length);
  void ensureFont(typing.font);
  const follow = () => {
    if (!typing) return;
    placeType();
    typeFrame = window.requestAnimationFrame(follow); // the board can pan and zoom under it
  };
  window.cancelAnimationFrame(typeFrame);
  follow();
}

/** Font, size, colour and note look of the editor, then its box. */
function styleType(): void {
  const ty = typing;
  if (!ty) return;
  typeInput.className = `typebox f-${ty.font}${ty.note ? " note" : ""}`;
  const c = ty.color === "auto" ? (ty.note ? "#1f2328" : "") : ty.color;
  typeInput.style.color = c;
  $("typeSize").textContent = `${ty.size}`;
  $("typeNote").classList.toggle("on", ty.note);
  for (const b of document.querySelectorAll<HTMLElement>("[data-tfont]")) b.classList.toggle("on", b.dataset.tfont === ty.font);
  placeType();
}

let typeBoxKey = "";
function placeType(): void {
  const ty = typing;
  if (!ty) return;
  const z = board.zoom;
  const px = ty.size * z;
  const p = board.screenOf(ty.x, ty.baseline);
  const key = [p.x, p.y, px, typeInput.value, typeInput.className].join("|");
  if (key === typeBoxKey) return;
  typeBoxKey = key;
  typeInput.style.fontSize = `${px}px`;
  typeInput.style.left = `${p.x}px`;
  typeInput.style.top = `${p.y - px * 0.98}px`; // one line is 1.3em; the baseline sits ~0.98em down
  typeInput.style.removeProperty("width"); // back to its natural size (cols=1, rows=1) to measure the text
  typeInput.style.removeProperty("height");
  typeInput.style.width = `${typeInput.scrollWidth + px * 0.6}px`;
  typeInput.style.height = `${typeInput.scrollHeight}px`;
}

function typedStroke(): Stroke | null {
  const ty = typing;
  if (!ty) return null;
  const text = cleanText(typeInput.value).replace(/\s+$/, "").replace(/^\n+/, "");
  if (!text.trim()) return null;
  const s: Stroke = { id: randomToken(12), t: ty.t, color: ty.color, width: 1, pen: false, kind: "text", text, font: ty.font, size: ty.size, pts: [Math.round(ty.x * 100) / 100, Math.round(ty.baseline * 100) / 100, 0] };
  if (ty.note) s.note = true;
  return s;
}

/** Put the typed text on the page (an emptied edit removes the text). */
function commitType(): void {
  const ty = typing;
  if (!ty) return;
  const s = typedStroke();
  closeType();
  if (ty.edit) {
    const e = ty.edit;
    const same = s && s.text === e.text && s.font === e.font && s.size === e.size && s.color === e.color && !!s.note === !!e.note;
    if (!same) board.replace([e], s ? [s] : []);
  } else if (s) board.add([s]);
  if (s) {
    prefs.font = ty.font;
    prefs.typeSize = ty.size;
    if (!ty.edit) prefs.typeNote = ty.note;
    savePrefs();
  }
}

function cancelType(): void {
  closeType();
}

function closeType(): void {
  if (!typing) return;
  const editing = !!typing.edit;
  typing = null;
  typeBoxKey = "";
  window.cancelAnimationFrame(typeFrame);
  typeInput.blur();
  typeInput.hidden = true;
  $("typeBar").hidden = true;
  if (editing) board.clearSelection(); // shows the original again (or its replacement)
}

function stepTypeSize(dir: 1 | -1): void {
  const ty = typing;
  if (!ty) return;
  const i = TYPE_SIZES.findIndex((v) => v >= ty.size);
  const at = i < 0 ? TYPE_SIZES.length - 1 : TYPE_SIZES[i] === ty.size ? i : dir > 0 ? i - 1 : i;
  ty.size = TYPE_SIZES[Math.max(0, Math.min(TYPE_SIZES.length - 1, at + dir))];
  styleType();
}

$("typeFonts").replaceChildren(...FONT_IDS.map((id) => {
  const b = document.createElement("button");
  b.dataset.tfont = id;
  b.className = `font f-${id}`;
  b.textContent = FONTS[id].label;
  b.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the keyboard up
  b.addEventListener("click", () => {
    if (!typing) return;
    typing.font = id;
    void ensureFont(id);
    styleType();
    typeInput.focus({ preventScroll: true });
  });
  return b;
}));
for (const id of ["typeSmaller", "typeBigger", "typeNote", "typeDone"]) $(id).addEventListener("pointerdown", (e) => e.preventDefault());
typeInput.addEventListener("input", () => placeType());

// ---------- select tool ----------
function renderSelBar(): void {
  const picked = board.tool === "select" ? board.pickedStrokes : [];
  const bar = $("selBar");
  bar.hidden = picked.length === 0;
  if (!picked.length) return;
  $("selCount").textContent = `${picked.length} item${picked.length > 1 ? "s" : ""}`;
  const one = picked.length === 1 && picked[0].kind === "text" ? picked[0] : null;
  $("selEdit").hidden = !one;
  $("selNote").hidden = !one;
  $("selNote").classList.toggle("on", !!one?.note);
}

// ---------- toolbar ----------
function on(id: string, fn: () => void): void {
  $(id).addEventListener("click", (e) => {
    e.preventDefault();
    fn();
  });
}
for (const b of document.querySelectorAll<HTMLElement>("[data-tool]"))
  b.addEventListener("click", () => {
    const t = b.dataset.tool as Tool;
    if (board.tool === t && (t === "pen" || t === "hl")) openPop("sizePop", $("sizeBtn"));
    else if (board.tool === t && t === "shape") openPop("shapePop", b);
    else {
      selectTool(t);
      closePops();
      if (t === "text") toast("Circle what you wrote. Tap a text to edit it.");
      else if (t === "select") toast("Circle or tap things to pick them. Drag to move, the corner dot to resize.");
      else if (t === "type") toast("Tap where the text goes, then type. Tap a text to change it.");
    }
  });
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-color],[data-pcolor],[data-psize],[data-shape]");
  if (!el) return;
  if (el.dataset.color) setColor(el.dataset.color);
  else if (el.dataset.pcolor) {
    setColor(el.dataset.pcolor);
    closePops();
  } else if (el.dataset.psize) setWidth(Number(el.dataset.psize));
  else if (el.dataset.shape) {
    board.shape = el.dataset.shape as ShapeKind;
    selectTool("shape");
    closePops();
  }
});
on("paletteBtn", () => openPop("palettePop", $("paletteBtn")));
on("sizeBtn", () => {
  renderSizePop();
  openPop("sizePop", $("sizeBtn"));
});
$("sizeRange").addEventListener("input", () => setWidth(Number($<HTMLInputElement>("sizeRange").value)));
$("customColor").addEventListener("change", () => {
  setColor(($<HTMLInputElement>("customColor").value || "#7c3aed").toLowerCase());
  closePops();
});
on("typeSmaller", () => stepTypeSize(-1));
on("typeBigger", () => stepTypeSize(1));
on("typeNote", () => {
  if (!typing) return;
  typing.note = !typing.note;
  styleType();
});
on("typeDone", () => commitType());
on("selColor", () => openPop("palettePop", $("selColor")));
on("selEdit", () => {
  const s = board.pickedStrokes[0];
  if (s?.kind !== "text") return;
  selectTool("type");
  openType(s.pts[0], s.pts[1], s);
});
on("selNote", () => {
  const s = board.pickedStrokes[0];
  if (s?.kind !== "text") return;
  const next: Stroke = { ...s, id: randomToken(12) };
  if (s.note) delete next.note;
  else next.note = true;
  board.replace([s], [next]);
  board.pickIds([next.id]);
});
on("selDup", () => board.duplicatePicked());
on("selDel", () => board.deletePicked());
on("selDone", () => board.clearPick());
on("textCancel", () => closeText());
on("textApply", () => applyText());
on("undo", () => board.undo());
on("redo", () => board.redo());
on("gridBtn", () => {
  board.background = board.background === "grid" ? "blank" : "grid";
  board.invalidate();
  savePrefs();
});
on("handBtn", () => { board.fingerDraws = !board.fingerDraws; savePrefs(); toast(board.fingerDraws ? "Fingers now draw" : "Fingers pan & zoom; Pencil draws"); });
on("fitBtn", () => { board.fit(); renderTools(); });
on("finish", () => finish());
on("finishNext", () => {
  $("menu").classList.remove("show");
  if (session && finish()) finishNext = true;
});
on("newHere", () => requestDrawing());
function finish(): boolean {
  if (!session || finishing) return false;
  if (textEdit) closeText();
  commitType();
  if (!sendSnapshot("DRAWING_FINISH")) {
    toast("Not connected — your ink is safe on this iPad. Press Finish again once connected.", true);
    return false;
  }
  finishing = true;
  renderTools();
  window.setTimeout(() => { if (finishing) { finishing = false; finishNext = false; renderTools(); } }, 15000);
  return true;
}
on("moreBtn", () => { closePops(); $("menu").classList.toggle("show"); });
document.addEventListener("pointerdown", (e) => {
  const t = e.target as HTMLElement;
  const menu = $("menu");
  if (menu.classList.contains("show") && !menu.contains(t) && !$("moreBtn").contains(t)) menu.classList.remove("show");
  if (!t.closest(".pop") && !t.closest("#paletteBtn,#sizeBtn,#shapeTool,#selColor,[data-tool],.chip")) closePops();
});
on("clearBtn", () => {
  $("menu").classList.remove("show");
  if (session && board.strokeCount && confirm("Clear the whole drawing? (You can undo this.)")) board.clear();
});
on("cancelBtn", () => {
  $("menu").classList.remove("show");
  if (!session) return;
  const msg = session.mode === "new" ? "Cancel this drawing? Its placeholder is removed from the note." : "Discard your changes to this drawing?";
  if (!confirm(msg)) return;
  if (!conn.send({ type: "DRAWING_CANCEL", sessionId: session.sessionId })) toast("Not connected — try again once connected.", true);
});
on("exportGrid", () => {
  if (!session) return;
  session.doc.exportGrid = !session.doc.exportGrid;
  sendSnapshot("DRAWING_SAVE");
  persist();
  renderTools();
});
on("unpairBtn", () => {
  $("menu").classList.remove("show");
  if (!confirm("Forget this computer? You'll need to pair again (unsaved ink stays on this iPad).")) return;
  store.setCreds(null);
  conn.stop();
  showPair();
  renderStatus();
});
// Keyboard shortcuts (iPad with keyboard, or desktop testing)
document.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (e.key === "Escape") {
    closePops();
    if (textEdit) closeText();
    else if (typing) cancelType();
    else board.clearPick();
    return;
  }
  if (typing && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); commitType(); return; }
  if (tag === "INPUT" || tag === "TEXTAREA") return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) board.redo(); else board.undo(); }
  else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); board.redo(); }
  else if (mod && e.key.toLowerCase() === "a" && session) { e.preventDefault(); selectTool("select"); board.pickAll(); }
  else if (mod && e.key.toLowerCase() === "d" && board.tool === "select") { e.preventDefault(); board.duplicatePicked(); }
  else if (mod) return;
  else if ((e.key === "Delete" || e.key === "Backspace") && board.tool === "select") { e.preventDefault(); board.deletePicked(); }
  else if (e.key === "v") selectTool("select");
  else if (e.key === "e") selectTool("eraser");
  else if (e.key === "p") selectTool("pen");
  else if (e.key === "h") selectTool("hl");
  else if (e.key === "s") selectTool("shape");
  else if (e.key === "t") selectTool("type");
  else if (e.key === "r" && canRecognize) selectTool("text");
});

// ---------- pairing ----------
let pairPoll = 0;
function showPair(message?: string): void {
  $("pair").hidden = false;
  $("pairMsg").textContent = message ?? "";
  $("pairCode").hidden = true;
  $<HTMLButtonElement>("pairBtn").disabled = false;
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
  $("homeTip").hidden = standalone;
}
function hidePair(): void {
  $("pair").hidden = true;
  window.clearInterval(pairPoll);
}
async function startPairing(): Promise<void> {
  const name = $<HTMLInputElement>("deviceName").value.trim() || "iPad";
  $<HTMLButtonElement>("pairBtn").disabled = true;
  $("pairMsg").textContent = "";
  let r;
  try {
    r = await requestPairing(name);
  } catch {
    $("pairMsg").textContent = "Can't reach Obsidian. Is the computer on the same Wi-Fi and is InkBridge's server running?";
    $<HTMLButtonElement>("pairBtn").disabled = false;
    return;
  }
  if (r.type !== "PAIR_PENDING") {
    const why: Record<string, string> = {
      closed: "Pairing is closed. In Obsidian run “InkBridge: Pair new device” (or Settings → InkBridge → Pair new device), then try again.",
      busy: "Too many pairing requests waiting. Answer them in Obsidian first.",
      rate_limited: "Too many attempts — wait a minute.",
    };
    $("pairMsg").textContent = why[r.reason] ?? "Pairing was refused.";
    $<HTMLButtonElement>("pairBtn").disabled = false;
    return;
  }
  $("pairCode").hidden = false;
  $("pairCodeValue").textContent = r.code.replace(/(\d{3})(\d{3})/, "$1 $2");
  const { requestId, pollSecret } = r;
  window.clearInterval(pairPoll);
  pairPoll = window.setInterval(() => void (async () => {
    let st;
    try {
      st = await pollPairing(requestId, pollSecret);
    } catch {
      return;
    }
    if (st.type === "PAIR_PENDING") return;
    window.clearInterval(pairPoll);
    if (st.type === "PAIR_APPROVED") {
      store.setCreds({ deviceId: st.deviceId, token: st.token, name: st.deviceName });
      // Ask the browser to keep our storage (only honoured in a secure context, best effort).
      void navigator.storage?.persist?.().catch(() => undefined);
      $("pairCode").hidden = true;
      $("pairMsg").textContent = "Paired ✓ Connecting…";
      conn.start();
    } else {
      $("pairCode").hidden = true;
      $("pairMsg").textContent = st.reason === "rejected" ? "Obsidian declined the request." : "The request expired. Try again.";
      $<HTMLButtonElement>("pairBtn").disabled = false;
    }
  })(), 1000);
}
on("pairBtn", () => void startPairing());

// ---------- boot ----------
selectTool(prefs.tool, false); // after every table above exists
$<HTMLInputElement>("deviceName").value = "iPad"; // a suggestion; the name can be edited before pairing
if (session) {
  board.load(session.doc);
  board.enabled = true; // keep drawing offline; it syncs on reconnect
}
if (store.creds()) {
  hidePair();
  conn.start();
} else showPair();
renderAll();
window.setInterval(() => renderStatus(), 2000);
if (window.isSecureContext && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
