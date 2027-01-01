import { applyOps, cleanLabel, DEFAULT_FONT, FONT_IDS, isFontId, NOTE_COLOR_IDS, type FontId, type InkDrawing, type NoteColor, type Stroke, type StrokeOp } from "../../shared/drawing";
import type { DrawingDefaults, NoteInfo, RecognizedLine, ServerMessage, SessionInfo } from "../../shared/protocol";
import { FONTS } from "../../shared/fonts";
import { NOTE_COLORS } from "../../shared/render";
import { getSymbol } from "../../shared/symbols";
import { getTemplate, instantiate } from "../../shared/symbols/templates";
import { nextDesignator } from "../../shared/symbols/wiring";
import { Board, type Placing, type Selection } from "./canvas/board";
import { MathSheet } from "./ui/math-sheet";
import { Connection, pollPairing, requestPairing, type ConnState } from "./connection/client";
import { randomToken, store, TOOLS, type InkTool, type LocalSession, type Prefs, type ShapeKind, type Tool, type ToolStyle } from "./connection/store";
import { ensureFont, preloadFonts } from "./fonts";
import { mostCommonColor, recognitionStrokes } from "./ui/ink";
import { Library, type Shelf } from "./ui/library";
import { make } from "./ui/dom";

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
let canMath = false;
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
if (!saved?.styles && saved) prefs.styles!.pen = { color: prefs.color, width: prefs.width }; // older prefs (defaults where they had none)
// The text and maths tools need Obsidian's answer first; "type" was a tool in 0.3.
if (prefs.tool === "text" || prefs.tool === "math") prefs.tool = "pen";
if (!TOOLS.includes(prefs.tool)) prefs.tool = "select";
const style = (t: InkTool): ToolStyle => prefs.styles![t] ?? DEFAULT_STYLES[t];

// ---------- board ----------
const board = new Board($("board"), {
  onOp: (ops) => localOp(ops),
  onHistory: () => renderTools(),
  onPenSeen: () => renderTools(),
  onSelect: (sel) => (board.tool === "math" ? math.circled(sel) : onSelect(sel)),
  onTapItem: (s) => (s.kind === "math" ? math.edit(s) : openTextEdit(s)),
  onEdit: (s) => editItem(s),
  onPick: () => renderSelBar(),
  onPlace: (x, y, what) => place(x, y, what),
  ghostOf: (x, y, what) => ("template" in what ? templateStrokes(what.template, x, y) ?? [] : []),
});
Object.assign(board, { fingerDraws: prefs.fingerDraws, background: prefs.background, shape: prefs.shape, wireArrow: prefs.wireArrow ?? 0 });

// ---------- symbol library ----------
const SHELVES: Shelf[] = ["recent", "templates", "analog", "digital", "embedded", "electrical", "power", "network", "system"];
const library = new Library({
  board,
  state: {
    shelf: (SHELVES as string[]).includes(prefs.libShelf ?? "") ? (prefs.libShelf as Shelf) : "analog",
    std: prefs.libStd === "IEC" || prefs.libStd === "ANSI" ? prefs.libStd : "",
    recent: (prefs.recentSymbols ?? []).filter((id) => !!getSymbol(id)),
  },
  onChange: () => savePrefs(),
  onArm: (what, name) => {
    if (what) {
      if (textEdit) closeText();
      math.close();
      toast(`Tap the page to place: ${name}`);
    }
  },
});

// ---------- maths (∑ tool) ----------
const math = new MathSheet({
  board,
  send: (m) => conn.send(m),
  connected: () => conn.state === "connected",
  session: () => session,
  toast: (t, e) => toast(t, e),
  copy: (text) => copyText(text),
  closeOthers: () => {
    closePops();
    if (textEdit) closeText();
    if (labelling) closeLabel();
  },
});

