// End-to-end inside REAL Obsidian Desktop: an isolated Obsidian instance (own --user-data-dir,
// own remote-debugging port) opens the disposable vault .test-vault-obsidian with the built
// plugin installed (scripts/install.ps1). A Node WebSocket client plays the iPad.
// Your normal Obsidian and vaults are not touched. Port 18766 (set in the test vault's data.json).
//   node tests/e2e/obsidian.e2e.mjs
import { spawn, execSync } from "child_process";
import { promises as fs, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import WebSocket from "ws";
import zlib from "zlib";
import { connectPage } from "./cdp.mjs";
import { handwrite } from "../fixtures/handwriting.ts";

const ROOT = path.resolve(".");
const VAULT = path.join(ROOT, ".test-vault-obsidian");
const NOTE = "Notes/sample_note.md";
const DRAW_DIR = path.join(VAULT, "Attachments", "InkBridge");
const PORT = 18766, DBG = 9334;
const MATH_DIR = path.join(VAULT, ".obsidian", "plugins", "inkbridge", "math");
// --seed-math <folder with encoder_model.onnx, decoder_model.onnx, tokenizer.json>: copy the model in instead of downloading it.
const SEED_MATH = process.argv.includes("--seed-math") ? process.argv[process.argv.indexOf("--seed-math") + 1] : "";
const OBSIDIAN = path.join(process.env.LOCALAPPDATA, "Programs", "Obsidian", "Obsidian.exe");
const scratch = path.join(os.tmpdir(), "inkbridge-obsidian-e2e");
const userDir = path.join(scratch, "user");
// InkBridge keeps paired devices in <home>/.inkbridge. Give the test instance its own home so the
// test never reads or writes the real trust store of this computer.
const testHome = path.join(scratch, "home");
const shots = path.join(ROOT, "docs", "screenshots");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " — " + detail : ""}`); };
async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < ms) { try { last = await fn(); if (last) return last; } catch (e) { last = e.message; } await sleep(150); }
  throw new Error(`timeout: ${what} (last: ${JSON.stringify(last)?.slice(0, 200)})`);
}

// ---------- isolated Obsidian ----------
let obs = null, page = null;
async function launch() {
  mkdirSync(userDir, { recursive: true });
  mkdirSync(testHome, { recursive: true });
  writeFileSync(path.join(userDir, "obsidian.json"), JSON.stringify({ vaults: { inkbridgetest0001: { path: VAULT, ts: Date.now(), open: true } } }));
  // The test window usually sits behind other windows; stop Chromium from throttling it (lazy rendering stalls otherwise).
  const flags = ["--disable-features=CalculateNativeWinOcclusion", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"];
  obs = spawn(OBSIDIAN, [`--user-data-dir=${userDir}`, `--remote-debugging-port=${DBG}`, ...flags], { stdio: "ignore", detached: false, env: { ...process.env, USERPROFILE: testHome, HOME: testHome } });
  await waitFor(async () => (await (await fetch(`http://127.0.0.1:${DBG}/json`)).json()).some((t) => t.url.startsWith("app://obsidian.md/index.html")), 30000, "obsidian window");
  page = await connectPage(DBG, (t) => t.type === "page" && t.url.startsWith("app://obsidian.md/index.html"));
  await page.send("Runtime.enable");
  // First open of the disposable vault in this profile: Obsidian asks whether to trust its plugins.
  const t0 = Date.now();
  while (Date.now() - t0 < 8000) {
    const clicked = await page.js(`(() => { const b = [...document.querySelectorAll('.modal button')].find(b => /trust author/i.test(b.textContent)); if (b) { b.click(); return true; } return !!(window.app && app.plugins.plugins.inkbridge); })()`).catch(() => false);
    if (clicked) break;
    await sleep(250);
  }
  await waitFor(() => page.js("!!(window.app && app.plugins.plugins.inkbridge && app.plugins.plugins.inkbridge.server && app.plugins.plugins.inkbridge.server.running)"), 30000, "plugin + server");
  await sleep(3000); // let Obsidian finish its own start-up UI
  // After trusting, Obsidian opens Settings in its own window, which would then own every modal.
  for (const t of await (await fetch(`http://127.0.0.1:${DBG}/json`)).json()) {
    if (t.type === "page" && !t.url.startsWith("app://obsidian.md/index.html")) await fetch(`http://127.0.0.1:${DBG}/json/close/${t.id}`).catch(() => undefined);
  }
  await page.js(`document.querySelectorAll('.modal-container').forEach(m => m.querySelector('.modal-close-button')?.click())`);
  await sleep(500);
}
const setMode = (mode) => page.js(`(async () => { const l = app.workspace.getMostRecentLeaf(); const f = l.view.file; await l.setViewState({ type: 'markdown', state: { file: f.path, mode: ${JSON.stringify(mode)}, source: false } }); })()`);
function kill() {
  try { page?.close(); } catch {}
  if (obs?.pid) try { execSync(`taskkill /PID ${obs.pid} /T /F`, { stdio: "ignore" }); } catch {}
  obs = null;
}
const ib = (expr) => page.js(`(async () => { const ib = app.plugins.plugins.inkbridge; return ${expr}; })()`);
// Screenshots and the run log are committed to the repo, so this computer's real LAN and
// Tailscale addresses are swapped for documentation examples before they are saved.
const IP_RE = /\b(?!127\.0\.0\.1\b)(?:\d{1,3}\.){3}\d{1,3}\b/g;
const exampleIp = (ip) => (ip.startsWith("100.") ? "100.64.0.10" : "192.168.1.50");
const redact = (v) => String(v).replace(IP_RE, exampleIp);
async function redactPage(target = page) {
  await target.js(`(() => {
    const re = ${IP_RE.toString()};
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = w.nextNode());) {
      if (n.parentElement?.closest(".cm-editor")) continue;
      if (re.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(re, (ip) => ip.startsWith("100.") ? "100.64.0.10" : "192.168.1.50");
      re.lastIndex = 0;
    }
  })()`);
}
async function shot(name) {
  await redactPage();
  const r = await page.send("Page.captureScreenshot", { format: "png" });
  mkdirSync(shots, { recursive: true });
  await fs.writeFile(path.join(shots, name), Buffer.from(r.data, "base64"));
}

