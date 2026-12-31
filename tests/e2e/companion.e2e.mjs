// End-to-end: real companion page in headless Edge/Chrome <-> real InkBridge server (PoC host).
// Pen input is synthesized through the DevTools protocol (pointerType "pen" with pressure).
// This verifies the software path; it is NOT a substitute for testing on an iPad with Apple Pencil.
//   node tests/e2e/companion.e2e.mjs [--browser PATH] [--keep]
import { spawn } from "child_process";
import { mkdtempSync, promises as fs, existsSync } from "fs";
import os from "os";
import path from "path";

const PORT = 18765, DBG = 9333;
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
  server = spawn(process.execPath, ["dist/poc-server.cjs", "--auto-approve", "--port", String(PORT), "--vault", vault, "--store", path.join(tmp, "home")], { stdio: ["pipe", "pipe", "pipe"] });
  const from = serverLog.length;
  server.stdout.on("data", (d) => (serverLog += d));
  server.stderr.on("data", (d) => (serverLog += d));
  return waitFor(() => serverLog.slice(from).includes("local:"), 10000, "server start");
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
  await cdp("Page.reload");
  await sleep(800);
  await waitFor(() => js("!!document.getElementById('pairBtn')").catch(() => false), 10000, "page load");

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
  await js("document.querySelector('[data-tool=pen]').click()");
  await sleep(200);
  await shot("07-tools.png");

  // 9. The toolbar fits every iPad screen without scrolling (all tools shown, including Aa)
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
          level: [...bar.classList].filter((c) => /^c\\d$/.test(c)).length, text: !document.getElementById('textTool').hidden,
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

  // 10. Start from the iPad, type text, sticky notes, select / move / resize / duplicate / recolour / delete
  const sess = () => js("JSON.parse(localStorage.getItem('inkbridge.session') || 'null')");
  await waitFor(() => js("!document.getElementById('newHere').disabled"), 5000, "New drawing button");
  await js("document.getElementById('newHere').click()");
  await waitFor(async () => (await state()).idle === true, 10000, "drawing from the iPad");
  const fromIpad = await sess();
  check("New drawing here (on the iPad) starts a drawing in the note Obsidian shows", fromIpad?.mode === "new" && !!fromIpad.note?.path.endsWith("sample_note.md") && serverLog.includes("DRAWING_REQUEST"), JSON.stringify({ id: fromIpad?.drawingId, mode: fromIpad?.mode, note: fromIpad?.note }));
  const T = () => js("(() => { const i = document.getElementById('typeInput'); return { open: !i.hidden, focused: document.activeElement === i, value: i.value, bar: !document.getElementById('typeBar').hidden }; })()");
  const texts = async () => (await sess()).doc.strokes.filter((x) => x.kind === "text");
  await js("document.querySelector('[data-tool=type]').click()");
  await pen([[300, 300], [300.3, 300.3]]);
  let ty = await T();
  check("Type tool: a tap opens a text box with the keyboard focus", ty.open && ty.focused && ty.bar, JSON.stringify(ty));
  await cdp("Input.insertText", { text: "Clock domain" });
  await js("document.getElementById('typeDone').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  let tx = await texts();
  check("typed text lands on the page as one text item", tx.length === 1 && tx[0].text === "Clock domain" && !tx[0].note && !(await T()).open, JSON.stringify(tx.map((x) => x.text)));
  await pen([[300, 470], [300.3, 470.3]]);
  await cdp("Input.insertText", { text: "Check setup time" });
  await js("document.getElementById('typeNote').click()");
  await js("document.querySelector('#typeFonts [data-tfont=caveat]').click()");
  await js("document.getElementById('typeBigger').click()");
  await sleep(300);
  await shot("09-type-sticky.png");
  await js("document.getElementById('typeDone').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  tx = await texts();
  const sticky = tx.find((x) => x.note);
  check("sticky note: font and size from the typing bar", !!sticky && sticky.text === "Check setup time" && sticky.font === "caveat" && sticky.size === 28, sticky ? `${sticky.font} ${sticky.size}` : "none");
  const plain = tx.find((x) => !x.note);
  await pen([[plain.pts[0] + plain.size * 0.5, 52 + plain.pts[1] - plain.size * 0.3], [plain.pts[0] + plain.size * 0.5 + 0.3, 52 + plain.pts[1] - plain.size * 0.3]]);
  ty = await T();
  check("tapping a text with the Type tool opens it for editing", ty.open && ty.value === "Clock domain", JSON.stringify(ty));
  await js("(() => { const i = document.getElementById('typeInput'); i.value = 'Clock domain A'; i.dispatchEvent(new Event('input')); })()");
  await js("document.getElementById('typeDone').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  tx = await texts();
  check("editing replaces the text, no duplicate", tx.length === 2 && tx.some((x) => x.text === "Clock domain A") && !tx.some((x) => x.text === "Clock domain"), JSON.stringify(tx.map((x) => x.text)));
  // A finger tap also places text, even while fingers pan and zoom.
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  // headless Edge answers touch input only once it draws a frame; a screenshot forces one
  const touch = async (type, touchPoints) => { const p = cdp("Input.dispatchTouchEvent", { type, touchPoints }); await cdp("Page.captureScreenshot", { format: "png" }); await p; };
  await touch("touchStart", [{ x: 760, y: 640 }]);
  await touch("touchEnd", []);
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ty = await T();
  await js("document.getElementById('typeInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  await sleep(100);
  await cdp("Emulation.setTouchEmulationEnabled", { enabled: false });
  check("a finger tap opens the text box too; Escape closes it without adding anything", ty.open && !(await T()).open && (await texts()).length === 2, JSON.stringify(ty));
  // Select tool
  await js("document.querySelector('[data-tool=pen]').click()");
  await pen(line(200, 640, 400, 640, 20));
  await sleep(550);
  const count0 = (await sess()).doc.strokes.length;
  await js("document.querySelector('[data-tool=select]').click()");
  await pen(rect(180, 610, 240, 60));
  const sel = () => js("({ open: !document.getElementById('selBar').hidden, count: document.getElementById('selCount').textContent })");
  check("Select: circling a stroke picks it and shows the actions", (await sel()).open && (await sel()).count === "1 item", JSON.stringify(await sel()));
  const lineStroke = () => sess().then((s) => s.doc.strokes.find((x) => !x.kind && x.pts.length > 30 && Math.abs(x.pts[1] - (x.pts[x.pts.length - 2])) < 1));
  let ls = await lineStroke();
  if (!ls) throw new Error("pen line missing: " + JSON.stringify((await sess()).doc.strokes.map((x) => [x.kind ?? "ink", x.pts.length, x.pts.slice(0, 2)])) + " zoom " + (await js("document.getElementById('zoomLabel').textContent")));
  const xs = (s) => s.pts.filter((_, i) => i % 3 === 0);
  const x0 = Math.min(...xs(ls));
  await pen(line(300, 640, 360, 690, 10)); // drag from inside the box
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ls = await lineStroke();
  check("drag moves the picked stroke", Math.abs(Math.min(...xs(ls)) - x0 - 60) < 2 && Math.abs(ls.pts[1] - (640 - 52 + 50)) < 2, `x ${x0} -> ${Math.min(...xs(ls))}`);
  // resize from the corner dot (box padding: width*1.5 around the stroke, plus 8 px)
  const bx0 = Math.min(...xs(ls)) - ls.width * 1.5, bx1 = Math.max(...xs(ls)) + ls.width * 1.5, by0 = ls.pts[1] - ls.width * 1.5, by1 = ls.pts[1] + ls.width * 1.5;
  const hdx = bx1 + 8, hdy = by1 + 8;
  await pen(line(hdx, 52 + hdy, bx0 + (hdx - bx0) * 1.5, 52 + by0 + (hdy - by0) * 1.5, 10));
  await sleep(550); // the iPad saves its copy 400 ms after a change
  ls = await lineStroke();
  const span = Math.max(...xs(ls)) - Math.min(...xs(ls));
  check("the corner dot resizes it (1.5x, thicker too)", Math.abs(span - 300) < 6 && ls.width > 3.5, `span ${span.toFixed(1)}, width ${ls.width}`);
  await js("document.getElementById('selDup').click()");
  await sleep(550); // the iPad saves its copy 400 ms after a change
  check("Duplicate adds a copy and picks it", (await sess()).doc.strokes.length === count0 + 1 && (await sel()).count === "1 item");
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
  await sleep(550); // the iPad saves its copy 400 ms after a change
  check("Ctrl/Cmd+A picks everything", all === count0 + 1 && (await sel()).count === `${all} items`, (await sel()).count);
  await shot("10-select.png");
  await js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
  // Finish and start the next one
  const prevId = (await sess()).drawingId;
  await js("document.getElementById('finishNext').click()");
  await waitFor(async () => { const s = await sess(); return !!s && s.drawingId !== prevId; }, 10000, "next drawing");
  const svgTyped = await fs.readFile(path.join(vault, "InkBridge", prevId + ".svg"), "utf8");
  check("Finish and start the next: saves, then a new drawing is ready", (await state()).idle === true && (await files()).includes(prevId + ".svg"), prevId);
  check("saved SVG draws the sticky note card behind its text", svgTyped.includes('fill="#fff1a8"') && !svgTyped.includes("<text"));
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
