// README screenshots of the iPad companion: the real page in headless Edge/Chrome, talking to the
// real InkBridge server (PoC host). The demo drawing replays real Apple Pencil strokes
// (tests/fixtures/demo-drawing.json) through synthetic pen events, with their recorded pressure.
// Handwriting -> text uses the real Windows recognizer: words it misreads are left as ink.
//   npm run screenshots   (or: node scripts/screenshots/companion.mjs after a build)
import { spawn } from "child_process";
import { mkdtempSync, promises as fs, existsSync, readFileSync, readdirSync } from "fs";
import os from "os";
import path from "path";
import { connectPage } from "../../tests/e2e/cdp.mjs";

const PORT = 18767, DBG = 9335, W = 1180, H = 820, BAR = 52;
const out = path.resolve("docs/images/src");
const tmp = mkdtempSync(path.join(os.tmpdir(), "inkbridge-shots-"));
const browserPath = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const demo = JSON.parse(readFileSync("tests/fixtures/demo-drawing.json", "utf8"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { try { if (await fn()) return; } catch {} await sleep(120); }
  throw new Error("timeout: " + what);
}

// Fit the demo ink into the canvas: scale it up (it was drawn zoomed in) and centre it.
const all = demo.strokes.flatMap((s) => s.pts.filter((_, i) => i % 3 !== 2));
const xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1);
const S = 1.6;
const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
const ox = (W - (box.x1 - box.x0) * S) / 2 - box.x0 * S;
const oy = BAR + (H - BAR - (box.y1 - box.y0) * S) / 2 - box.y0 * S - 20;
const toScreen = (x, y) => [ox + x * S, oy + y * S];