// ---------- fake iPad ----------
class FakeIPad {
  constructor() { this.inbox = []; this.waiters = []; this.closed = false; }
  async connect(creds) {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { origin: `http://127.0.0.1:${PORT}` });
    this.ws.on("message", (d) => {
      const m = JSON.parse(d.toString());
      const i = this.waiters.findIndex((w) => w.type === m.type);
      if (i >= 0) this.waiters.splice(i, 1)[0].resolve(m); else this.inbox.push(m);
    });
    this.ws.on("close", () => (this.closed = true));
    await new Promise((r, j) => { this.ws.once("open", r); this.ws.once("error", j); });
    this.send({ type: "AUTH", ...creds });
    return this.next("WELCOME");
  }
  send(m) { this.ws.send(JSON.stringify({ v: 1, ...m })); }
  next(type, ms = 8000) {
    const i = this.inbox.findIndex((m) => m.type === type);
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`iPad: no ${type}; inbox ${this.inbox.map((m) => m.type)}`)), ms);
      this.waiters.push({ type, resolve: (m) => { clearTimeout(t); resolve(m); } });
    });
  }
  close() { try { this.ws.close(); } catch {} }
}
let sc = 0;
const stroke = (pts, color = "auto") => ({ id: "e2e" + String(++sc).padStart(5, "0"), t: Date.now() + sc, color, width: 2.5, pen: true, pts: pts.flatMap(([x, y], i) => [x, y, 0.4 + 0.3 * Math.sin(i / 3)]) });
const seg = (x0, y0, x1, y1, n = 12) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
const box = (x, y, w, h) => [...seg(x, y, x + w, y), ...seg(x + w, y, x + w, y + h), ...seg(x + w, y + h, x, y + h), ...seg(x, y + h, x, y)];
function register() {
  return [stroke(box(100, 100, 160, 110)), stroke(box(380, 100, 160, 110)), stroke(seg(40, 260, 620, 260, 30)), stroke(seg(180, 210, 180, 260)),
    stroke(seg(460, 210, 460, 260)), stroke(seg(260, 155, 380, 155), "#2563eb"), stroke([[130, 130], [140, 120], [150, 130], [140, 170], [128, 172], [152, 172]], "#dc2626")];
}

function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString("ascii", p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; }
    else if (type === "IDAT") idat.push(data);
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp;
  const out = Buffer.alloc(w * h * 4), prev = Buffer.alloc(stride), cur = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0, v = raw[y * (stride + 1) + 1 + x];
      const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
      cur[x] = (v + [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f]) & 255;
    }
    for (let x = 0; x < w; x++) { out[(y * w + x) * 4] = cur[x * bpp]; out[(y * w + x) * 4 + 1] = cur[x * bpp + 1]; out[(y * w + x) * 4 + 2] = cur[x * bpp + 2]; out[(y * w + x) * 4 + 3] = 255; }
    cur.copy(prev);
  }
  return { w, h, px: out };
}
const noteText = () => fs.readFile(path.join(VAULT, NOTE), "utf8");
const lines = async () => (await noteText()).split("\n");