/** Copy text: the system clipboard where the page may use it, else select it to copy by hand. */
function copyText(text: string): void {
  if (window.isSecureContext && navigator.clipboard) {
    void navigator.clipboard.writeText(text).then(() => toast("LaTeX copied"), () => selectForCopy());
    return;
  }
  selectForCopy();
}
function selectForCopy(): void {
  const el = $<HTMLTextAreaElement>("mathInput");
  el.focus();
  el.select();
  toast("LaTeX selected — tap Copy");
}

/** Symbols and wires take the shape tool's colour and thickness. */
const partStyle = () => ({ color: style("shape").color as Stroke["color"], width: style("shape").width });

function templateStrokes(id: string, x: number, y: number): Stroke[] | null {
  const t = getTemplate(id);
  return t ? instantiate(t, x, y, { id: () => randomToken(12), now: Date.now(), ...partStyle() }) : null;
}

/**
 * Template designators that are already used in the drawing move on to the next free number.
 * Every part with the same designator (a relay coil and its contacts) keeps sharing the new one.
 */
function renumber(added: Stroke[], existing: Stroke[]): void {
  const used = new Set(existing.filter((s) => s.kind === "symbol" && s.label).map((s) => s.label!));
  // Numbers the template itself uses count as taken too, so a moved part never lands on one of them.
  const pool = [...existing, ...added];
  const map = new Map<string, string>();
  for (const s of added) {
    const old = s.kind === "symbol" ? s.label : undefined;
    const m = old ? /^([A-Z]+)\d+$/.exec(old) : null;
    if (!old || !m) continue;
    let next = map.get(old);
    if (!next) {
      next = used.has(old) ? nextDesignator(m[1], pool) : old;
      map.set(old, next);
    }
    s.label = next;
  }
}

/** A library symbol or template was put down on the page. */
function place(x: number, y: number, what: Placing): void {
  library.disarm();
  board.placing = null;
  hideToast(); // "Tap the page to place…" is done
  if (!session) return;
  if ("note" in what) {
    openNoteNew(x, y, what.note);
    return;
  }
  const existing = session.doc.strokes;
  let add: Stroke[];
  if ("sym" in what) {
    const def = getSymbol(what.sym);
    if (!def) return;
    const s: Stroke = { id: randomToken(12), t: Date.now(), pen: false, kind: "symbol", sym: def.id, pts: [x, y, 0], ...partStyle() };
    if (def.prefix) s.label = nextDesignator(def.prefix, existing);
    add = [s];
    library.remember(def.id);
  } else {
    add = templateStrokes(what.template, x, y) ?? [];
    renumber(add, existing);
  }
  if (!add.length) return;
  selectTool("select");
  board.add(add);
  board.pickIds(add.map((s) => s.id));
  toast("sym" in what ? "Placed. Rotate, flip or label it from the bar at the top; drag to move." : "Template placed — every part can be moved and edited.");
}

// ---------- connection ----------
const events = { state: (s: ConnState, detail?: string) => onConnState(s, detail), message: (m: ServerMessage) => onMessage(m) };
// In Obsidian's own drawing view the plugin is the window around the page; on the iPad it is a server.
const conn = new Connection(() => store.creds(), events);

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
      canMath = !!m.features?.math;
      if ((!canRecognize && board.tool === "text") || (!canMath && board.tool === "math")) selectTool("pen", false);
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
    case "DRAWING_DETACHED":
      if (session && m.sessionId === session.sessionId) setPaused(m.detached);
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
        // a discarded empty drawing explains itself; "cancelled" would sound like lost work
        // finished with a detail: saved, but not in a note (it was taken out while drawing)
        toast(m.reason === "cancelled" && m.detail ? m.detail : m.detail ? `${msg} — ${m.detail}` : msg);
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
    case "MATH":
    case "MATH_INSERTED":
      math.onMessage(m);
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
        setPaused(!!remote.detached, false);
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
  session = { sessionId: info.sessionId, drawingId: info.drawingId, mode: info.mode, note: info.note, doc: info.doc, seq: info.seq, acked: info.seq, outbox: [], ...(info.detached ? { detached: true } : {}) };
  finishing = false;
  requesting = false;
  closeText();
  math.close();
  closeLabel();
  persist();
  board.load(session.doc);
  board.enabled = !session.detached;
  conn.send({ type: info.mode === "edit" ? "DRAWING_LOADED" : "DRAWING_STARTED", sessionId: info.sessionId });
  if (announce) toast(info.mode === "edit" ? `Editing drawing in ${info.note?.name ?? "note"}` : `Write now → ${info.note?.name ?? "note"}`);
  renderAll();
}

