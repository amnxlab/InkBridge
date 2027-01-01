// End-to-end: real companion page in headless Edge/Chrome <-> real InkBridge server (PoC host).
// Pen input is synthesized through the DevTools protocol (pointerType "pen" with pressure).
// This verifies the software path; it is NOT a substitute for testing on an iPad with Apple Pencil.
//   node tests/e2e/companion.e2e.mjs [--browser PATH] [--keep]
import { spawn } from "child_process";
import { mkdtempSync, promises as fs, existsSync } from "fs";
import os from "os";
import path from "path";
import { handwrite } from "../fixtures/handwriting.ts";

const PORT = 18765, DBG = 9333;
// Real handwriting → LaTeX when the model files are here (folder with encoder_model.onnx etc.); else the "download first" path.
const MATH_MODEL = process.env.INKBRIDGE_MATH_MODEL && existsSync(path.join(process.env.INKBRIDGE_MATH_MODEL, "encoder_model.onnx")) ? process.env.INKBRIDGE_MATH_MODEL : "";
const tmp = mkdtempSync(path.join(os.tmpdir(), "inkbridge-e2e-"));
const vault = path.join(tmp, "vault");
const shots = path.resolve("docs/screenshots");
const browserPath = process.argv.includes("--browser") ? process.argv[process.argv.indexOf("--browser") + 1]
  : ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`); };

let serverLog = "";
let server;
function startServer() {
  server = spawn(process.execPath, ["dist/poc-server.cjs", "--auto-approve", "--port", String(PORT), "--vault", vault, "--store", path.join(tmp, "home"), ...(MATH_MODEL ? ["--math-model", MATH_MODEL] : [])], { stdio: ["pipe", "pipe", "pipe"] });
  const from = serverLog.length;
  server.stdout.on("data", (d) => (serverLog += d));
  server.stderr.on("data", (d) => (serverLog += d));
  return waitFor(() => serverLog.slice(from).includes("local:"), 60000, "server start");
}
async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(100); }
  throw new Error("timeout: " + what);
}

// ---- minimal CDP client ----
let ws, msgId = 0;
const pending = new Map();
async function cdpConnect() {
  const list = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json();
  const page = list.find((t) => t.type === "page");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  await new Promise((r) => (ws.onopen = r));
}
function cdp(method, params = {}) {
  const id = ++msgId;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((res, rej) => {
    const timer = setTimeout(() => { pending.delete(id); rej(new Error(method + ": no answer in 15 s")); }, 15000);
    pending.set(id, (m) => { clearTimeout(timer); if (m.error) rej(new Error(method + ": " + m.error.message)); else res(m.result); });
  });
}
async function js(expr) {
  const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + " " + (r.exceptionDetails.exception?.description ?? ""));
  return r.result.value;
}
async function pen(points, { pressure = 0.6 } = {}) {
  const [x0, y0] = points[0];
  await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", buttons: 1, clickCount: 1, pointerType: "pen", force: pressure });
  for (let i = 1; i < points.length; i++) {
    const p = pressure * (0.7 + 0.3 * Math.sin((i / points.length) * Math.PI));
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: points[i][0], y: points[i][1], button: "left", buttons: 1, pointerType: "pen", force: p });
  }
  const [x1, y1] = points[points.length - 1];
  await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", buttons: 0, clickCount: 1, pointerType: "pen", force: 0 });
}
function line(x0, y0, x1, y1, n = 14) {
  return Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
}
function rect(x, y, w, h) {
  return [...line(x, y, x + w, y), ...line(x + w, y, x + w, y + h).slice(1), ...line(x + w, y + h, x, y + h).slice(1), ...line(x, y + h, x, y).slice(1)];
}
async function shot(name) {
  const r = await cdp("Page.captureScreenshot", { format: "png" });
  await fs.mkdir(shots, { recursive: true });
  await fs.writeFile(path.join(shots, name), Buffer.from(r.data, "base64"));
}
const state = () => js(`({ status: document.getElementById('statusText').textContent, target: document.getElementById('target').textContent, idle: document.getElementById('idle').hidden, pair: document.getElementById('pair').hidden, finishDisabled: document.getElementById('finish').disabled, banner: document.getElementById('banner').hidden ? '' : document.getElementById('banner').textContent, toast: document.getElementById('toast').textContent, local: JSON.parse(localStorage.getItem('inkbridge.session') || 'null') })`);

async function files() {
  const dir = path.join(vault, "InkBridge");
  return existsSync(dir) ? (await fs.readdir(dir)).sort() : [];
}

let browser;
try {
  if (!browserPath) throw new Error("no Edge/Chrome found");
  await startServer();
  browser = spawn(browserPath, ["--headless=new", `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(tmp, "browser")}`, "--no-first-run", "--window-size=1180,820", "--force-device-scale-factor=2", `http://127.0.0.1:${PORT}/`], { stdio: "ignore" });
  await waitFor(async () => { try { await fetch(`http://127.0.0.1:${DBG}/json`); return true; } catch { return false; } }, 15000, "browser");
  await cdpConnect();
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 2, mobile: false });
  // Wi-Fi simulator: window.__wifi(false) drops every socket and blocks new ones until __wifi(true).
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const W = window.WebSocket; const all = new Set(); let up = true;
    window.WebSocket = class extends W { constructor(u, p) { if (!up) throw new Error('offline'); super(u, p); all.add(this); this.addEventListener('close', () => all.delete(this)); } };
    window.__wifi = (on) => { up = on; if (!on) for (const s of all) s.close(); }; })();` });
  await waitFor(() => js("location.origin !== 'null' && !!document.body").catch(() => false), 10000, "first load");
  // Settings saved by 0.3 (Type tool picked, its size and sticky toggle) must still load.
  await js("localStorage.setItem('inkbridge.prefs', JSON.stringify({ tool: 'type', typeSize: 28, typeNote: true }))");
  await cdp("Page.reload");
  await sleep(800);
  await waitFor(() => js("!!document.getElementById('pairBtn')").catch(() => false), 10000, "page load");
  check("settings from 0.3 with the removed Type tool open on Select", await js("document.querySelector('[data-tool=select]').classList.contains('on') && !document.querySelector('[data-tool=type]')"));

  // 1. First-time pairing
  let st = await state();
  check("unpaired companion shows the pairing screen", st.pair === false);
  await shot("01-pairing.png");
  await js("document.getElementById('pairBtn').click()");
  await waitFor(async () => (await state()).pair === true, 10000, "pairing");
  check("pairing approved in Obsidian (auto-approve) and creds stored", await js("!!JSON.parse(localStorage.getItem('inkbridge.device')).token"));

  // 2. Obsidian starts a drawing at the cursor (Ctrl+Alt+I)
  server.stdin.write("n\n");
  await waitFor(async () => (await state()).idle === true, 10000, "session start");
  st = await state();
  check("drawing session pinned to the target note", st.target.includes("sample_note.md"), st.target);
  check("connection status shows connected", st.status === "PoC vault", st.status);

  // 3. Draw a two-bit register with the "pen"
  await js("document.querySelector('[data-tool=pen]').click()"); // the settings check above left Select on
  const t0 = Date.now();
  await pen(rect(200, 200, 180, 120));
  await pen(rect(500, 200, 180, 120));
  await pen(line(140, 360, 740, 360, 40)); // clock line
  await pen(line(290, 320, 290, 360));
  await pen(line(590, 320, 590, 360));
  await pen(line(380, 260, 500, 260)); // Q0 -> D1
  await pen([[230, 240], [240, 230], [250, 240], [240, 280], [230, 280], [250, 280]]); // squiggle label
  const drawMs = Date.now() - t0;
  await waitFor(() => (serverLog.match(/STROKE_BATCH|DRAWING_SAVE/g) || []).length >= 7, 5000, "stroke batches");
  check("7 pen strokes transmitted as batches", true, `${drawMs} ms to inject ~150 pen events`);
  check("pen pressure reaches Obsidian", /pen p=0\.\d/.test(serverLog), (serverLog.match(/pen p=[0-9.]+/) || [""])[0]);
  await sleep(600);
  st = await state();
  check("all strokes acknowledged (nothing pending)", st.local && st.local.acked === st.local.seq && st.local.outbox.length === 0, `seq ${st.local?.seq}, acked ${st.local?.acked}`);
  await shot("02-drawing.png");

  // 4. Wi-Fi interruption (Obsidian keeps running): keep drawing offline, reconnect, resume
  let mark = serverLog.length;
  await js("window.__wifi(false)");
  await waitFor(async () => (await state()).status.startsWith("Offline"), 10000, "offline detection");
  await waitFor(() => serverLog.slice(mark).includes("session: disconnected"), 5000, "server notices");
  check("both sides detect the drop (iPad: Offline, Obsidian: disconnected)", true);
  await pen(line(200, 450, 700, 450, 30));
  await pen(line(200, 480, 700, 480, 30));
  await sleep(600); // local draft is persisted with a 400 ms throttle
  st = await state();
  check("offline strokes kept on the iPad", st.local.seq - st.local.acked === 2 && st.local.doc.strokes.length === 9, `${st.local.doc.strokes.length} strokes, ${st.local.seq - st.local.acked} unsynced; banner: "${st.banner}"`);
  await shot("03-offline.png");
  mark = serverLog.length;
  await js("window.__wifi(true)");
  await waitFor(async () => (await state()).status === "PoC vault", 30000, "reconnect");
  await waitFor(() => serverLog.slice(mark).includes("DRAWING_RESUME"), 5000, "resume");
  await sleep(300);
  server.stdin.write("s\n");
  await waitFor(() => serverLog.slice(mark).includes('"clients"'), 3000, "status");
  check("reconnects by itself and Obsidian gets all 9 strokes", /"doc":"9 strokes"/.test(serverLog.slice(mark)), (serverLog.slice(mark).match(/"doc":"[^"]+"/) || [""])[0]);

  // 4b. Obsidian closes (graceful) and restarts mid-drawing: draft restored, iPad resumes
  mark = serverLog.length;
  server.stdin.write("q\n");
  await waitFor(async () => (await state()).status.startsWith("Offline"), 10000, "offline after quit");
  await pen(line(200, 520, 700, 520, 30)); // drawn while Obsidian is closed
  await startServer();
  check("Obsidian restores the unfinished drawing on start", /restored unfinished drawing/.test(serverLog.slice(mark)));
  await waitFor(async () => (await state()).status === "PoC vault", 30000, "reconnect after restart");
  await waitFor(() => serverLog.slice(mark).includes("DRAWING_RESUME"), 5000, "resume after restart");
  st = await state();
  check("same session continues after the restart", st.local && st.local.doc.strokes.length === 10 && st.idle === true, `${st.local?.doc.strokes.length} strokes`);
  await sleep(200);
  await js("document.getElementById('finish').click()");
  await waitFor(async () => (await state()).idle === false, 10000, "finish 1");
  let fl = await files();
  const firstId = fl.find((f) => f.endsWith(".json"))?.replace(".json", "");
  const first = firstId ? JSON.parse(await fs.readFile(path.join(vault, "InkBridge", firstId + ".json"), "utf8")) : null;
  check("no ink lost across Wi-Fi drop + Obsidian restart (10 strokes committed)", first?.strokes.length === 10, `${first?.strokes.length} strokes in ${firstId}`);

  // 5. Second drawing in the same note → Finish
  server.stdin.write("n\n");
  await waitFor(async () => (await state()).idle === true, 10000, "second session");
  await pen(rect(300, 250, 300, 160));
  await pen(line(300, 330, 600, 330, 20));
  await sleep(300);
  await js("document.getElementById('finish').click()");
  await waitFor(async () => (await state()).idle === false, 10000, "finish");
  st = await state();
  check("Finish saves and returns to the idle screen", st.local === null, st.toast);
  await shot("04-saved-idle.png");
  fl = await files();
  const ids = [...new Set(fl.map((f) => f.replace(/\.(json|svg)$/, "")))];
  check("each drawing has JSON + SVG", ids.length === 2 && ids.every((id) => fl.includes(id + ".json") && fl.includes(id + ".svg")), fl.join(", "));
  const note = await fs.readFile(path.join(vault, "Notes/sample_note.md"), "utf8");
  check("both embeds are in the note, once each", ids.every((id) => note.split(id).length === 2), note.replace(/\n/g, "⏎"));
  const lastId = ids.find((id) => id !== firstId);
  const svg = await fs.readFile(path.join(vault, "InkBridge", lastId + ".svg"), "utf8");
  check("SVG has paths and no placeholder", (svg.match(/<path/g) || []).length === 2 && !svg.includes("draw on your iPad"));

  // 6. Close Safari / reopen: no re-pairing
  await cdp("Page.reload");
  await sleep(500);
  await waitFor(async () => (await state()).status === "PoC vault", 10000, "reconnect after reload");
  st = await state();
  check("reload reconnects without pairing", st.pair === true);

  // 7. Edit the last drawing: erase one stroke, add one, Finish → same files, rev 2
  server.stdin.write("e\n");
  await waitFor(async () => (await state()).idle === true, 10000, "edit session");
  st = await state();
  check("edit restores the original strokes", st.local?.doc.strokes.length === 2 && st.target.includes("Editing"), st.target);
  await js("document.querySelector('[data-tool=eraser]').click()");
  await pen(line(320, 330, 330, 330, 4)); // erase the horizontal line
  await js("document.querySelector('[data-tool=pen]').click()");
  await pen(line(450, 250, 450, 410, 12));
  await js("document.getElementById('undo').click()"); // undo + redo round trip
  await js("document.getElementById('redo').click()");
  await sleep(300);
  await shot("05-editing.png");
  await js("document.getElementById('finish').click()");
  await waitFor(async () => (await state()).idle === false, 10000, "finish edit");
  const edited = JSON.parse(await fs.readFile(path.join(vault, "InkBridge", lastId + ".json"), "utf8"));
  check("edit updated the same drawing (rev 2, eraser + new stroke)", edited.rev === 2 && edited.strokes.length === 2, `rev ${edited.rev}, ${edited.strokes.length} strokes`);
  check("no duplicate files after editing", (await files()).length === fl.length);

  // 8. New tools: colour palette, thickness, highlighter, shapes, handwriting -> text
  server.stdin.write("n\n");
  await waitFor(async () => (await state()).idle === true, 10000, "tools session");
  const prefs = () => js("JSON.parse(localStorage.getItem('inkbridge.prefs'))");
  const doc = async () => { await sleep(600); return (await state()).local.doc; }; // the local draft is saved with a 400 ms throttle
  await js("document.getElementById('paletteBtn').click()");
  check("palette opens with 16 colours + custom", await js("!document.getElementById('palettePop').hidden && document.querySelectorAll('#paletteGrid [data-pcolor]').length === 16 && !!document.getElementById('customColor')"));
  await js("document.querySelector('[data-pcolor=\"#9333ea\"]').click()");
  let pf = await prefs();
  check("picking a palette colour sets the pen colour and puts it first in the toolbar", pf.styles.pen.color === "#9333ea" && pf.recent[0] === "#9333ea" && (await js("document.querySelector('#recent [data-color]').dataset.color")) === "#9333ea", JSON.stringify(pf.recent));
  await js("document.getElementById('sizeBtn').click()");
  await js("const r = document.getElementById('sizeRange'); r.value = '6'; r.dispatchEvent(new Event('input'))");
  pf = await prefs();
  check("thickness slider changes the pen width (0.5 to 24)", pf.styles.pen.width === 6 && (await js("document.getElementById('sizeRange').max")) === "24", `width ${pf.styles.pen.width}`);
  await pen(line(150, 640, 450, 640, 20));
  await js("document.querySelector('[data-tool=hl]').click()");
  await pen(line(150, 600, 450, 600, 20));
  let d = await doc();
  const hl = d.strokes.find((x) => x.kind === "hl");
  const purple = d.strokes.find((x) => !x.kind);
  check("highlighter draws its own translucent kind with its own colour and width", hl && hl.color === "#facc15" && hl.width === 12 && purple?.color === "#9333ea" && purple.width === 6, JSON.stringify({ hl: hl && [hl.color, hl.width], pen: purple && [purple.color, purple.width] }));
  await js("document.querySelector('[data-tool=shape]').click()");
  await js("document.querySelector('[data-tool=shape]').click()");
  check("tapping the active shape tool opens the shape picker", await js("!document.getElementById('shapePop').hidden"));
  await js("document.querySelector('[data-shape=arrow]').click()");
  await pen(line(520, 640, 700, 560, 10));
  await js("document.querySelector('[data-shape=ellipse]') && document.querySelector('[data-tool=shape]').click()");
  d = await doc();
  const arrow = d.strokes.find((x) => x.kind === "shape");
  check("shape tool draws a clean arrow (5 points)", arrow && arrow.pts.length === 15, arrow ? `${arrow.pts.length / 3} points` : "none");
  // handwriting "hi" with the pen, then circle it with the text tool
  await js("document.querySelector('[data-tool=pen]').click()");
  const hx = 780, hy = 380;
  await pen(line(hx + 10, hy, hx + 10, hy + 100, 20));
  await pen([...Array.from({ length: 19 }, (_, i) => { const a = (Math.PI * i * 10) / 180; return [hx + 30 - 20 * Math.cos(a), hy + 70 - 25 * Math.sin(a)]; }), ...line(hx + 50, hy + 70, hx + 50, hy + 100, 6).slice(1)]);
  await pen(line(hx + 70, hy + 50, hx + 70, hy + 100, 10));
  await pen([[hx + 70, hy + 32], [hx + 71, hy + 33], [hx + 70, hy + 34]]);
  const before = (await doc()).strokes.length;
  check("the Aa tool is offered (Obsidian on Windows can recognise)", await js("!document.getElementById('textTool').hidden"));
  await js("document.getElementById('textTool').click()");
  await pen([...line(hx - 20, hy - 20, hx + 110, hy - 20, 8), ...line(hx + 110, hy - 20, hx + 110, hy + 125, 8), ...line(hx + 110, hy + 125, hx - 20, hy + 125, 8), ...line(hx - 20, hy + 125, hx - 20, hy - 20, 8)]);
  await waitFor(() => js("!document.getElementById('textSheet').hidden && !document.getElementById('textInput').disabled"), 20000, "recognition result");
  const recognized = await js("document.getElementById('textInput').value");
  check("real Windows recognizer reads the handwriting", /^hi$/i.test(recognized.trim()), JSON.stringify(recognized));
  check("word alternatives are offered as chips", await js("document.querySelectorAll('#wordChips .chip').length >= 1"));
  await js("document.querySelector('[data-font=caveat]').click()");
  await sleep(400);
  await shot("06-text-panel.png");
  await js("document.getElementById('textApply').click()");
  await sleep(300);
  d = await doc();
  const txt = d.strokes.find((x) => x.kind === "text");
  check("handwriting replaced by one text item in the chosen font", txt && txt.font === "caveat" && /^hi$/i.test(txt.text) && d.strokes.length === before - 4 + 1, txt ? `${txt.text} / ${txt.font} / size ${txt.size}; ${before} -> ${d.strokes.length} strokes` : "none");
  await js("document.getElementById('undo').click()");
  await sleep(200);
  d = await doc();
  check("undo brings the handwriting back", !d.strokes.some((x) => x.kind === "text") && d.strokes.length === before);
  await js("document.getElementById('redo').click()");
  await sleep(500);
  // tapping a text item with Aa opens it for editing
  await js("document.getElementById('textTool').click()");
  const tb = await js("(() => { const t = JSON.parse(localStorage.getItem('inkbridge.session')).doc.strokes.find((x) => x.kind === 'text'); return { x: t.pts[0], y: t.pts[1], size: t.size }; })()");
  const tapAt = [tb.x + tb.size * 0.4, 52 + tb.y - tb.size * 0.3]; // world == screen at 100 %, below the 52 px bar
  await pen([tapAt, [tapAt[0] + 0.5, tapAt[1] + 0.5]]);
  const editing = await waitFor(() => js("!document.getElementById('textSheet').hidden && !document.getElementById('textInput').disabled"), 5000, "text edit").then(() => true).catch(() => false);
  check("tapping a text item with Aa opens it for editing", editing && /^hi$/i.test((await js("document.getElementById('textInput').value")).trim()));
  await js("document.getElementById('textCancel').click()");
  await sleep(200);
  // Select: a double-tap edits text too (the way typed text from 0.3/0.4 drawings is changed now)
  await js("document.querySelector('[data-tool=select]').click()");
  await pen([tapAt]);
  await pen([tapAt]);
  const ed8 = await waitFor(() => js("!document.getElementById('textSheet').hidden && !document.getElementById('textInput').disabled"), 3000, "select edit").then(() => true).catch(() => false);
  check("Select: double-tapping a text item opens it for editing", ed8 && /^hi$/i.test((await js("document.getElementById('textInput').value")).trim()));
  await js("document.getElementById('textCancel').click()");
  await sleep(200);
  await js("document.querySelector('[data-tool=pen]').click()");
  await sleep(200);
  await shot("07-tools.png");

  // 9. The toolbar fits every iPad screen without scrolling (all tools shown, including Aa and ∑)
  const IPADS = [[744, 1133, "mini"], [810, 1080, "10.2\""], [820, 1180, "Air/10th"], [834, 1194, "Pro 11\""], [1024, 1366, "Pro 12.9\""]];
  const fits = [];
  for (const [w, h, name] of IPADS) {
    for (const [vw, vh, o] of [[w, h, "portrait"], [h, w, "landscape"]]) {
      await cdp("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: 2, mobile: false });
      await sleep(250);
      // headless Edge only runs layout, resize and ResizeObserver callbacks when it draws a frame;
      // a screenshot forces one, as the real screen does after a rotation
      await cdp("Page.captureScreenshot", { format: "png" });
      await sleep(100);
      const r = await js(`(() => {
        const bar = document.getElementById('bar'), tools = bar.querySelector('.tools');
        const vis = [...bar.querySelectorAll('button, .status')].filter((e) => e.offsetParent && e.getClientRects().length);
        const outside = vis.filter((e) => { const b = e.getBoundingClientRect(); const t = tools.getBoundingClientRect();
          return b.left < -0.5 || b.right > innerWidth + 0.5 || (tools.contains(e) && (b.left < t.left - 0.5 || b.right > t.right + 0.5)); });
        return { scroll: tools.scrollWidth - tools.clientWidth, outside: outside.map((e) => e.id || e.dataset.tool || e.className),
          level: [...bar.classList].filter((c) => /^c\\d$/.test(c)).length, text: !document.getElementById('textTool').hidden && !document.getElementById('mathTool').hidden,
          target: document.getElementById('target').getBoundingClientRect().width };
      })()`);
      fits.push({ name, o, vw, ...r });
      if (vw === 744) await shot("08-toolbar-portrait.png");
    }
  }
  const bad = fits.filter((f) => f.scroll > 1 || f.outside.length || !f.text || f.target < 60);
  check("toolbar fits every iPad size, portrait and landscape, with no scrolling", bad.length === 0,
    bad.length ? JSON.stringify(bad) : "width:level " + fits.map((f) => `${f.vw}:${f.level}`).join(" "));
  await cdp("Emulation.setDeviceMetricsOverride", { width: 1180, height: 820, deviceScaleFactor: 2, mobile: false });
  await sleep(250);
  await js("document.getElementById('finish').click()");
  await waitFor(async () => (await state()).idle === false, 10000, "finish tools");
  const toolsId = [...new Set((await files()).map((f) => f.replace(/\.(json|svg)$/, "")))].find((id) => id !== firstId && id !== lastId);
  const tsvg = await fs.readFile(path.join(vault, "InkBridge", toolsId + ".svg"), "utf8");
  const tjson = JSON.parse(await fs.readFile(path.join(vault, "InkBridge", toolsId + ".json"), "utf8"));
  check("saved SVG: highlighter translucent, arrow as outline, text as glyph outlines (no font needed)", /fill-opacity="0\.35"/.test(tsvg) && /fill="none" stroke-width/.test(tsvg) && !tsvg.includes("<text") && tjson.strokes.some((x) => x.kind === "text" && x.font === "caveat"), `${(tsvg.match(/<path/g) || []).length} paths`);

  // 10. Start from the iPad; sticky notes from the library; the Select frame
  const sess = () => js("JSON.parse(localStorage.getItem('inkbridge.session') || 'null')");
  await waitFor(() => js("!document.getElementById('newHere').disabled"), 5000, "New drawing button");
  await js("document.getElementById('newHere').click()");
  await waitFor(async () => (await state()).idle === true, 10000, "drawing from the iPad");
  const fromIpad = await sess();
  check("New drawing here (on the iPad) starts a drawing in the note Obsidian shows", fromIpad?.mode === "new" && !!fromIpad.note?.path.endsWith("sample_note.md") && serverLog.includes("DRAWING_REQUEST"), JSON.stringify({ id: fromIpad?.drawingId, mode: fromIpad?.mode, note: fromIpad?.note }));
  check("the Type tool and its typing bar are gone", await js("!document.querySelector('[data-tool=type]') && !document.getElementById('typeInput') && !document.getElementById('typeBar')"));
  const sel = () => js("({ open: !document.getElementById('selBar').hidden, count: document.getElementById('selCount').textContent, edit: document.getElementById('selEdit').hidden ? '' : document.getElementById('selEdit').textContent, paper: !document.getElementById('selPaper').hidden, rotate: !document.getElementById('selRotate').hidden })");
  const notes = async () => (await sess()).doc.strokes.filter((x) => x.kind === "text" && x.note);
  const tileAt = (sel) => js(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  const mouse = async (points, modifiers = 0) => {
    const [x0, y0] = points[0];
    await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x: x0, y: y0, button: "none", buttons: 0, pointerType: "mouse", modifiers });
    await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", buttons: 1, clickCount: 1, pointerType: "mouse", modifiers });
    for (const [x, y] of points.slice(1)) await cdp("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1, pointerType: "mouse", modifiers });
    const [x1, y1] = points[points.length - 1];
    await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: x1, y: y1, button: "left", buttons: 0, clickCount: 1, pointerType: "mouse", modifiers });
  };
  // Sticky note: Library → Notes → pick a colour → tap the page → write
  await js("document.getElementById('libBtn').click()");
  await sleep(200);
  await js("document.querySelector('[data-shelf=notes]').click()");
  const noteTiles = await js("[...document.querySelectorAll('#libBody .lib-tile')].map((t) => t.dataset.key)");
  check("the library has a Notes shelf with six note colours", noteTiles.length === 6 && noteTiles.includes("n:yellow") && noteTiles.includes("n:blue"), noteTiles.join(" "));
  const LX = 312, LY = 52; // the page starts right of the open library, below the bar
  await mouse([await tileAt('[data-key="n:blue"]')]);
  await pen([[LX + 403, LY + 203]]);
  await waitFor(() => js("!document.getElementById('textSheet').hidden"), 5000, "note editor");
  await cdp("Input.insertText", { text: "Check setup time" });
  await sleep(300);
  await shot("09-sticky-note.png");
  await js("(() => { const i = document.getElementById('textInput'); i.value = ''; i.dispatchEvent(new Event('input')); i.focus(); })()");
  const ns = await js("({ title: document.getElementById('textTitle')?.textContent ?? '', paper: !document.getElementById('notePaper').hidden, focused: document.activeElement === document.getElementById('textInput') })");
  check("placing a note opens its editor with the keyboard and the colour row", ns.paper && ns.focused, JSON.stringify(ns));
  await cdp("Input.insertText", { text: "Check setup time" });
  await js("document.getElementById('textApply').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  let nt = (await notes())[0];
  let sb = await sel();
  check("the note lands where it was placed (blue, 200 wide) and is picked for moving", !!nt && nt.text === "Check setup time" && nt.fill === "blue" && nt.nw === 200 && sb.count === "Sticky note" && sb.paper && sb.edit === "Edit…" && !sb.rotate,
    JSON.stringify({ note: nt && { fill: nt.fill, nw: nt.nw, at: nt.pts.slice(0, 2) }, bar: sb }));
  await js("document.querySelector('#selPaper [data-spaper=green]').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  nt = (await notes())[0];
  check("the selection bar recolours the note", nt.fill === "green", nt.fill);
  // With something picked, the ⋯ menu must sit above the selection bar, or a tap on Library hits "Bring to front"
  await js("document.getElementById('moreBtn').click()");
  await sleep(150);
  const onTop = await js(`(() => { const r = document.getElementById('libBtn').getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e?.closest('button')?.id ?? e?.id ?? ''; })()`);
  check("with an item picked, the ⋯ menu is above the selection bar (a tap on Library reaches Library)", onTop === "libBtn", onTop);
  await js("document.getElementById('menu').classList.remove('show')");
  await js("document.getElementById('libBtn').click()"); // close the library: the page is at x = 0 again
  await sleep(300);
  const pad = Math.max(6, nt.size * 0.45);
  const card = { x: nt.pts[0] - pad, y: 200, w: nt.nw, h: Math.max(nt.size * 1.3 + 2 * pad, nt.nw * 0.62) };
  // the right side handle (frame = card + 8 px)
  const ex = card.x + card.w + 8, ey = LY + card.y + card.h / 2;
  await pen(line(ex, ey, ex + 100, ey, 10));
  await sleep(550); // the iPad saves its copy 400 ms after a change
  nt = (await notes())[0];
  check("the side handle widens the note and keeps its left edge", nt.nw > 280 && nt.nw < 310 && Math.abs(nt.pts[0] - pad - card.x) < 1, `width ${nt.nw}, left ${(nt.pts[0] - pad).toFixed(1)}`);
  // drag from inside the note moves it
  await pen(line(card.x + 40, LY + card.y + 30, card.x + 40, LY + card.y + 30 + 80, 10));
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const moved = (await notes())[0];
  check("dragging the note moves it", Math.abs(moved.pts[1] - nt.pts[1] - 80) < 1 && Math.abs(moved.pts[0] - nt.pts[0]) < 1, `y ${nt.pts[1]} -> ${moved.pts[1]}`);
  // double-tap opens the editor; edit the text
  const tapN = [card.x + 40, LY + card.y + 110];
  await pen([tapN]);
  await pen([tapN]);
  const ed = await waitFor(() => js("!document.getElementById('textSheet').hidden"), 3000, "double-tap edit").then(() => true).catch(() => false);
  check("double-tapping a note opens it for editing", ed && (await js("document.getElementById('textInput').value")) === "Check setup time");
  await js("(() => { const i = document.getElementById('textInput'); i.value = 'Check setup and hold time'; i.dispatchEvent(new Event('input')); document.getElementById('textApply').click(); })()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const ns2 = await notes();
  check("editing replaces the note, same colour and width, no duplicate", ns2.length === 1 && ns2[0].text === "Check setup and hold time" && ns2[0].fill === "green" && ns2[0].nw === moved.nw, JSON.stringify(ns2.map((x) => [x.text, x.fill, x.nw])));
  // Select on ink: corner handle resizes, round handle turns
  await js("document.querySelector('[data-tool=pen]').click()");
  await pen(line(200, 640, 400, 640, 20));
  await sleep(550);
  const count0 = (await sess()).doc.strokes.length;
  await js("document.querySelector('[data-tool=select]').click()");
  await pen(rect(180, 610, 240, 60));
  sb = await sel();
  check("Select: circling a stroke picks it; ink offers turn and mirror", sb.open && sb.count === "Ink stroke" && sb.rotate && !sb.edit, JSON.stringify(sb));
  const lineStroke = () => sess().then((s) => s.doc.strokes.find((x) => !x.kind && x.pts.length > 30));
  let ls = await lineStroke();
  const xs = (s) => s.pts.filter((_, i) => i % 3 === 0), ys = (s) => s.pts.filter((_, i) => i % 3 === 1);
  const x0 = Math.min(...xs(ls));
  await pen(line(300, 640, 360, 690, 10)); // drag from inside the frame
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ls = await lineStroke();
  check("drag moves the picked stroke", Math.abs(Math.min(...xs(ls)) - x0 - 60) < 2 && Math.abs(ls.pts[1] - (640 - 52 + 50)) < 2, `x ${x0} -> ${Math.min(...xs(ls))}`);
  // the frame: stroke box (half the width around the outline) + 8 px
  const box = (s) => { const h = s.width * 1.5; return { x0: Math.min(...xs(s)) - h, x1: Math.max(...xs(s)) + h, y0: Math.min(...ys(s)) - h, y1: Math.max(...ys(s)) + h }; };
  let b = box(ls);
  const hdx = b.x1 + 8, hdy = b.y1 + 8;
  await pen(line(hdx, 52 + hdy, b.x0 + (hdx - b.x0) * 1.5, 52 + b.y0 + (hdy - b.y0) * 1.5, 10));
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ls = await lineStroke();
  const span = Math.max(...xs(ls)) - Math.min(...xs(ls));
  check("the corner handle resizes it (1.5x, thicker too)", Math.abs(span - 300) < 8 && ls.width > 3.5, `span ${span.toFixed(1)}, width ${ls.width}`);
  b = box(ls);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, top = b.y0 - 8 - 28;
  await pen([[cx, 52 + top], ...Array.from({ length: 12 }, (_, i) => { const a = -Math.PI / 2 + ((i + 1) / 12) * (Math.PI / 2); const r = cy - top; return [cx + r * Math.cos(a), 52 + cy + r * Math.sin(a)]; })]);
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ls = await lineStroke();
  const wide = Math.max(...xs(ls)) - Math.min(...xs(ls)), tall = Math.max(...ys(ls)) - Math.min(...ys(ls));
  check("the round handle turns it (a quarter turn makes the line upright)", tall > 280 && wide < 20, `w ${wide.toFixed(0)} h ${tall.toFixed(0)}`);
  await js("document.getElementById('undo').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ls = await lineStroke();
  check("one Undo takes the turn back", Math.max(...ys(ls)) - Math.min(...ys(ls)) < 20);
  await js("document.getElementById('selDup').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  check("Duplicate adds a copy and picks it", (await sess()).doc.strokes.length === count0 + 1 && (await sel()).count === "Ink stroke");
  await js("document.getElementById('selColor').click()");
  await js("document.querySelector('[data-pcolor=\"#dc2626\"]').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const reds = (await sess()).doc.strokes.filter((x) => x.color === "#dc2626" && !x.kind);
  check("Colour recolours only the picked stroke and keeps the Select tool", reds.length === 1 && (await js("document.querySelector('[data-tool=select]').classList.contains('on')")), `${reds.length} red`);
  await js("document.getElementById('selDel').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  check("Delete removes it, Undo brings it back", (await sess()).doc.strokes.length === count0 && !(await sel()).open);
  await js("document.getElementById('undo').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const all = (await sess()).doc.strokes.length;
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true }))");
  await sleep(300);
  check("Ctrl/Cmd+A picks everything", all === count0 + 1 && (await sel()).count === `${all} items`, (await sel()).count);
  await shot("10-select.png");
  // Shift+tap takes one item out of the pick
  const nn = (await notes())[0];
  await mouse([[nn.pts[0] + 30, 52 + nn.pts[1]]], 8);
  await sleep(200);
  check("Shift+tap takes one item out of a multi-pick", (await sel()).count === `${all - 1} ink strokes`, (await sel()).count);
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  // ---------- handwriting → maths ----------
  check("the ∑ maths tool is offered (Obsidian can typeset)", await js("!document.getElementById('mathTool').hidden"));
  await js("document.querySelector('[data-tool=pen]').click()");
  const eqNode = { num: "a+b", den: "c" };
  const eqInk = handwrite(eqNode, { seed: 9, ox: 800, oy: 300 });
  for (const s of eqInk) await pen(Array.from({ length: s.length / 2 }, (_, i) => [s[2 * i], 52 + s[2 * i + 1]]), { pressure: 0.5 });
  await sleep(550);
  const inkCount = (await sess()).doc.strokes.length;
  const eqB = eqInk.flat().reduce((a, v, i) => (i % 2 ? { ...a, y0: Math.min(a.y0, v), y1: Math.max(a.y1, v) } : { ...a, x0: Math.min(a.x0, v), x1: Math.max(a.x1, v) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  await js("document.getElementById('mathTool').click()");
  await pen(rect(eqB.x0 - 25, 52 + eqB.y0 - 25, eqB.x1 - eqB.x0 + 50, eqB.y1 - eqB.y0 + 50));
  await waitFor(() => js("!document.getElementById('mathSheet').hidden && !document.getElementById('mathInput').disabled"), 90000, "maths answer");
  const got = await js("({ tex: document.getElementById('mathInput').value, status: document.getElementById('mathStatus').textContent, apply: !document.getElementById('mathApply').disabled })");
  // A lone letter has no size reference, so c / C can go either way; the structure must be right.
  if (MATH_MODEL) check("circling handwriting with ∑ reads it as LaTeX (pix2text-mfr in the server): the fraction's structure", /^\\frac\{a\+b\}\{[cC]\}$/.test(got.tex.replace(/\s/g, "")) && got.apply, JSON.stringify(got));
  else check("without the model, ∑ says a one-time download is needed and LaTeX can still be typed", /one-time download/.test(got.status) && got.tex === "", JSON.stringify(got));
  // Type (or correct) the LaTeX with the keys; the preview typesets it in Obsidian
  await js("(() => { const i = document.getElementById('mathInput'); i.value = ''; i.dispatchEvent(new Event('input')); i.focus(); })()");
  await js("document.querySelector('#mathKeys [title=Fraction]').click()");
  await cdp("Input.insertText", { text: "V" });
  await js("(() => { const i = document.getElementById('mathInput'); i.setSelectionRange(i.value.length - 1, i.value.length - 1); })()");
  await cdp("Input.insertText", { text: "R" });
  await js("(() => { const i = document.getElementById('mathInput'); i.value = i.value.replace('\\\\frac{V}{R}', 'I=\\\\frac{V}{R}'); i.dispatchEvent(new Event('input')); })()");
  await waitFor(() => js("!document.getElementById('mathApply').disabled"), 10000, "typeset preview");
  const typed = await js("document.getElementById('mathInput').value");
  check("the keys insert LaTeX at the caret and the preview typesets it", typed === "I=\\frac{V}{R}", typed);
  await js("(() => { const i = document.getElementById('mathInput'); i.value = 'I=\\\\frac{V}{'; i.dispatchEvent(new Event('input')); })()");
  await waitFor(() => js("/can't be shown/.test(document.getElementById('mathStatus').textContent)"), 10000, "bad LaTeX message");
  check("bad LaTeX is explained and cannot be applied", await js("document.getElementById('mathApply').disabled"), await js("document.getElementById('mathStatus').textContent"));
  await js("(() => { const i = document.getElementById('mathInput'); i.value = 'I=\\\\frac{V}{R}'; i.dispatchEvent(new Event('input')); })()");
  await waitFor(() => js("!document.getElementById('mathApply').disabled"), 10000, "typeset again");
  await shot("13-math.png");
  await js("document.getElementById('mathNote').click()");
  await waitFor(async () => (await fs.readFile(path.join(vault, "Notes/sample_note.md"), "utf8")).includes("$$\nI=\\frac{V}{R}\n$$"), 5000, "maths in the note");
  const md = await fs.readFile(path.join(vault, "Notes/sample_note.md"), "utf8");
  const sesNow = await sess();
  check("Add to note puts a $$ block under this drawing's embed", md.indexOf(`${sesNow.drawingId}.svg`) < md.indexOf("$$\nI=\\frac{V}{R}\n$$"), md.slice(md.indexOf(sesNow.drawingId) - 12, md.indexOf(sesNow.drawingId) + 60).replace(/\n/g, "⏎"));
  // The equation moved to the note: the circled handwriting leaves the drawing, the other ink stays
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const toNote = { left: (await sess()).doc.strokes.length, shut: await js("document.getElementById('mathSheet').hidden"), toast: await js("document.getElementById('toast').textContent") };
  check("Add to note moves the equation: the circled handwriting leaves the drawing, the rest stays, the sheet closes", toNote.left === inkCount - eqInk.length && toNote.left > 0 && toNote.shut && /Undo brings it back/.test(toNote.toast), `${inkCount} -> ${toNote.left}; ${toNote.toast}`);
  await js("document.getElementById('undo').click()");
  await sleep(550);
  check("Undo puts the handwriting back", (await sess()).doc.strokes.length === inkCount);
  // circle it again, and this time replace it in the drawing
  await js("document.getElementById('mathTool').click()");
  await pen(rect(eqB.x0 - 25, 52 + eqB.y0 - 25, eqB.x1 - eqB.x0 + 50, eqB.y1 - eqB.y0 + 50));
  await waitFor(() => js("!document.getElementById('mathSheet').hidden && !document.getElementById('mathInput').disabled"), 90000, "maths answer again");
  await js("(() => { const i = document.getElementById('mathInput'); i.value = 'I=\\\\frac{V}{R}'; i.dispatchEvent(new Event('input')); })()");
  await waitFor(() => js("!document.getElementById('mathApply').disabled"), 10000, "typeset again");
  await js("document.getElementById('mathApply').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  let doc2 = (await sess()).doc;
  const eqS = doc2.strokes.find((x) => x.kind === "math");
  check("Replace puts the typeset equation where the handwriting was, as tall as it", !!eqS && eqS.text === "I=\\frac{V}{R}" && doc2.strokes.length === inkCount - eqInk.length + 1 && Math.abs(eqS.dim[1] * eqS.size - (eqB.y1 - eqB.y0)) < 25,
    JSON.stringify(eqS && { tex: eqS.text, size: eqS.size, h: Math.round(eqS.dim[1] * eqS.size), ink: Math.round(eqB.y1 - eqB.y0), strokes: `${inkCount} -> ${doc2.strokes.length}` }));
  // Select → double-tap the equation edits it
  await js("document.querySelector('[data-tool=select]').click()");
  const eqTap = [eqS.pts[0] + (eqS.dim[0] * eqS.size) / 2, 52 + eqS.pts[1] + (eqS.dim[1] * eqS.size) / 2];
  await pen([eqTap]);
  check("tapping the equation picks it", (await sel()).count === "Equation" && !(await sel()).rotate);
  await pen([eqTap]);
  await waitFor(() => js("!document.getElementById('mathSheet').hidden"), 3000, "edit equation");
  check("double-tapping an equation opens its LaTeX", (await js("document.getElementById('mathInput').value")) === "I=\\frac{V}{R}" && (await js("document.getElementById('mathApply').textContent")) === "Update equation");
  await js("(() => { const i = document.getElementById('mathInput'); i.value = 'I_{R}=\\\\frac{V}{R}'; i.dispatchEvent(new Event('input')); })()");
  await waitFor(() => js("!document.getElementById('mathApply').disabled"), 10000, "typeset edit");
  await js("document.getElementById('mathApply').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  doc2 = (await sess()).doc;
  const eqs = doc2.strokes.filter((x) => x.kind === "math");
  check("updating keeps one equation, same place and size", eqs.length === 1 && eqs[0].text === "I_{R}=\\frac{V}{R}" && eqs[0].id === eqS.id && eqs[0].size === eqS.size && eqs[0].pts[0] === eqS.pts[0], JSON.stringify(eqs.map((e) => [e.text, e.size])));
  // Finish and start the next one
  const prevId = (await sess()).drawingId;
  await js("document.getElementById('finishNext').click()");
  await waitFor(async () => { const s = await sess(); return !!s && s.drawingId !== prevId; }, 10000, "next drawing");
  const svgTyped = await fs.readFile(path.join(vault, "InkBridge", prevId + ".svg"), "utf8");
  check("Finish and start the next: saves, then a new drawing is ready", (await state()).idle === true && (await files()).includes(prevId + ".svg"), prevId);
  check("saved SVG: the note card in its colour, the equation as a path, no <text> or script", svgTyped.includes('fill="#d6f3cf"') && /<path[^>]*transform="matrix\([\d.]+ 0 0 [\d.]+ /.test(svgTyped) && !svgTyped.includes("<text") && !/<script|foreignObject/i.test(svgTyped));

  // ---------- engineering diagrams ----------
  const search = (q) => js(`(() => { const i = document.getElementById('libSearch'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input')); })()`);
  const symbols = () => sess().then((s) => s.doc.strokes.filter((x) => x.kind === "symbol"));
  const wires = () => sess().then((s) => s.doc.strokes.filter((x) => x.kind === "wire"));
  await js("document.getElementById('libBtn').click()");
  await sleep(200);
  await js("document.querySelector('[data-shelf=analog]').click()"); // it reopens on the last shelf (Notes)
  const lib = await js(`({ open: !document.getElementById('library').hidden, shelves: document.querySelectorAll('[data-shelf]').length, tiles: document.querySelectorAll('#libBody .lib-tile').length, groups: [...document.querySelectorAll('#libBody .lib-group')].map((g) => g.textContent), left: Math.round(document.getElementById('board').getBoundingClientRect().left), menu: document.getElementById('libBtn').classList.contains('on') })`);
  check("⋯ → Library opens the sidebar (10 shelves, the page moves over)", lib.open && lib.shelves === 10 && lib.left === 312 && lib.menu, JSON.stringify({ ...lib, groups: lib.groups.length }));
  check("the Analog shelf lists its symbols in groups", lib.tiles > 100 && lib.groups.includes("Passives") && lib.groups.length >= 5, `${lib.tiles} tiles, ${lib.groups.join(", ")}`);
  await search("resistor");
  const found = await js("[...document.querySelectorAll('#libBody .lib-tile')].map((t) => t.dataset.key)");
  check("search finds the resistors first", found.length >= 4 && found[0].startsWith("s:analog.resistor"), found.slice(0, 4).join(" "));
  await js("document.querySelector('[data-std=IEC]').click()");
  const iec = await js("[...document.querySelectorAll('#libBody .lib-tile')].map((t) => t.dataset.key)");
  check("the IEC filter hides the ANSI drawings", iec.length > 0 && !iec.some((k) => k.endsWith("-ansi")) && found.some((k) => k.endsWith("-ansi")), `${found.length} -> ${iec.length}`);
  // tap a tile, then tap the page (world = client - board origin at 100%)
  const BX = 312, BY = 52;
  await mouse([await tileAt('[data-key="s:analog.resistor-iec"]')]);
  check("tapping a tile arms it", await js("document.querySelector('[data-key=\"s:analog.resistor-iec\"]').classList.contains('on')"));
  await pen([[BX + 163, BY + 158]]);
  await sleep(550); // the iPad saves its copy 400 ms after a change
  let syms = await symbols();
  const r1 = syms.find((s) => s.sym === "analog.resistor-iec");
  check("…then tapping the page places it on the 8-unit grid, numbered R1, picked", !!r1 && r1.label === "R1" && r1.pts[0] === 160 && r1.pts[1] === 160 && (await sel()).count === "Resistor", JSON.stringify(r1 && { label: r1.label, at: r1.pts.slice(0, 2), bar: (await sel()).count }));
  // drag a capacitor out of the panel onto the page
  await search("capacitor");
  const capAt = await tileAt('[data-key="s:analog.capacitor"]');
  await mouse([capAt, ...line(capAt[0], capAt[1], BX + 322, BY + 238, 12).slice(1)]);
  await sleep(550); // the iPad saves its copy 400 ms after a change
  syms = await symbols();
  const c1 = syms.find((s) => s.sym === "analog.capacitor");
  check("dragging a tile onto the page drops it where the pointer is (C1)", !!c1 && c1.label === "C1" && c1.pts[0] === 320 && c1.pts[1] === 240, JSON.stringify(c1 && { label: c1.label, at: c1.pts.slice(0, 2) }));
  // wire from R1 pin 2 (192,160) to C1 pin 1 (288,240), ends a few px off: they snap to the pins
  await js("document.querySelector('[data-tool=wire]').click()");
  await pen(line(BX + 195, BY + 163, BX + 285, BY + 236, 12));
  await sleep(550); // the iPad saves its copy 400 ms after a change
  let ws1 = await wires();
  const w1 = ws1[0];
  const ortho = (w) => w.pts.every((_, i) => i % 3 !== 0 || i + 3 >= w.pts.length || w.pts[i] === w.pts[i + 3] || w.pts[i + 1] === w.pts[i + 4]);
  check("Wire tool: pin-to-pin wire, routed with right angles, tied to both pins", ws1.length === 1 && w1.from?.id === r1.id && w1.from.port === "2" && w1.to?.id === c1.id && w1.to.port === "1" && ortho(w1) && w1.pts[0] === 192 && w1.pts[w1.pts.length - 3] === 288,
    JSON.stringify(w1 && { from: w1.from, to: w1.to, pts: w1.pts.filter((_, i) => i % 3 !== 2) }));
  // move R1: the wire follows
  await js("document.querySelector('[data-tool=select]').click()");
  await pen([[BX + 160, BY + 160]]);
  await pen(line(BX + 160, BY + 160, BX + 163, BY + 99, 10));
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const r1m = (await symbols()).find((s) => s.id === r1.id);
  ws1 = await wires();
  check("moving a part snaps it to the grid and its wires follow", r1m.pts[1] === 96 && ws1[0].pts[1] === 96 && ws1[0].pts[0] === 192 && ortho(ws1[0]) && ws1[0].to.id === c1.id, `R1 y ${r1m.pts[1]}, wire starts ${ws1[0].pts.slice(0, 2)}`);
  await js("document.getElementById('selRotate').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const r1r = (await symbols()).find((s) => s.id === r1.id);
  ws1 = await wires();
  check("Rotate turns the part 90° and the wire stays on its pin", r1r.rot === 90 && ws1[0].pts[0] === 160 && ws1[0].pts[1] === 128 && ortho(ws1[0]), `rot ${r1r.rot}, wire starts ${ws1[0].pts.slice(0, 2)}`);
  await js("document.getElementById('selEdit').click()");
  const sheet = await js("({ open: !document.getElementById('symSheet').hidden, label: document.getElementById('symLabel').value, hint: document.getElementById('symValue').placeholder })");
  await js("(() => { const v = document.getElementById('symValue'); v.value = '4.7 kΩ'; document.getElementById('symApply').click(); })()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  const r1l = (await symbols()).find((s) => s.id === r1.id);
  check("Label… edits the designator and value", (await sel()).edit === "Label…" && sheet.open && sheet.label === "R1" && r1l.value === "4.7 kΩ" && r1l.label === "R1", JSON.stringify({ ...sheet, value: r1l.value }));
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  // the value's example fits the part: ohms for a resistor, not for a router
  {
    const before = (await symbols()).length;
    const q = await js("document.getElementById('libSearch').value");
    await search("router");
    await sleep(150);
    await mouse([await tileAt('[data-key="s:network.router"]')]);
    await pen([[BX + 560, BY + 560]]);
    await sleep(550); // the iPad saves its copy 400 ms after a change
    await js("document.getElementById('selEdit').click()");
    const hint = await js("document.getElementById('symValue').placeholder");
    await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await js("document.getElementById('undo').click()");
    await sleep(550); // the iPad saves its copy 400 ms after a change
    await search(q);
    await sleep(150);
    check("the value's example suits the part (10 kΩ for a resistor, not for a router)", sheet.hint === "10 kΩ" && hint && hint !== "10 kΩ" && (await symbols()).length === before, `resistor "${sheet.hint}", router "${hint}"`);
    await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  }
  // a template, renumbered around the parts already on the page
  await js("document.querySelector('[data-shelf=templates]').click()");
  const tpls = await js("document.querySelectorAll('#libBody .lib-tile').length");
  await mouse([await tileAt('[data-key="t:voltage-divider"]')]);
  await pen([[BX + 560, BY + 360]]);
  await sleep(550); // the iPad saves its copy 400 ms after a change
  syms = await symbols();
  const labels = syms.map((s) => s.label).filter(Boolean);
  check("a template drops a whole circuit; its designators move past the ones in use", tpls >= 15 && syms.length === 7 && (await wires()).length === 6 && new Set(labels).size === labels.length && labels.includes("R2") && labels.includes("R3"), `${tpls} templates; ${labels.join(" ")}`);
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(150);
  await shot("11-diagram.png");
  await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] });
  await sleep(400);
  await shot("12-diagram-light.png");
  await cdp("Emulation.setEmulatedMedia", { features: [] });
  await sleep(200);
  await js("document.getElementById('undo').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  check("one Undo takes the whole template back", (await symbols()).length === 2 && (await wires()).length === 1);
  await js("document.getElementById('redo').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  // Clear drawing asks in the app's own dialog (not Safari's confirm()): Cancel and Escape keep the ink
  {
    const n0 = (await sess()).doc.strokes.length;
    const dlg = () => js("({ open: !document.getElementById('confirmSheet').hidden, text: document.getElementById('confirmText').textContent, yes: document.getElementById('confirmYes').textContent })");
    await js("document.getElementById('clearBtn').click()");
    await sleep(150);
    const asked = await dlg();
    await js("document.getElementById('confirmNo').click()");
    await js("document.getElementById('clearBtn').click()");
    await sleep(100);
    await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
    await sleep(550); // the iPad saves its copy 400 ms after a change
    const kept = (await sess()).doc.strokes.length, closed = !(await dlg()).open;
    await js("document.getElementById('clearBtn').click()");
    await sleep(100);
    await js("document.getElementById('confirmYes').click()");
    await sleep(550);
    const cleared = (await sess()).doc.strokes.length;
    await js("document.getElementById('undo').click()");
    await sleep(550);
    const back = (await sess()).doc.strokes.length;
    check("Clear drawing asks in the app's own dialog; Cancel and Escape keep the ink, Clear clears, Undo brings it back",
      asked.open && /Clear the whole drawing/.test(asked.text) && asked.yes === "Clear" && kept === n0 && closed && cleared === 0 && back === n0,
      JSON.stringify({ asked, n0, kept, closed, cleared, back }));
  }
  const diagId = (await sess()).drawingId;
  await js("document.getElementById('finish').click()");
  // the SVG exists from the start (placeholder); the JSON appears when Finish commits
  await waitFor(async () => existsSync(path.join(vault, "InkBridge", diagId + ".json")) && (await state()).idle === false, 10000, "diagram saved");
  const svgDiag = await fs.readFile(path.join(vault, "InkBridge", diagId + ".svg"), "utf8");
  const jsonDiag = JSON.parse(await fs.readFile(path.join(vault, "InkBridge", diagId + ".json"), "utf8"));
  check("saved: JSON keeps symbols and tied wires; SVG draws them with real text", jsonDiag.strokes.filter((s) => s.kind === "symbol").length === 7 && jsonDiag.strokes.some((s) => s.kind === "wire" && s.from && s.to) &&
    (svgDiag.match(/transform="matrix\(/g) ?? []).length === 7 && svgDiag.includes(">R1</text>") && svgDiag.includes(">4.7 kΩ</text>"), `${(svgDiag.match(/transform="matrix\(/g) ?? []).length} symbols in the SVG`);
  await js("document.getElementById('libBtn').click()");
} catch (e) {
  check("e2e run", false, e.message);
  console.log("---- server log ----\n" + serverLog.slice(-3000));
} finally {
  try { ws?.close(); } catch {}
  browser?.kill();
  server?.kill();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed. Vault: ${vault}`);
  await fs.writeFile(path.resolve("docs/e2e-last-run.json"), JSON.stringify({ at: new Date().toISOString(), browser: browserPath, results }, null, 2));
  if (!process.argv.includes("--keep")) await sleep(500);
  process.exit(failed ? 1 : 0);
}