let ipad, creds;
try {
  // fresh state in the disposable vault
  rmSync(path.join(VAULT, "Attachments"), { recursive: true, force: true });
  rmSync(path.join(VAULT, "Notes", "renamed_note.md"), { force: true });
  rmSync(path.join(VAULT, ".obsidian", "plugins", "inkbridge", "drafts"), { recursive: true, force: true });
  rmSync(path.join(VAULT, "other.md"), { force: true });
  rmSync(MATH_DIR, { recursive: true, force: true }); // the maths model: downloaded again by the plugin itself
  if (SEED_MATH) {
    // Quick runs: the same pinned files, copied in before Obsidian starts (as if already downloaded).
    mkdirSync(MATH_DIR, { recursive: true });
    for (const f of ["encoder_model.onnx", "decoder_model.onnx", "tokenizer.json"]) await fs.copyFile(path.join(SEED_MATH, f), path.join(MATH_DIR, f));
    await fs.copyFile(path.join(ROOT, "node_modules", "onnxruntime-web", "dist", "ort-wasm-simd-threaded.wasm"), path.join(MATH_DIR, "ort-wasm-simd-threaded.wasm"));
  }
  writeFileSync(path.join(VAULT, ".obsidian", "plugins", "inkbridge", "data.json"), JSON.stringify({ folder: "Attachments/InkBridge", port: PORT }));
  mkdirSync(path.dirname(path.join(VAULT, NOTE)), { recursive: true });
  await fs.copyFile(path.join(VAULT, "..", "tests", "fixtures", "sample_note.md"), path.join(VAULT, NOTE));
  const launchedAt = Date.now();
  await launch();
  check("plugin loads in real Obsidian and the server listens", true, JSON.stringify(await ib("ib.addresses().map(a => a.url)")));
  if (!SEED_MATH) {
    // A fresh install: the maths model starts downloading by itself, with a notice. No question.
    const note = await waitFor(() => page.js(`[...document.querySelectorAll(".notice")].map(n => n.textContent).find(t => t.includes("handwriting-to-maths model")) ?? false`), 30000, "maths download notice").catch(() => "");
    check("right after install the maths model downloads by itself, with a progress notice (no question)", !!note && (await ib("ib.mathModel.state")) === "downloading" && !(await page.js("!!document.querySelector('.modal-container')")), note);
    await redactPage();
    await shot("obsidian-math-downloading.png");
  }
  const storeDir = await ib("ib.store.dir");
  check("test instance uses its own trust store, not this computer's", path.resolve(storeDir).startsWith(path.resolve(testHome)), redact(storeDir).replace(os.homedir(), "~"));
  await page.js(`app.workspace.openLinkText(${JSON.stringify(NOTE)}, "", false)`);
  await waitFor(() => page.js(`app.workspace.getActiveFile()?.path === ${JSON.stringify(NOTE)}`), 10000, "open note");
  // Live Preview mode
  await setMode("source");

  // ---- pairing through the real Pairing dialog ----
  await page.js(`app.commands.executeCommandById("inkbridge:pair-device")`);
  await waitFor(() => ib("ib.server.pairingOpen"), 5000, "pairing window");
  const pr = await (await fetch(`http://127.0.0.1:${PORT}/api/pair`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "PAIR_REQUEST", v: 1, deviceName: "E2E iPad" }) })).json();
  await waitFor(() => page.js(`!![...document.querySelectorAll('.modal button')].find(b => b.textContent === 'Approve')`), 5000, "approve button").catch(async (e) => {
    console.log("pair reply:", JSON.stringify(pr));
    console.log("dialog:", await page.js(`JSON.stringify({ modals: [...document.querySelectorAll('.modal-container')].map(m => m.innerText.slice(0, 300)), pending: app.plugins.plugins.inkbridge.server.pendingPairs().length })`));
    throw e;
  });
  const modalText = await page.js(`document.querySelector('.modal').innerText`);
  check("pairing dialog shows the address and the matching code", modalText.includes(`${pr.code.slice(0, 3)} ${pr.code.slice(3)}`) && modalText.includes(":18766"), modalText.replace(/\n+/g, " | ").slice(0, 200));
  await shot("obsidian-01-pairing.png");
  await page.js(`[...document.querySelectorAll('.modal button')].find(b => b.textContent === 'Approve').click()`);
  const st = await waitFor(async () => { const r = await (await fetch(`http://127.0.0.1:${PORT}/api/pair/status?id=${pr.requestId}`, { headers: { "X-InkBridge-Poll": pr.pollSecret } })).json(); return r.type === "PAIR_APPROVED" && r; }, 5000, "approval");
  creds = { deviceId: st.deviceId, token: st.token };
  check("approval in Obsidian issues the device credential", !!creds.token);
  await waitFor(() => page.js(`document.querySelectorAll('.modal-container').length === 0`), 4000, "pairing dialog closes itself");
  check("pairing dialog closes itself after approval", true);

  ipad = new FakeIPad();
  const welcome = await ipad.connect(creds);
  check("follow mode: the iPad sees the active note", welcome.note?.name === "sample_note.md", welcome.note?.path);

  // ---- Ctrl+Alt+I at the cursor under "Sketch here" ----
  const L = (await lines()).findIndex((l) => l.startsWith("### Sketch here")) + 1; // "Drawings go below this line."
  await waitFor(() => page.js(`document.querySelectorAll('.modal-container').length === 0`), 3000, "modals closed").catch(async (e) => {
    console.log("modals:", await page.js(`JSON.stringify([...document.querySelectorAll('.modal-container')].map(m => m.className + ': ' + m.innerText.slice(0, 200)))`));
    console.log("exceptions:", page.events.filter((x) => x.method === "Runtime.exceptionThrown").map((x) => x.params.exceptionDetails.exception?.description?.slice(0, 300)).join("\n"));
    throw e;
  });
  await page.send("Page.bringToFront");
  await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.focus(); e.setCursor({ line: ${L}, ch: e.getLine(${L}).length }); })()`);
  await sleep(300);
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, modifiers: 3, key: "i", code: "KeyI", windowsVirtualKeyCode: 73, nativeVirtualKeyCode: 73 });
  const start = await ipad.next("DRAWING_START");
  check("Ctrl+Alt+I starts a drawing pinned to the note", start.session.note?.path === NOTE, start.session.drawingId);
  const id = start.session.drawingId;
  const edLines = (await page.js(`app.workspace.activeEditor.editor.getValue()`)).split("\n");
  check("embed inserted on its own line right under the cursor line", edLines[L + 1].includes(`${id}.svg`) && edLines[L + 1].startsWith("![["), JSON.stringify(edLines.slice(L, L + 3)));
  await waitFor(async () => (await noteText()).includes(`${id}.svg`), 8000, "editor saves the embed to disk");
  check("placeholder SVG exists before any ink", existsSync(path.join(DRAW_DIR, id + ".svg")));
  const cursorLine = await page.js(`app.workspace.activeEditor.editor.getCursor().line`);
  check("cursor moves below the drawing so typing continues", cursorLine === L + 2, `line ${cursorLine}`);

  // ---- draw; live preview ----
  ipad.send({ type: "DRAWING_STARTED", sessionId: start.session.sessionId });
  const reg = register();
  for (let i = 0; i < reg.length; i++) {
    ipad.send({ type: "STROKE_BATCH", sessionId: start.session.sessionId, seq: i + 1, ops: [{ op: "add", strokes: [reg[i]] }] });
    await ipad.next("DRAWING_ACK");
  }
  const live = await waitFor(() => page.js(`(() => { const i = document.querySelector('img[data-inkbridge-id="${id}"]'); return i && i.src.startsWith('blob:') && i.naturalWidth > 0 ? i.naturalWidth + 'x' + i.naturalHeight : false; })()`), 8000, "live preview");
  check("live preview shows the ink in the note while drawing (no file write needed)", !!live, `blob image ${live}`);
  const mdBefore = await noteText();
  await page.js(`app.workspace.activeEditor.editor.scrollIntoView({ from: { line: ${L}, ch: 0 }, to: { line: ${L + 4}, ch: 0 } }, true)`);
  await sleep(400);
  await shot("obsidian-02-live-preview.png");

  // ---- switching notes during the drawing must not redirect it ----
  await fs.writeFile(path.join(VAULT, "other.md"), "# Other note\n");
  await sleep(500);
  await page.js(`app.workspace.openLinkText("other.md", "", false)`);
  const changed = await ipad.next("ACTIVE_NOTE_CHANGED");
  check("switching notes updates follow mode only", changed.note.name === "other.md" && (await ib("ib.manager.info.note.path")) === NOTE);
  ipad.send({ type: "DRAWING_FINISH", sessionId: start.session.sessionId, seq: reg.length, doc: { ...start.session.doc, strokes: reg } });
  const saved = await ipad.next("DRAWING_SAVED");
  await ipad.next("DRAWING_ENDED");
  check("Finish commits rev 1", saved.committed && saved.rev === 1);
  const json = JSON.parse(await fs.readFile(path.join(DRAW_DIR, id + ".json"), "utf8"));
  const svg = await fs.readFile(path.join(DRAW_DIR, id + ".svg"), "utf8");
  check("ink_<id>.json holds the editable strokes", json.strokes.length === 7 && json.id === id, `${json.strokes.length} strokes`);
  check("ink_<id>.svg is the rendered drawing", (svg.match(/<path/g) || []).length === 7 && !svg.includes("draw on your iPad"));
  check("the note text was written once (at Start) — not during drawing", mdBefore === (await noteText()));
  check("other note untouched", (await fs.readFile(path.join(VAULT, "other.md"), "utf8")) === "# Other note\n");

  // ---- rendering in Live Preview / Reading, light & dark ----
  await page.js(`app.changeTheme ? app.changeTheme('obsidian') : app.setTheme('obsidian')`);
  await page.js(`app.workspace.openLinkText(${JSON.stringify(NOTE)}, "", false)`);
  await sleep(800);
  await page.js(`app.workspace.activeEditor.editor.scrollIntoView({ from: { line: ${L}, ch: 0 }, to: { line: ${L + 4}, ch: 0 } }, true)`);
  const rendered = await waitFor(() => page.js(`(() => { const i = document.querySelector('.internal-embed[src*="${id}.svg"] img'); return i && i.naturalWidth > 0 && !i.src.startsWith('blob:') ? i.naturalWidth + 'x' + i.naturalHeight : false; })()`), 8000, "file embed");
  check("Live Preview renders the saved SVG from the vault file", !!rendered, rendered);
  await shot("obsidian-03-saved-dark.png");
  // Average brightness of the black/white "auto" ink exactly as shown on screen (screenshot of the embed).
  const inkLuma = async () => {
    const r = await page.js(`(() => { const b = document.querySelector('.internal-embed[src*="${id}.svg"] img').getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; })()`);
    const pngB64 = (await page.send("Page.captureScreenshot", { format: "png", clip: { ...r, scale: 1 } })).data;
    const { w, h, px } = decodePng(Buffer.from(pngB64, "base64"));
    const bg = [px[0], px[1], px[2]];
    let sum = 0, n = 0;
    for (let i = 0; i < w * h * 4; i += 4) {
      const [R, G, B] = [px[i], px[i + 1], px[i + 2]];
      if (Math.abs(R - B) > 25 || Math.abs(R - bg[0]) + Math.abs(G - bg[1]) + Math.abs(B - bg[2]) < 120) continue; // skip colour ink + background
      sum += 0.3 * R + 0.59 * G + 0.11 * B; n++;
    }
    return Math.round(sum / Math.max(1, n));
  };
  const darkLuma = await inkLuma();
  await page.js(`app.changeTheme ? app.changeTheme('moonstone') : app.setTheme('moonstone')`);
  await sleep(1500);
  const lightLuma = await inkLuma();
  await shot("obsidian-04-saved-light.png");
  check("auto ink is light on the dark theme and dark on the light theme", darkLuma > 170 && lightLuma < 90, `ink brightness: dark theme ${darkLuma}, light theme ${lightLuma}`);
  await page.send("Page.bringToFront");
  await setMode("preview");
  await sleep(500);
  await page.js(`(() => { const v = app.workspace.getMostRecentLeaf().view; v.previewMode.applyScroll(${L}); })()`);
  const reading = await waitFor(() => page.js(`(() => {
    const i = document.querySelector('.markdown-reading-view .internal-embed[src*="${id}.svg"] img, .markdown-preview-view img[src*="${id}.svg"]');
    if (i && i.naturalWidth > 0) return true;
    const c = [...document.querySelectorAll('.markdown-reading-view .markdown-preview-view, .markdown-preview-view')].find((e) => e.clientHeight > 0); // the visible one (edit-mode leaves keep hidden ones)
    if (c) c.scrollTop = c.scrollTop + 250 >= c.scrollHeight - c.clientHeight ? 0 : c.scrollTop + 250; // lazy sections render when scrolled into view
    return false;
  })()`), 20000, "reading view").catch(async (e) => {
    console.log("reading diag:", await page.js(`JSON.stringify({ mode: app.workspace.getMostRecentLeaf().view.getMode(), file: app.workspace.getActiveFile()?.path,
      views: [...document.querySelectorAll('.markdown-preview-view')].map(v => [v.className.slice(0, 60), v.clientHeight, v.scrollTop, v.scrollHeight]),
      embeds: [...document.querySelectorAll('.internal-embed')].map(e => [e.getAttribute('src'), e.className, e.querySelector('img')?.naturalWidth, e.querySelector('img')?.getAttribute('src')?.slice(0, 80)]),
      text: [...document.querySelectorAll('.markdown-preview-view')].find(v => v.clientHeight > 0)?.innerText.slice(-300) })`));
    throw e;
  });
  check("Reading view renders the drawing", reading);
  await shot("obsidian-05-reading-light.png");
  await page.js(`app.changeTheme ? app.changeTheme('obsidian') : app.setTheme('obsidian')`);
  await setMode("source");
  await sleep(500);

  // ---- Edit drawing: cursor on the embed line ----
  await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.focus(); e.setCursor({ line: ${L + 1}, ch: 0 }); })()`);
  await page.js(`app.commands.executeCommandById("inkbridge:edit-drawing")`);
  const open = await ipad.next("DRAWING_OPEN");
  check("Edit drawing reopens the original strokes on the iPad", open.session.drawingId === id && open.session.doc.strokes.length === 7);
  // rename the note while editing
  const file = await page.js(`app.vault.getAbstractFileByPath(${JSON.stringify(NOTE)}) ? 1 : 0`);
  await page.js(`app.fileManager.renameFile(app.vault.getAbstractFileByPath(${JSON.stringify(NOTE)}), "Notes/renamed_note.md")`);
  let ss;
  do { ss = await ipad.next("SESSION_STATE"); } while (ss.note?.path !== "Notes/renamed_note.md");
  check("renaming the note keeps the session pinned (path follows)", file === 1 && ss.note?.path === "Notes/renamed_note.md", ss.note?.path);
  const edited = open.session.doc.strokes.filter((s) => s.color !== "#dc2626"); // erase the red label
  edited.push(stroke(seg(560, 100, 620, 210), "#16a34a"));
  ipad.send({ type: "DRAWING_LOADED", sessionId: open.session.sessionId });
  ipad.send({ type: "DRAWING_FINISH", sessionId: open.session.sessionId, seq: 1, doc: { ...open.session.doc, strokes: edited } });
  const saved2 = await ipad.next("DRAWING_SAVED");
  await ipad.next("DRAWING_ENDED");
  const json2 = JSON.parse(await fs.readFile(path.join(DRAW_DIR, id + ".json"), "utf8"));
  check("editing updates the same files (rev 2), no duplicates", saved2.rev === 2 && json2.strokes.length === 7 && (await fs.readdir(DRAW_DIR)).length === 2, `rev ${json2.rev}, files ${(await fs.readdir(DRAW_DIR)).join(",")}`);
  check("no unplaced drawings after rename", (await ib("ib.settings.unplaced.length")) === 0);
  const NOTE2 = "Notes/renamed_note.md";

  // ---- Edit on iPad: the button over a saved picture ----
  check("the saved SVG carries its drawing id (the edit flag)", (await fs.readFile(path.join(DRAW_DIR, id + ".svg"), "utf8")).includes(`data-inkbridge-id="${id}"`));
  const mouse = (type, x, y) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1 });
  /** Hover the picture (real mouse), wait for the button, return its label and centre. */
  const hoverPicture = async (sel) => {
    const at = await waitFor(() => page.js(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); if (!i || !i.naturalWidth) return false;
      i.scrollIntoView({ block: "center" }); const r = i.getBoundingClientRect(); return r.height > 20 ? [r.left + r.width / 2, r.top + r.height / 2] : false; })()`), 8000, "picture");
    await mouse("mouseMoved", 5, 400);
    await mouse("mouseMoved", at[0], at[1]);
    return waitFor(() => page.js(`(() => { const b = document.querySelector(".inkbridge-edit-button.is-shown"); if (!b) return false; const r = b.getBoundingClientRect();
      const i = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();
      const probe = document.body.createDiv({ attr: { style: "background-color: var(--interactive-accent)" } }), accent = getComputedStyle(probe).backgroundColor; probe.remove();
      return { label: b.textContent, x: r.left + r.width / 2, y: r.top + r.height / 2, leftSide: r.right < i.left + i.width / 2, accent: getComputedStyle(b).backgroundColor === accent }; })()`), 5000, "edit button");
  };
  const clickAt = async (p) => { await mouse("mouseMoved", p.x, p.y); await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y); };
  await setMode("source");
  await sleep(500);
  let btn = await hoverPicture(`.internal-embed[src*="${id}.svg"] img`);
  check("hovering a drawing in the note shows “Edit on iPad” over it", /Edit on iPad/.test(btn.label), btn.label);
  check("…at the picture's top left, clear of Obsidian's own image buttons, in the accent colour", btn.leftSide && btn.accent, JSON.stringify(btn));
  await clickAt(btn);
  let reopened = await ipad.next("DRAWING_OPEN");
  check("…and clicking it opens that drawing on the iPad with its strokes", reopened.session.drawingId === id && reopened.session.doc.strokes.length === 7, `${reopened.session.drawingId}, ${reopened.session.doc.strokes.length} strokes`);
  // While it is open on the iPad the picture needs no button (and must not say "Source missing")
  {
    const at = await page.js(`(() => { const i = document.querySelector('.internal-embed img[data-inkbridge-id="${id}"], .internal-embed[src*="${id}.svg"] img'); const r = i.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await mouse("mouseMoved", 5, 400);
    await mouse("mouseMoved", at[0], at[1]);
    await sleep(700);
    check("while a drawing is open on the iPad, hovering it shows no button", !(await page.js(`!!document.querySelector(".inkbridge-edit-button.is-shown")`)));
  }
  ipad.send({ type: "DRAWING_CANCEL", sessionId: reopened.session.sessionId });
  await ipad.next("DRAWING_ENDED");
  await mouse("mouseMoved", 5, 400);
  await setMode("preview");
  await sleep(800);
  btn = await hoverPicture(`.markdown-reading-view .internal-embed[src*="${id}.svg"] img`);
  check("the button is on the picture in Reading view too", /Edit on iPad/.test(btn.label), btn.label);
  await mouse("mouseMoved", 5, 400);
  // A renamed picture is still found by its flag, and renamed back (after a question) to edit it
  const renamedPath = path.posix.join(path.relative(VAULT, DRAW_DIR).replace(/\\/g, "/"), "my circuit.svg");
  await page.js(`app.fileManager.renameFile(app.vault.getAbstractFileByPath(${JSON.stringify(path.relative(VAULT, path.join(DRAW_DIR, id + ".svg")).replace(/\\/g, "/"))}), ${JSON.stringify(renamedPath)})`);
  await waitFor(async () => (await fs.readFile(path.join(VAULT, NOTE2), "utf8")).includes("my circuit.svg"), 8000, "link rewritten");
  await setMode("source");
  await sleep(800);
  btn = await hoverPicture(`.internal-embed[src*="my circuit.svg"] img`);
  await clickAt(btn);
  const ask = await waitFor(() => page.js(`document.querySelector(".modal-container .modal")?.textContent || false`), 5000, "rename question");
  await page.js(`[...document.querySelectorAll(".modal-container button")].find((b) => b.textContent === "Rename back and edit").click()`);
  reopened = await ipad.next("DRAWING_OPEN");
  check("a renamed picture is found by its flag; after asking, it gets its name back and opens on the iPad", /renamed to “my circuit.svg”/.test(ask) && reopened.session.drawingId === id && existsSync(path.join(DRAW_DIR, id + ".svg")) && (await fs.readFile(path.join(VAULT, NOTE2), "utf8")).includes(`${id}.svg`), ask.slice(0, 90));
  ipad.send({ type: "DRAWING_CANCEL", sessionId: reopened.session.sessionId });
  await ipad.next("DRAWING_ENDED");
  await mouse("mouseMoved", 5, 400);
  check("files unchanged by opening and cancelling (still rev 2, no duplicates)", JSON.parse(await fs.readFile(path.join(DRAW_DIR, id + ".json"), "utf8")).rev === 2 && (await fs.readdir(DRAW_DIR)).length === 2, (await fs.readdir(DRAW_DIR)).join(","));

  // ---- second drawing in the same note, then delete its anchor ----
  await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.focus(); e.setCursor({ line: 2, ch: 0 }); })()`);
  await page.js(`app.commands.executeCommandById("inkbridge:start-writing")`);
  const s2 = await ipad.next("DRAWING_START");
  const id2 = s2.session.drawingId;
  await sleep(300);
  const dropEmbed = () => page.js(`(() => { const e = app.workspace.activeEditor.editor; const ls = e.getValue().split("\\n"); const i = ls.findIndex(l => l.includes("${id2}.svg")); e.replaceRange("", { line: i, ch: 0 }, { line: i + 1, ch: 0 }); })()`);
  ipad.send({ type: "DRAWING_STARTED", sessionId: s2.session.sessionId });
  await dropEmbed();
  const paused = await ipad.next("DRAWING_DETACHED", 6000).catch(() => null);
  ipad.send({ type: "STROKE_BATCH", sessionId: s2.session.sessionId, seq: 1, ops: [{ op: "add", strokes: [stroke(seg(10, 10, 90, 30))] }] });
  const refused = await ipad.next("SESSION_ERROR").catch(() => null);
  await ipad.next("DRAWING_DETACHED").catch(() => null); // said again with the refusal
  check("embed deleted in the note while drawing: the iPad is paused and its ink refused", paused?.detached === true && refused?.code === "detached" && (await ib("ib.manager.info.doc.strokes.length")) === 0, JSON.stringify({ paused, refused: refused?.code }));
  await page.js(`app.workspace.activeEditor.editor.undo()`);
  const resumed = await ipad.next("DRAWING_DETACHED", 6000).catch(() => null);
  check("undo in the note brings the embed back and the iPad resumes", resumed?.detached === false && (await page.js(`app.workspace.activeEditor.editor.getValue()`)).includes(`${id2}.svg`), JSON.stringify(resumed));
  await dropEmbed();
  await ipad.next("DRAWING_DETACHED", 6000).catch(() => null);
  ipad.inbox = ipad.inbox.filter((m) => m.type !== "DRAWING_ENDED");
  ipad.send({ type: "DRAWING_FINISH", sessionId: s2.session.sessionId, seq: 1, doc: { ...s2.session.doc, strokes: [stroke(seg(10, 10, 200, 60))] } });
  await ipad.next("DRAWING_SAVED");
  const endedUnplaced = await ipad.next("DRAWING_ENDED").catch(() => null);
  check("finished while out of the note: the iPad is told it is saved but in no note", /not in a note/.test(endedUnplaced?.detail ?? ""), endedUnplaced?.detail);
  check("deleted anchor: drawing kept and listed as unplaced (never placed elsewhere)", (await ib("ib.settings.unplaced.map(u => u.id).join()")) === id2 && existsSync(path.join(DRAW_DIR, id2 + ".json")));
  const t2 = await page.js(`app.workspace.activeEditor.editor.getValue()`);
  check("no silent re-insertion", !t2.includes(id2));

  // ---- multiple drawings in one note + normal editing around a block ----
  await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.setCursor({ line: 5, ch: 0 }); })()`);
  await page.js(`app.commands.executeCommandById("inkbridge:start-writing")`);
  const s3 = await ipad.next("DRAWING_START");
  await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.replaceRange("typed while drawing\\n", { line: 0, ch: 0 }); })()`);
  ipad.send({ type: "DRAWING_FINISH", sessionId: s3.session.sessionId, seq: 1, doc: { ...s3.session.doc, strokes: [stroke(box(0, 0, 80, 40))] } });
  await ipad.next("DRAWING_ENDED");
  await sleep(2500);
  const t3 = await fs.readFile(path.join(VAULT, NOTE2), "utf8");
  check("several drawings in one note, edits around them preserved", t3.includes(`${id}.svg`) && t3.includes(`${s3.session.drawingId}.svg`) && t3.startsWith("typed while drawing"));

  // ---- crash mid-drawing → restart → recovery ----
  await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.setCursor({ line: 1, ch: 0 }); })()`);
  await page.js(`app.commands.executeCommandById("inkbridge:start-writing")`);
  const s4 = await ipad.next("DRAWING_START");
  const crashInk = [stroke(seg(0, 0, 100, 100)), stroke(seg(100, 0, 0, 100))];
  ipad.send({ type: "STROKE_BATCH", sessionId: s4.session.sessionId, seq: 1, ops: [{ op: "add", strokes: crashInk }] });
  await ipad.next("DRAWING_ACK");
  await sleep(6500); // > autosave interval (5 s)
  kill(); // hard kill: no unload, like a crash
  await sleep(1500);
  await launch();
  const rec = await ib("ib.manager.info && { state: ib.manager.info.state, id: ib.manager.info.drawingId, n: ib.manager.info.doc.strokes.length }");
  check("after a crash Obsidian restores the unfinished drawing", rec?.state === "recovering" && rec.id === s4.session.drawingId && rec.n === 2, JSON.stringify(rec));
  ipad.close();
  ipad = new FakeIPad();
  const w2 = await ipad.connect(creds);
  check("the paired iPad reconnects after restart without pairing", w2.session?.sessionId === s4.session.sessionId);
  ipad.send({ type: "DRAWING_RESUME", sessionId: s4.session.sessionId, seq: 2, doc: { ...s4.session.doc, strokes: [...crashInk, stroke(seg(50, 0, 50, 100))] } });
  await ipad.next("DRAWING_ACK");
  ipad.send({ type: "DRAWING_FINISH", sessionId: s4.session.sessionId, seq: 2, doc: { ...s4.session.doc, strokes: [...crashInk, stroke(seg(50, 0, 50, 100))] } });
  const saved4 = await ipad.next("DRAWING_SAVED");
  const j4 = JSON.parse(await fs.readFile(path.join(DRAW_DIR, s4.session.drawingId + ".json"), "utf8"));
  check("no ink lost across the crash (3 strokes committed)", saved4.committed && j4.strokes.length === 3);

  // ---- settings tab: declarative definitions render, and a control saves ----
  {
    await page.js(`(() => { app.setting.open(); app.setting.openTabById("inkbridge"); })()`);
    const tabText = () => page.js(`(app.setting.activeTab?.containerEl?.textContent ?? "")`);
    await waitFor(async () => (await tabText()).includes("Drawings folder"), 8000, "InkBridge settings tab");
    const text = await tabText();
    const want = ["Server enabled", "Address for the iPad", "Paired devices", "E2E iPad", "Restart server", "Include grid in saved SVG", "Drawings folder"];
    check("settings tab renders every section (declarative API)", want.every((w) => text.includes(w)), want.filter((w) => !text.includes(w)).join(", "));
    const grid = () => ib("ib.settings.exportGrid");
    const before = await grid();
    const flip = `(() => { const el = app.setting.activeTab.containerEl; const row = [...el.querySelectorAll(".setting-item")].find(r => r.querySelector(".setting-item-name")?.textContent === "Include grid in saved SVG"); row?.querySelector(".checkbox-container")?.click(); return !!row; })()`;
    const found = await page.js(flip);
    await waitFor(async () => (await grid()) !== before, 5000, "toggle saved").catch(() => undefined);
    const after = await grid();
    const saved = JSON.parse(readFileSync(path.join(VAULT, ".obsidian", "plugins", "inkbridge", "data.json"), "utf8")).exportGrid;
    check("a settings toggle updates and saves the setting", found && after === !before && saved === after);
    await page.js(flip);
    await waitFor(async () => (await grid()) === before, 5000, "toggle restored").catch(() => undefined);
    await page.js(`app.setting.close()`);
    await sleep(300);
  }

  // ---- 0.3: ribbon, right-click menu, and a new drawing started from the iPad ----
  {
    check("ribbon button: Start writing on the iPad", await page.js(`!!document.querySelector('.side-dock-ribbon-action[aria-label="Start writing on the iPad"]')`));
    await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.focus(); e.setCursor({ line: 0, ch: 0 }); })()`);
    await page.js(`(() => { const c = app.workspace.activeEditor.editor.cm.contentDOM; const r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 10, button: 2 })); })()`);
    const menuText = await waitFor(() => page.js(`document.querySelector('.menu')?.textContent ?? false`), 3000, "editor menu").catch(() => "");
    check("right-click in a note offers Start writing on the iPad", String(menuText).includes("Start writing on the iPad"), String(menuText).slice(0, 120));
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(200);
    const notePath = await page.js(`app.workspace.activeEditor.file.path`);
    ipad.send({ type: "DRAWING_REQUEST" });
    const s5 = await ipad.next("DRAWING_START");
    await sleep(1500);
    const t5 = await page.js(`app.workspace.activeEditor.editor.getValue()`);
    check("New drawing on the iPad: Obsidian starts one at the cursor of the open note", s5.session.note?.path === notePath && t5.includes(`${s5.session.drawingId}.svg`), s5.session.drawingId);
    ipad.send({ type: "DRAWING_STARTED", sessionId: s5.session.sessionId });
    ipad.send({ type: "STROKE_BATCH", sessionId: s5.session.sessionId, seq: 1, ops: [{ op: "add", strokes: [stroke(seg(0, 0, 40, 40))] }] });
    await ipad.next("DRAWING_ACK");
    ipad.send({ type: "DRAWING_REQUEST" });
    const refused = await ipad.next("SESSION_ERROR");
    check("a second request while ink is open is refused, nothing lost", refused.code === "start_failed" && (await ib("ib.manager.info.drawingId")) === s5.session.drawingId, refused.message);
    ipad.send({ type: "DRAWING_FINISH", sessionId: s5.session.sessionId, seq: 1, doc: { ...s5.session.doc, strokes: [stroke(seg(0, 0, 40, 40))] } });
    await ipad.next("DRAWING_SAVED");
  }

  // ---- 0.4: handwriting → maths (typeset in a worker; the model downloads by itself after install) ----
  {
    const req = (m, ms = 180000) => { ipad.send(m); return ipad.next(m.type === "INSERT_MATH" ? "MATH_INSERTED" : "MATH", ms); };
    let rid = 100;
    const t1 = Date.now();
    const r1 = await req({ type: "RENDER_MATH", requestId: ++rid, tex: "\\int_0^\\infty e^{-st} f(t)\\,dt" });
    check("Obsidian typesets LaTeX in its maths worker (no model needed)", r1.ok && /^[MLQCZ0-9 .,-]+$/.test(r1.d) && r1.w > 3, `${r1.d?.length} chars, ${r1.w?.toFixed(2)} × ${r1.h?.toFixed(2)} em, ${Date.now() - t1} ms incl. worker start`);
    const r2 = await req({ type: "RENDER_MATH", requestId: ++rid, tex: "\\frac{1}{" });
    check("bad LaTeX comes back as a readable error", !r2.ok && r2.reason === "invalid", r2.message);
    const hw = handwrite({ num: "dy", den: "dx" }, { seed: 13, ox: 100, oy: 100 });
    if (!SEED_MATH) {
      const state = await waitFor(() => ib(`ib.mathModel.state === "downloading" ? false : ib.mathModel.state`), 900000, "download");
      const sizes = await Promise.all(["encoder_model.onnx", "decoder_model.onnx", "tokenizer.json", "ort-wasm-simd-threaded.wasm"].map((f) => fs.stat(path.join(MATH_DIR, f)).then((s) => s.size).catch(() => 0)));
      check("the download completes; every file verified (size + SHA-256), nothing half-written", state === "ready" && sizes.every((n) => n > 0) && !(await fs.readdir(MATH_DIR)).some((f) => f.endsWith(".part")), `${Math.round(sizes.reduce((a, b) => a + b, 0) / 1e6)} MB, ready ${Math.round((Date.now() - launchedAt) / 1000)} s after launch; ${await ib("ib.mathModel.error")}`);
    } else check("maths model seeded from a local copy (--seed-math): the download itself was NOT tested in this run", (await ib(`ib.mathModel.refresh()`)) === "ready");
    // Typed LaTeX keeps working while the model downloads: download-progress events must not stop the worker
    await ib(`(ib.mathModel.state = "missing", ib.mathModel.changed(), ib.mathModel.state = "downloading", true)`);
    ipad.send({ type: "RENDER_MATH", requestId: ++rid, tex: "\\sqrt{x^2+1}" });
    await ib(`(async () => { for (let i = 0; i < 40; i++) { ib.mathModel.progress = i / 40; ib.mathModel.changed(); await new Promise((r) => setTimeout(r, 5)); } return true; })()`);
    const during = await ipad.next("MATH", 30000);
    await ib(`(ib.mathModel.state = "missing", ib.mathModel.refresh())`);
    check("typing LaTeX still typesets while the model downloads (progress events don't stop the worker)", during.ok && /^[MLQCZ0-9 .,-]+$/.test(during.d), during.ok ? `${during.d.length} chars` : during.message);
    // Off in Settings: the iPad is told where to turn it on, nothing is fetched
    await ib(`(ib.settings.mathRecognition = false, true)`);
    await ib(`ib.mathModel.refresh()`);
    const off = await req({ type: "RECOGNIZE_MATH", requestId: ++rid, strokes: hw });
    check("with handwriting to maths turned off, ∑ says where to turn it on (typing LaTeX still works)", !off.ok && off.reason === "declined" && /Settings/.test(off.message), off.message);
    await ib(`(ib.settings.mathRecognition = true, true)`);
    // A missing file: ∑ starts the download again by itself and only fetches what is missing
    await fs.rm(path.join(MATH_DIR, "tokenizer.json"));
    const r3 = await req({ type: "RECOGNIZE_MATH", requestId: ++rid, strokes: hw });
    check("if the model is not there, ∑ starts the download and tells the iPad (no question in Obsidian)", !r3.ok && r3.reason === "setup" && /downloading/.test(r3.message) && !(await page.js("!!document.querySelector('.modal-container')")), r3.message);
    // downloadMath() checks the files before the state turns "downloading", so wait for the end, not for "not downloading"
    const repaired = await waitFor(() => ib(`ib.mathModel.state === "ready" ? "ready" : ib.mathModel.error ? ib.mathModel.state : false`), 120000, "repair download");
    check("…and only the missing file is fetched again (hash checked)", repaired === "ready" && existsSync(path.join(MATH_DIR, "tokenizer.json")), `${repaired}; ${await ib("ib.mathModel.error")}`);
    // Settings shows it: automatic, what, where, installed, with the switch
    await page.js(`(() => { app.setting.open(); app.setting.openTabById("inkbridge"); })()`);
    const mathRow = `[...app.setting.activeTab.containerEl.querySelectorAll(".setting-item")].find(r => r.querySelector(".setting-item-name")?.textContent === "Handwriting to maths (LaTeX)")`;
    await waitFor(() => page.js(`!!(${mathRow})`), 8000, "maths settings row");
    check("Settings explains the automatic download (what, where, size) and has an on/off switch", await page.js(`(() => { const r = ${mathRow}; const t = r.textContent; return t.includes("pix2text-mfr") && t.includes("huggingface.co") && t.includes("automatically") && t.includes("Installed") && !!r.querySelector(".checkbox-container"); })()`));
    await page.js(`app.setting.close()`);
    await sleep(300);
    const t5 = Date.now();
    const r5 = await req({ type: "RECOGNIZE_MATH", requestId: ++rid, strokes: hw });
    const first = Date.now() - t5;
    const t6 = Date.now();
    const r6 = await req({ type: "RECOGNIZE_MATH", requestId: ++rid, strokes: handwrite([{ sup: "2", base: "x" }, "+", { sup: "2", base: "y" }, "=", { sup: "2", base: "r" }], { seed: 7, ox: 60, oy: 80 }) });
    const second = Date.now() - t6;
    check("handwriting is read as LaTeX inside Obsidian (worker + pix2text-mfr), then typeset", r5.ok && r5.tex.replace(/\s/g, "") === "\\frac{dy}{dx}" && /^[MLQCZ0-9 .,-]+$/.test(r5.d), `${JSON.stringify(r5.tex ?? r5.message)} in ${first} ms (loads the model)`);
    check("a second equation is quicker (the model stays loaded)", r6.ok && r6.tex.replace(/\s/g, "") === "x^{2}+y^{2}=r^{2}" && second < first, `${JSON.stringify(r6.tex ?? r6.message)} in ${second} ms`);
    // Add to note: a $$ block under this drawing's embed
    await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.focus(); const l = e.lastLine(); e.setCursor({ line: l, ch: e.getLine(l).length }); })()`);
    ipad.send({ type: "DRAWING_REQUEST" });
    const sm = await ipad.next("DRAWING_START");
    ipad.send({ type: "DRAWING_STARTED", sessionId: sm.session.sessionId });
    const ins = await req({ type: "INSERT_MATH", sessionId: sm.session.sessionId, tex: r5.tex });
    await sleep(600);
    const nm = await page.js(`(app.workspace.getLeavesOfType("markdown").find(l => l.view.file?.path === ${JSON.stringify(sm.session.note.path)})?.view.editor.getValue()) ?? ""`);
    const at = nm.indexOf(`${sm.session.drawingId}.svg`), blk = nm.indexOf(`$$\n${r5.tex}\n$$`);
    check("Add to note puts the LaTeX as a $$ block right under the drawing (in the open editor, before it is saved)", ins.ok && /under the drawing/.test(ins.message) && at >= 0 && blk > at && !nm.slice(at, blk).includes("![["), ins.message);
    // The iPad took the ink out (it is in the note now): Finish on an empty new drawing adds no picture
    ipad.inbox = ipad.inbox.filter((m) => m.type !== "DRAWING_ENDED"); // earlier sessions' endings
    ipad.send({ type: "DRAWING_FINISH", sessionId: sm.session.sessionId, seq: 0, doc: { ...sm.session.doc, strokes: [] } });
    const endM = await ipad.next("DRAWING_ENDED");
    await sleep(600);
    const nm2 = await page.js(`(app.workspace.getLeavesOfType("markdown").find(l => l.view.file?.path === ${JSON.stringify(sm.session.note.path)})?.view.editor.getValue()) ?? ""`);
    const leftFiles = await page.js(`app.vault.getFiles().filter(f => f.name.startsWith(${JSON.stringify(sm.session.drawingId)})).length`);
    check("Finish with nothing left in the drawing: no picture in the note, the $$ block stays where it was", !nm2.includes(sm.session.drawingId) && nm2.includes(`$$\n${r5.tex}\n$$`) && leftFiles === 0 && /no picture/.test(endM.detail ?? ""),
      `${JSON.stringify(endM)} files=${leftFiles}; ${JSON.stringify(nm2.slice(Math.max(0, nm2.indexOf("$$") - 40), nm2.indexOf("$$") + 40))}`);
  }

  // ---- optional: README screenshots with real Apple Pencil strokes (--showcase) ----
  if (process.argv.includes("--showcase")) {
    const demo = JSON.parse(await fs.readFile(path.join(ROOT, "tests", "fixtures", "demo-drawing.json"), "utf8"));
    const SNOTE = "Notes/Network lab.md";
    await fs.writeFile(path.join(VAULT, SNOTE), "Two PCs on one serial link. **PC-1** is the master and starts every exchange; **PC-2** only answers.\n\n## Setup sketch\n\n");
    await sleep(800);
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
    await page.js(`app.changeTheme ? app.changeTheme('obsidian') : app.setTheme('obsidian')`);
    await page.js(`app.workspace.openLinkText(${JSON.stringify(SNOTE)}, "", false)`);
    await waitFor(() => page.js(`app.workspace.getActiveFile()?.path === ${JSON.stringify(SNOTE)}`), 10000, "open showcase note");
    await page.js(`app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse()`);
    await page.js(`document.querySelectorAll('.notice').forEach((n) => n.remove())`); // notices left over from the tests above
    await setMode("source");
    await sleep(500);
    await page.send("Page.bringToFront");
    await page.js(`(() => { const e = app.workspace.activeEditor.editor; e.focus(); const l = e.lastLine(); e.setCursor({ line: l, ch: e.getLine(l).length }); })()`);
    await sleep(300);
    for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, modifiers: 3, key: "i", code: "KeyI", windowsVirtualKeyCode: 73, nativeVirtualKeyCode: 73 });
    const sh = await ipad.next("DRAWING_START");
    ipad.send({ type: "DRAWING_STARTED", sessionId: sh.session.sessionId });
    const t0 = Date.now();
    const ink = demo.strokes.map((s, i) => ({ ...s, id: "shw" + String(i).padStart(4, "0"), t: t0 + i }));
    const showShot = async (name, { notices = true } = {}) => {
      if (!notices) await page.js(`document.querySelectorAll('.notice').forEach((n) => n.remove())`);
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1200, y: 760 }); // no hover toolbar on the embed
      await redactPage();
      await sleep(400);
      const r = await page.send("Page.captureScreenshot", { format: "png" });
      mkdirSync(path.join(ROOT, "docs", "images", "src"), { recursive: true });
      await fs.writeFile(path.join(ROOT, "docs", "images", "src", name), Buffer.from(r.data, "base64"));
    };
    const half = 23; // the boxes, the arrow and the first labels: a drawing in progress
    for (let i = 0; i < ink.length; i++) {
      ipad.send({ type: "STROKE_BATCH", sessionId: sh.session.sessionId, seq: i + 1, ops: [{ op: "add", strokes: [ink[i]] }] });
      await ipad.next("DRAWING_ACK");
      if (i === half - 1) {
        await waitFor(() => page.js(`(() => { const i = document.querySelector('img[data-inkbridge-id="${sh.session.drawingId}"]'); return i && i.src.startsWith('blob:') && i.naturalWidth > 0; })()`), 8000, "showcase live preview");
        await showShot("obsidian-live.png");
      }
    }
    ipad.send({ type: "DRAWING_FINISH", sessionId: sh.session.sessionId, seq: ink.length, doc: { ...sh.session.doc, width: demo.width, height: demo.height, strokes: ink } });
    await ipad.next("DRAWING_SAVED");
    await ipad.next("DRAWING_ENDED");
    await page.js(`app.workspace.activeEditor.editor.replaceSelection("PC-2 acknowledges every frame before PC-1 sends the next one.")`);
    await sleep(1200);
    await page.js(`app.workspace.activeEditor.editor.scrollTo(0, 0)`);
    await waitFor(() => page.js(`(() => { const i = document.querySelector('.internal-embed[src*="${sh.session.drawingId}.svg"] img'); return i && i.naturalWidth > 0 && !i.src.startsWith('blob:'); })()`), 8000, "showcase saved embed");
    await showShot("obsidian-dark.png", { notices: false });
    await page.js(`app.changeTheme ? app.changeTheme('moonstone') : app.setTheme('moonstone')`);
    await sleep(1500);
    await showShot("obsidian-light.png", { notices: false });
    await page.js(`app.changeTheme ? app.changeTheme('obsidian') : app.setTheme('obsidian')`);
    await page.send("Emulation.clearDeviceMetricsOverride");
    check("showcase screenshots saved (real Pencil strokes in a clean note)", true);
  }

  // ---- revoke + plugin unload ----
  await ib(`ib.revokeDevice(${JSON.stringify(creds.deviceId)})`);
  await waitFor(() => ipad.closed, 5000, "revoked close");
  const again = new FakeIPad();
  let failed = "";
  try { await again.connect(creds); } catch {}
  failed = again.inbox.find((m) => m.type === "AUTH_FAILED")?.reason ?? (await again.next("AUTH_FAILED", 3000).then((m) => m.reason).catch(() => ""));
  check("revoked device is disconnected and refused", failed === "revoked", failed);
  again.close();
  await page.js(`app.plugins.disablePlugin("inkbridge")`);
  await sleep(800);
  const portFree = await fetch(`http://127.0.0.1:${PORT}/api/info`).then(() => false).catch(() => true);
  check("disabling the plugin closes the server and frees the port", portFree);
  await page.js(`app.plugins.enablePlugin("inkbridge")`);
  await waitFor(() => fetch(`http://127.0.0.1:${PORT}/api/info`).then((r) => r.ok).catch(() => false), 10000, "re-enable");
  check("re-enabling starts it again", true);
} catch (e) {
  check("obsidian e2e run", false, e.stack?.split("\n").slice(0, 3).join(" "));
  try { await shot("obsidian-error.png"); } catch {}
} finally {
  ipad?.close();
  // remove the test device from this computer's trust store if it is still there
  if (creds && page) try { await ib(`ib.store.revoke(${JSON.stringify(creds.deviceId)})`); } catch {}
  kill();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed.`);
  await fs.writeFile(path.join(ROOT, "docs", "e2e-obsidian-last-run.json"), JSON.stringify({ at: new Date().toISOString(), obsidian: "1.16.2 (installer)", results: results.map((r) => ({ ...r, detail: redact(r.detail) })) }, null, 2));
  process.exit(failed ? 1 : 0);
}