/**
 * Obsidian pauses the drawing when its embed is deleted from the note, and resumes it when the embed is
 * back (undo). While paused nothing can change the drawing here; Finish keeps it as an unplaced drawing.
 */
function setPaused(paused: boolean, say = true): void {
  if (!session || !!session.detached === paused) return;
  if (paused) session.detached = true;
  else delete session.detached;
  board.enabled = !paused;
  if (paused) {
    closeText();
    math.close();
    closeLabel();
  } else sendSnapshot("DRAWING_SAVE"); // anything Obsidian refused while paused reaches it now
  persist();
  renderAll();
  if (say) toast(paused ? "Paused: the drawing was taken out of the note in Obsidian" : "Back in the note — keep drawing");
}

function endLocal(): void {
  session = null;
  finishing = false;
  closeText();
  math.close();
  closeLabel();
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

function sendSnapshot(type: "DRAWING_SAVE" | "DRAWING_FINISH", removeEmpty = false): boolean {
  if (!session) return false;
  const base = { sessionId: session.sessionId, seq: session.seq, doc: session.doc };
  const ok = conn.send(type === "DRAWING_FINISH" && removeEmpty ? { type, ...base, removeEmpty } : { type, ...base });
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
  if ((t === "text" && !canRecognize) || (t === "math" && !canMath)) t = "pen";
  if (board.tool === "text" && t !== "text" && textEdit && !textEdit.editing) closeText();
  if (board.tool === "math" && t !== "math") math.close();
  if (t !== "select") board.clearPick();
  if (board.placing) library.disarm();
  board.tool = t;
  if (isInkTool(t)) Object.assign(board, style(t));
  else if (t === "wire") Object.assign(board, style("shape"));
  board.updateCursor();
  if (save) savePrefs();
  else renderTools();
}

/** The ink tool whose colour/width the palette and size controls change. */
function inkTool(): InkTool {
  return isInkTool(board.tool) ? board.tool : board.tool === "wire" ? "shape" : "pen";
}

/** Select and wire keep their tool when a colour or size is picked; the others switch to the pen. */
const keepsTool = (t: Tool) => t === "select" || t === "wire";

function setColor(c: string): void {
  const t = inkTool();
  prefs.styles![t] = { ...style(t), color: c };
  prefs.recent = [c, ...(prefs.recent ?? []).filter((x) => x !== c)].slice(0, 4);
  if (board.tool === "select" && board.pickedStrokes.length) board.recolorPicked(c);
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
  const paused = !!session?.detached;
  banner.hidden = !((offline && session) || paused);
  banner.classList.toggle("paused", paused);
  banner.textContent = paused ? "Paused — this drawing was taken out of the note in Obsidian. Undo there to keep drawing, or Finish to keep it as an unplaced drawing." : unsynced > 0 ? `Offline — ${unsynced} change${unsynced > 1 ? "s" : ""} kept on this iPad, will sync on reconnect` : "Offline — your ink is kept on this iPad";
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

/** Sticky-note paper swatch. */
function paperSwatch(id: NoteColor): HTMLButtonElement {
  const b = make("button");
  b.className = "swatch paper";
  b.dataset.paper = id;
  b.title = `${NOTE_COLORS[id].name} note`;
  b.setAttribute("aria-label", b.title);
  const i = make("i");
  i.style.background = NOTE_COLORS[id].fill;
  i.style.borderColor = NOTE_COLORS[id].edge;
  b.append(i);
  return b;
}

/** Colour swatch button. Built with the DOM: the page's CSP rejects inline style attributes. */
function swatch(c: string, data: Record<string, string>, label: string): HTMLButtonElement {
  const b = make("button");
  b.className = "swatch";
  b.title = label;
  b.setAttribute("aria-label", label);
  Object.assign(b.dataset, data);
  const i = make("i");
  if (c === "auto") i.className = "auto";
  else i.style.background = c;
  b.append(i);
  return b;
}

function renderTools(): void {
  for (const b of document.querySelectorAll<HTMLElement>("[data-tool]")) b.classList.toggle("on", b.dataset.tool === board.tool);
  $("textTool").hidden = !canRecognize;
  $("mathTool").hidden = !canMath;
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
  $<HTMLButtonElement>("undo").disabled = !session || !!session.detached || !board.canUndo;
  $<HTMLButtonElement>("redo").disabled = !session || !!session.detached || !board.canRedo;
  $("gridBtn").classList.toggle("on", board.background === "grid");
  $("handBtn").classList.toggle("on", board.fingerDraws);
  $("handBtn").title = board.fingerDraws ? "Fingers draw (tap to make fingers pan/zoom)" : "Fingers pan & zoom (tap to let fingers draw)";
  const fin = $<HTMLButtonElement>("finish");
  fin.disabled = !session || finishing;
  fin.textContent = finishing ? "Saving…" : "Finish";
  $("exportGrid").classList.toggle("on", !!session?.doc.exportGrid);
  $("libBtn").classList.toggle("on", library.open);
  for (const b of document.querySelectorAll<HTMLElement>("[data-arrow]")) b.classList.toggle("on", Number(b.dataset.arrow) === board.wireArrow);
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
  const key = [innerWidth, library.open, $("textTool").hidden, $("mathTool").hidden, $("recent").dataset.list ?? "", $("finish").textContent].join("|");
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
function hideToast(): void {
  window.clearTimeout(toastTimer);
  $("toast").className = "toast";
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
  const lib = library.opts.state;
  Object.assign(prefs, {
    tool: board.tool, color: st.color, width: st.width, fingerDraws: board.fingerDraws, background: board.background, shape: board.shape,
    wireArrow: board.wireArrow, library: library.open, libShelf: lib.shelf, libStd: lib.std, recentSymbols: lib.recent,
  });
  store.setPrefs(prefs);
  renderTools();
}

// ---------- popovers ----------
const POPS = ["palettePop", "sizePop", "shapePop", "altPop", "wirePop"];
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
      const b = make("button");
      b.dataset.psize = String(w);
      b.setAttribute("aria-label", `Thickness ${w}`);
      const i = make("i");
      i.style.height = `${Math.max(1, Math.min(18, w * (t === "hl" ? 0.8 : 2)))}px`;
      b.append(i);
      return b;
    }));
  }
  for (const b of presets.querySelectorAll<HTMLElement>("[data-psize]")) b.classList.toggle("on", Number(b.dataset.psize) === st.width);
}