let server, browser, page;
let log = "";
try {
  if (!browserPath) throw new Error("no Edge/Chrome found");
  await fs.mkdir(out, { recursive: true });
  server = spawn(process.execPath, ["dist/poc-server.cjs", "--auto-approve", "--port", String(PORT), "--vault", path.join(tmp, "vault"), "--store", path.join(tmp, "home"), "--vault-name", "My Vault", "--note", "Notes/Network lab.md"], { stdio: ["pipe", "pipe", "pipe"] });
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  await waitFor(() => log.includes("local:"), 10000, "server");
  browser = spawn(browserPath, ["--headless=new", `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(tmp, "browser")}`, "--no-first-run", `--window-size=${W},${H}`, "--force-device-scale-factor=2", `http://127.0.0.1:${PORT}/`], { stdio: "ignore" });
  await waitFor(async () => (await fetch(`http://127.0.0.1:${DBG}/json`)).ok, 15000, "browser");
  page = await connectPage(DBG, (t) => t.type === "page");
  const { send, js } = page;
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  await send("Page.reload");
  await waitFor(() => js("!!document.getElementById('pairBtn')"), 10000, "page");
  const shot = async (name) => {
    await js("document.getElementById('toast').style.visibility = 'hidden'"); // transient hints would cover the ink
    await sleep(350);
    const r = await send("Page.captureScreenshot", { format: "png" });
    await js("document.getElementById('toast').style.visibility = ''");
    await fs.writeFile(path.join(out, name), Buffer.from(r.data, "base64"));
    console.log("saved", name);
  };
  // a popover with the toolbar above it, for the README tool table
  const popShot = async (id, name) => {
    await js("document.getElementById('toast').style.visibility = 'hidden'");
    await sleep(300);
    const b = await js(`(() => { const r = document.getElementById('${id}').getBoundingClientRect(); return { l: r.left, r: r.right, b: r.bottom }; })()`);
    const x = Math.max(0, b.l - 70), w = Math.min(W - x, b.r - b.l + 140);
    const r = await send("Page.captureScreenshot", { format: "png", clip: { x, y: 0, width: w, height: Math.min(H, b.b + 60), scale: 2 } });
    await fs.writeFile(path.join(out, name), Buffer.from(r.data, "base64"));
    await js("document.getElementById('toast').style.visibility = ''");
    console.log("saved", name);
  };
  const penPath = async (pts) => { // [[x, y, pressure], ...] in screen px
    const ev = (type, [x, y, p], buttons) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1, pointerType: "pen", force: p });
    await ev("mousePressed", pts[0], 1);
    for (const q of pts.slice(1)) await ev("mouseMoved", q, 1);
    await ev("mouseReleased", pts[pts.length - 1], 0);
  };
  const strokePts = (s) => { const r = []; for (let i = 0; i < s.pts.length; i += 3) r.push([...toScreen(s.pts[i], s.pts[i + 1]), Math.max(0.05, s.pts[i + 2] || 0.5)]); return r.length === 1 ? [r[0], [r[0][0] + 0.6, r[0][1] + 0.6, r[0][2]]] : r; };
  const lasso = async (x0, y0, x1, y1) => { // world box around a word -> rounded loop in screen px
    const [a, b] = toScreen(x0, y0), [c, d] = toScreen(x1, y1);
    const cx = (a + c) / 2, cy = (b + d) / 2, rx = (c - a) / 2 + 22, ry = (d - b) / 2 + 22;
    await penPath(Array.from({ length: 41 }, (_, i) => { const t = (i / 40) * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t), 0.5]; }));
  };

  // 1. pair, then the "ready" screen
  await js("document.getElementById('deviceName').value = 'iPad'; document.getElementById('pairBtn').click()");
  await waitFor(() => js("document.getElementById('pair').hidden"), 10000, "pairing");
  await waitFor(() => js("!document.getElementById('idle').hidden"), 10000, "ready screen");
  await shot("ipad-ready.png");

  // 2. Obsidian starts a drawing; replay the real strokes
  server.stdin.write("n\n");
  await waitFor(() => js("document.getElementById('idle').hidden && !document.getElementById('finish').disabled"), 10000, "session");
  await js("document.getElementById('sizeBtn').click()");
  await js("{ const r = document.getElementById('sizeRange'); r.value = '3.5'; r.dispatchEvent(new Event('input')); }");
  await js("document.getElementById('sizeBtn').click()");
  await js("document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-shape=line]').click()");
  await js("document.getElementById('sizeBtn').click()");
  await js("{ const r = document.getElementById('sizeRange'); r.value = '3.5'; r.dispatchEvent(new Event('input')); }");
  await js("document.getElementById('sizeBtn').click()");
  for (const s of demo.strokes.filter((s) => s.kind === "shape")) {
    const [p, q] = strokePts(s);
    await penPath(Array.from({ length: 9 }, (_, i) => [p[0] + ((q[0] - p[0]) * i) / 8, p[1] + ((q[1] - p[1]) * i) / 8, 0.5]));
  }
  await js("document.querySelector('[data-tool=pen]').click()");
  for (const s of demo.strokes.filter((s) => !s.kind)) await penPath(strokePts(s));
  await js("document.querySelectorAll('.pop').forEach(p => p.hidden = true)");
  await shot("ipad-drawing.png");

  // 3. tools: highlighter + palette, thickness, shapes
  await js("document.querySelector('[data-tool=hl]').click()");
  const [hx0, hy] = toScreen(455, 140), [hx1] = toScreen(645, 140);
  await penPath(Array.from({ length: 21 }, (_, i) => [hx0 + ((hx1 - hx0) * i) / 20, hy + Math.sin(i / 3) * 1.5, 0.5]));
  await shot("ipad-before-text.png");
  await js("document.getElementById('paletteBtn').click()");
  await shot("ipad-palette.png");
  await popShot("palettePop", "pop-palette.png");
  await js("document.getElementById('paletteBtn').click()");
  await js("document.querySelector('[data-tool=pen]').click(); document.getElementById('sizeBtn').click()");
  await shot("ipad-thickness.png");
  await popShot("sizePop", "pop-thickness.png");
  await js("document.getElementById('sizeBtn').click()");
  await js("document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-tool=shape]').click()");
  await shot("ipad-shapes.png");
  await popShot("shapePop", "pop-shapes.png");
  await js("document.querySelector('[data-shape=line]').click(); document.querySelector('[data-tool=pen]').click()");

  // 4. handwriting -> text (real Windows recognizer)
  const words = [
    { want: /^master$/i, box: [455, 90, 645, 148], font: "kalam", shot: "ipad-text-panel.png" },
    { want: /^sl[ao]ve$/i, box: [815, 90, 910, 125], font: "kalam" },
    { want: /^pc-?1$/i, box: [510, 278, 622, 340], font: "kalam" },
    { want: /^pc-?2$/i, box: [855, 282, 963, 337], font: "kalam", fix: "PC-2" },
  ];
  await js("document.getElementById('textTool').click()");
  const report = [];
  for (const w of words) {
    await lasso(...w.box);
    await waitFor(() => js("!document.getElementById('textSheet').hidden && !document.getElementById('textInput').disabled"), 25000, "recognition");
    const text = (await js("document.getElementById('textInput').value")).trim();
    report.push(text);
    if (!w.want.test(text)) { await js("document.getElementById('textCancel').click()"); console.log(`left as ink: recognizer read ${JSON.stringify(text)}`); continue; }
    if (w.fix && text !== w.fix) { // the user's own correction step: edit the recognised text before applying
      await js(`{ const t = document.getElementById('textInput'); t.value = ${JSON.stringify(w.fix)}; t.dispatchEvent(new Event('input')); }`);
      console.log(`corrected ${JSON.stringify(text)} -> ${JSON.stringify(w.fix)} in the text field`);
    }
    await js(`document.querySelector('[data-font=${w.font}]').click()`);
    if (w.shot) await shot(w.shot);
    await js("document.getElementById('textApply').click()");
    await sleep(400);
  }
  await js("document.querySelector('[data-tool=pen]').click()");
  await shot("ipad-text-done.png");
  console.log("recognizer read:", JSON.stringify(report));

  // 5. portrait (iPad mini): the toolbar still fits
  await send("Emulation.setDeviceMetricsOverride", { width: 744, height: 1133, deviceScaleFactor: 2, mobile: false });
  await send("Page.captureScreenshot", { format: "png" }); // headless only lays out when a frame is drawn
  await shot("ipad-portrait.png");

  // Finish: keep the SVG the real renderer wrote, for the banner and diagrams
  await js("document.getElementById('finish').click()");
  const drawDir = path.join(tmp, "vault", "InkBridge");
  const committed = () => { const j = existsSync(drawDir) && readdirSync(drawDir).find((n) => n.endsWith(".json")); return j && JSON.parse(readFileSync(path.join(drawDir, j), "utf8")).rev >= 1; };
  await waitFor(committed, 10000, "saved drawing (rev 1)");
  const svgName = readdirSync(drawDir).find((n) => n.endsWith(".svg"));
  await fs.copyFile(path.join(drawDir, svgName), path.join(out, "demo-final.svg"));
  console.log("saved demo-final.svg");

} catch (e) {
  console.error("FAILED:", e.message, "\n" + log.slice(-2000));
  process.exitCode = 1;
} finally {
  try { page?.close(); } catch {}
  try { browser?.kill(); } catch {}
  try { server?.kill(); } catch {}
}