$("paletteGrid").replaceChildren(...PALETTE.map((p) => swatch(p.c, { pcolor: p.c }, p.name)));

// ---------- handwriting -> text, text and sticky-note editing ----------
interface TextEdit {
  requestId: number;
  remove: Stroke[];
  editing: boolean;
  /** A sticky note: paper colour and card width. */
  note: boolean;
  fill: NoteColor;
  nw?: number;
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
    requestId, remove: sel.strokes, editing: false, note: false, fill: "yellow", x: sel.box.x, baseline: sel.box.y + sel.box.h * 0.75, t: Math.min(...sel.strokes.map((s) => s.t)),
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
      const b = make("button");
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
    const b = make("button");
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
  if (s.kind !== "text") return;
  math.close();
  textEdit = {
    requestId: -1, remove: [s], editing: true, note: !!s.note, fill: s.fill ?? "yellow", nw: s.nw, x: s.pts[0], baseline: s.pts[1], t: s.t, color: s.color,
    font: s.font ?? DEFAULT_FONT, size: s.size ?? 24, lines: [], chosen: [], manual: true, timer: 0,
  };
  openSheet(s.note ? "Edit sticky note" : "Edit text", s.note ? "Change the words, colour, font or size." : "Change the words, font or size.");
  textInput.disabled = false;
  textInput.value = s.text ?? "";
  renderChips();
  syncTextControls();
  updatePreview();
  textInput.focus();
}

/** A sticky note from the library was put down: write it. Its card's top-left is at (x, y). */
function openNoteNew(x: number, y: number, fill: NoteColor): void {
  if (textEdit) closeText();
  math.close();
  const size = 22, pad = Math.max(6, size * 0.45);
  textEdit = {
    requestId: -1, remove: [], editing: false, note: true, fill, nw: 200, x: x + pad, baseline: y + pad + size * 0.95, t: Date.now(), color: "auto",
    font: prefs.font ?? DEFAULT_FONT, size, lines: [], chosen: [], manual: true, timer: 0,
  };
  openSheet("New sticky note", "Write your note. Pick its colour, font and size here.");
  textInput.disabled = false;
  textInput.value = "";
  syncTextControls();
  updatePreview();
  textInput.focus();
}

function buildTextStroke(): Stroke | null {
  const te = textEdit;
  const text = textInput.value.replace(/\s+$/g, "").replace(/^\n+/, "");
  if (!te || !text.trim()) return null;
  const s: Stroke = { id: randomToken(12), t: te.t, color: te.color, width: 1, pen: false, kind: "text", text, font: te.font, size: te.size, pts: [Math.round(te.x * 100) / 100, Math.round(te.baseline * 100) / 100, 0] };
  if (te.note) {
    s.note = true;
    if (te.fill !== "yellow") s.fill = te.fill;
    if (te.nw !== undefined) s.nw = te.nw;
  }
  return s;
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
  $("notePaper").hidden = !te.note;
  for (const b of document.querySelectorAll<HTMLElement>("[data-paper]")) b.classList.toggle("on", b.dataset.paper === te.fill);
  textInput.placeholder = te.note ? "Write your note…" : "";
  $("textApply").textContent = te.note ? (te.editing ? "Update note" : "Add note") : te.editing ? "Update text" : "Replace with text";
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
  if (te.remove.length) board.replace(te.remove, [s]);
  else board.add([s]);
  closeText();
  if (te.note && !te.editing) {
    // A new note is picked right away, so it can be moved or widened.
    selectTool("select");
    board.pickIds([s.id]);
  } else if (board.tool === "select") board.pickIds([s.id]);
  savePrefs();
  toast(te.note ? (te.editing ? "Note updated" : "Note added — drag it to move, side handles make it wider") : te.editing ? "Text updated" : "Handwriting replaced with text — Undo brings it back");
}

$("notePaper").replaceChildren(...NOTE_COLOR_IDS.map((id) => {
  const b = paperSwatch(id);
  b.addEventListener("click", () => {
    if (!textEdit) return;
    textEdit.fill = id;
    syncTextControls();
    updatePreview();
  });
  return b;
}));

$("fontChoices").replaceChildren(...FONT_IDS.map((id) => {
  const b = make("button");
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

// ---------- select tool ----------
/** What the selection bar calls the picked items. */
function describe(picked: Stroke[]): string {
  if (picked.length === 1) {
    const s = picked[0];
    if (s.kind === "symbol") return getSymbol(s.sym)?.name ?? "Symbol";
    if (s.kind === "math") return "Equation";
    if (s.kind === "text") return s.note ? "Sticky note" : "Text";
    if (s.kind === "wire") return "Wire";
    if (s.kind === "shape") return "Shape";
    if (s.kind === "hl") return "Highlight";
    return "Ink stroke";
  }
  const kinds = new Set(picked.map((s) => (s.kind === "hl" || s.kind === "shape" || !s.kind ? "ink" : s.kind)));
  if (kinds.size === 1 && kinds.has("ink")) return `${picked.length} ink strokes`;
  return `${picked.length} items`;
}

function renderSelBar(): void {
  const picked = board.tool === "select" ? board.pickedStrokes : [];
  const bar = $("selBar");
  bar.hidden = picked.length === 0;
  if (!picked.length) return;
  $("selCount").textContent = describe(picked);
  const one = picked.length === 1 ? picked[0] : null;
  $("selEdit").hidden = !(one && isEditableItem(one));
  $("selEdit").textContent = one?.kind === "symbol" ? "Label…" : "Edit…";
  const notes = picked.filter((s) => s.kind === "text" && s.note);
  $("selPaper").hidden = notes.length === 0;
  for (const b of $("selPaper").querySelectorAll<HTMLElement>("[data-spaper]")) b.classList.toggle("on", notes.length > 0 && notes.every((n) => (n.fill ?? "yellow") === b.dataset.spaper));
  const turns = picked.some((s) => s.kind === "symbol" || s.kind === "wire" || !s.kind || s.kind === "hl" || s.kind === "shape");
  $("selRotate").hidden = !turns;
  $("selFlip").hidden = !turns;
  $("selFront").hidden = !(picked.length < board.strokeCount && picked.some((s) => s.kind === "text" || s.kind === "math" || s.kind === "symbol"));
}

const isEditableItem = (s: Stroke) => s.kind === "text" || s.kind === "math" || s.kind === "symbol";

/** Open the editor that fits: text and notes in the text sheet, equations in the maths sheet, symbols' label. */
function editItem(s: Stroke): void {
  if (s.kind === "text") openTextEdit(s);
  else if (s.kind === "math") math.edit(s);
  else if (s.kind === "symbol") openLabel(s);
}

$("selPaper").replaceChildren(...NOTE_COLOR_IDS.map((id) => {
  const b = paperSwatch(id);
  b.dataset.spaper = id;
  delete b.dataset.paper;
  b.addEventListener("click", () => {
    board.repaperPicked(id);
  });
  return b;
}));

// ---------- symbol label ----------
let labelling: Stroke | null = null;
function openLabel(s: Stroke): void {
  if (s.kind !== "symbol") return;
  closePops();
  const def = getSymbol(s.sym);
  labelling = s;
  $("symTitle").textContent = def?.name ?? "Symbol";
  $("symKind").textContent = def ? `${def.cat === "system" || def.cat === "network" ? "" : def.std ? `${def.std} · ` : ""}${def.group}` : (s.sym ?? "");
  const lab = $<HTMLInputElement>("symLabel"), val = $<HTMLInputElement>("symValue");
  lab.value = s.label ?? "";
  val.value = s.value ?? "";
  lab.placeholder = def?.prefix ? `${def.prefix}1` : "";
  val.placeholder = def?.inner !== undefined && def.inner ? def.inner : (def && VALUE_HINT[def.cat]) || "";
  $("symSheet").hidden = false;
  (def?.inner !== undefined ? val : lab).focus();
}
/** An example value per category, so a router is not offered "10 kΩ". */
const VALUE_HINT: Record<string, string> = {
  analog: "10 kΩ", digital: "74HC00", embedded: "3.3 V", electrical: "400 V", power: "24 V", network: "Gateway", system: "Controller",
};
function closeLabel(): void {
  labelling = null;
  $("symSheet").hidden = true;
  for (const id of ["symLabel", "symValue"]) $(id).blur();
}
function applyLabel(): void {
  const s = labelling;
  if (!s) return;
  const next: Stroke = { ...s };
  const label = cleanLabel($<HTMLInputElement>("symLabel").value), value = cleanLabel($<HTMLInputElement>("symValue").value);
  if (label) next.label = label;
  else delete next.label;
  if (value) next.value = value;
  else delete next.value;
  closeLabel();
  if (next.label !== s.label || next.value !== s.value) board.updateStroke(next);
}
for (const id of ["symLabel", "symValue"])
  $(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); applyLabel(); }
  });

// ---------- toolbar ----------
function on(id: string, fn: () => unknown): void {
  $(id).addEventListener("click", (e) => {
    e.preventDefault();
    void fn();
  });
}
for (const b of document.querySelectorAll<HTMLElement>("[data-tool]"))
  b.addEventListener("click", () => {
    const t = b.dataset.tool as Tool;
    if (board.tool === t && (t === "pen" || t === "hl")) openPop("sizePop", $("sizeBtn"));
    else if (board.tool === t && t === "shape") openPop("shapePop", b);
    else if (board.tool === t && t === "wire") openPop("wirePop", b);
    else {
      selectTool(t);
      closePops();
      if (t === "text") toast("Circle what you wrote. Tap a text to edit it.");
      else if (t === "math") toast("Circle a handwritten equation to get LaTeX. Tap an equation to edit it.");
      else if (t === "select") toast("Tap or circle things to pick them. Drag to move; handles resize and turn. Double-tap to edit.");
      else if (t === "wire") toast("Drag from one pin to another. Tap the wire button again for arrowheads.");
    }
  });
document.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>("[data-color],[data-pcolor],[data-psize],[data-shape],[data-arrow]");
  if (!el) return;
  if (el.dataset.arrow) {
    const a = Number(el.dataset.arrow);
    board.wireArrow = a === 1 || a === 3 ? a : 0;
    selectTool("wire");
    closePops();
  } else if (el.dataset.color) setColor(el.dataset.color);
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
on("selColor", () => openPop("palettePop", $("selColor")));
on("selEdit", () => {
  const s = board.pickedStrokes[0];
  if (s && board.pickedStrokes.length === 1) editItem(s);
});
on("selRotate", () => board.rotatePicked());
on("selFlip", () => board.flipPicked());
on("selFront", () => board.raisePicked());
on("symCancel", () => closeLabel());
on("symApply", () => applyLabel());
function toggleLibrary(open = !library.open): void {
  $("menu").classList.remove("show");
  library.setOpen(open);
  savePrefs();
  fitBar(true);
}
on("libBtn", () => toggleLibrary());
on("libClose", () => toggleLibrary(false));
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
  finish(true);
});
on("newHere", () => requestDrawing());
/** next: start a new drawing once this one is saved. */
function finish(next = false): void {
  if (!session || finishing) return;
  if (textEdit) closeText();
  math.close();
  if (session.mode === "edit" && session.doc.strokes.length === 0) {
    // A saved drawing that is now empty (e.g. its equation went to the note): ask before it leaves the note.
    const id = session.sessionId;
    void ask("This drawing is empty now. Remove it from the note? Its files are deleted as set in Obsidian's “Deleted files” setting.", "Remove drawing", true).then((yes) => {
      if (yes && session?.sessionId === id && !finishing) sendFinish(next, true);
    });
    return;
  }
  sendFinish(next, false);
}
function sendFinish(next: boolean, removeEmpty: boolean): void {
  if (!sendSnapshot("DRAWING_FINISH", removeEmpty)) {
    toast("Not connected — your ink is safe on this iPad. Press Finish again once connected.", true);
    return;
  }
  finishNext = next;
  finishing = true;
  renderTools();
  window.setTimeout(() => { if (finishing) { finishing = false; finishNext = false; renderTools(); } }, 15000);
}
on("moreBtn", () => { closePops(); $("menu").classList.toggle("show"); });
document.addEventListener("pointerdown", (e) => {
  const t = e.target as HTMLElement;
  const menu = $("menu");
  if (menu.classList.contains("show") && !menu.contains(t) && !$("moreBtn").contains(t)) menu.classList.remove("show");
  if (!t.closest(".pop") && !t.closest("#paletteBtn,#sizeBtn,#shapeTool,#wireTool,#selColor,[data-tool],.chip")) closePops();
});
// ---------- confirm (the app's own dialog; Safari's confirm() blocks the page and looks foreign) ----------
let confirmDone: ((ok: boolean) => void) | null = null;
function ask(text: string, yes: string, danger = false): Promise<boolean> {
  confirmDone?.(false);
  $("confirmText").textContent = text;
  const y = $("confirmYes");
  y.textContent = yes;
  y.classList.toggle("danger", danger);
  $("confirmSheet").hidden = false;
  y.focus();
  return new Promise((resolve) => {
    confirmDone = (ok) => {
      confirmDone = null;
      $("confirmSheet").hidden = true;
      resolve(ok);
    };
  });
}
on("confirmYes", () => confirmDone?.(true));
on("confirmNo", () => confirmDone?.(false));

on("clearBtn", async () => {
  $("menu").classList.remove("show");
  if (!session || !board.strokeCount) return;
  if (await ask("Clear the whole drawing? You can undo this.", "Clear", true)) board.clear();
});
on("cancelBtn", async () => {
  $("menu").classList.remove("show");
  if (!session) return;
  const id = session.sessionId;
  const msg = session.mode === "new" ? "Cancel this drawing? Its placeholder is removed from the note." : "Discard your changes to this drawing?";
  if (!(await ask(msg, session.mode === "new" ? "Cancel drawing" : "Discard", true))) return;
  if (session?.sessionId !== id) return; // it ended while the question was open
  if (!conn.send({ type: "DRAWING_CANCEL", sessionId: id })) toast("Not connected — try again once connected.", true);
});
on("exportGrid", () => {
  if (!session) return;
  session.doc.exportGrid = !session.doc.exportGrid;
  sendSnapshot("DRAWING_SAVE");
  persist();
  renderTools();
});
on("unpairBtn", async () => {
  $("menu").classList.remove("show");
  if (!(await ask("Forget this computer? You'll need to pair again. Unsaved ink stays on this iPad.", "Forget", true))) return;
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
    if (confirmDone) confirmDone(false);
    else if (labelling) closeLabel();
    else if (board.placing) library.disarm();
    else if (textEdit) closeText();
    else if (math.open) math.close();
    else board.clearPick();
    return;
  }
  if (textEdit && e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); applyText(); return; }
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
  else if (e.key === "w") selectTool("wire");
  else if (e.key === "l") toggleLibrary();
  else if (e.key === "m" && canMath) selectTool("math");
  else if ((e.key === "r" || e.key === "x") && board.tool === "select" && board.pickedStrokes.length && !$("selRotate").hidden) {
    if (e.key === "r") board.rotatePicked();
    else board.flipPicked();
  } else if (e.key === "Enter" && board.tool === "select" && board.pickedStrokes.length === 1 && isEditableItem(board.pickedStrokes[0])) {
    e.preventDefault();
    editItem(board.pickedStrokes[0]);
  } else if (e.key === "r" && canRecognize) selectTool("text");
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
if (prefs.library) library.setOpen(true);
$<HTMLInputElement>("deviceName").value = "iPad"; // a suggestion; the name can be edited before pairing
if (session) {
  board.load(session.doc);
  board.enabled = !session.detached; // keep drawing offline (it syncs on reconnect), unless Obsidian paused it
}
if (store.creds()) {
  hidePair();
  conn.start();
} else showPair();
renderAll();
window.setInterval(() => renderStatus(), 2000);
if (window.isSecureContext && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
