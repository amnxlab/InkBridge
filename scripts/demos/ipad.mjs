// README demo recordings of the iPad companion: the real page in headless Edge/Chrome, talking to
// the real InkBridge server (PoC host, the same server code the plugin runs).
//   node scripts/demos/ipad.mjs [scene ...]       (after `npm run build` and the PoC server build)
// Frames go to .demo-rec/<scene>/; scripts/demos/make.mjs turns them into GIFs.
// Handwriting comes from two sources, both disclosed in docs/images/README.md:
//  - tests/fixtures/demo-drawing.json: real Apple Pencil strokes, replayed with their pressure;
//  - tests/fixtures/handwriting.ts: a synthetic stroke font, for the maths formulas.
import { spawn } from "child_process";
import { mkdtempSync, mkdirSync, readFileSync } from "fs";
import os from "os";
import path from "path";
import { NO_THROTTLE, Recorder, actor, browserPath, connect, densify, line, loadTs, loop, sleep, waitFor } from "./lib.mjs";

export const W = 1180, H = 820, BAR = 52;

/** Starts the PoC server + headless browser, pairs, and returns the page tools. */
export async function startIpad({ port = 18768, dbg = 9337, mathModel = process.env.INKBRIDGE_MATH_MODEL, note = "Notes/Lab notebook.md", vaultName = "Engineering notes" } = {}) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "inkbridge-demo-"));
  const browserExe = browserPath();
  if (!browserExe) throw new Error("no Edge/Chrome found");
  const sargs = ["dist/poc-server.cjs", "--auto-approve", "--port", String(port), "--vault", path.join(tmp, "vault"), "--store", path.join(tmp, "home"), "--vault-name", vaultName, "--note", note];
  if (mathModel) sargs.push("--math-model", mathModel);
  const server = spawn(process.execPath, sargs, { stdio: ["pipe", "pipe", "pipe"] });
  let log = "";
  server.stdout.on("data", (d) => (log += d));
  server.stderr.on("data", (d) => (log += d));
  await waitFor(() => log.includes("local:"), 60000, "server");
  // Headless by default (input is injected inside the page, see lib.mjs); DEMO_HEADED=1 parks a real window off-screen.
  const mode = !process.env.DEMO_HEADED ? ["--headless=new"] : ["--window-position=-3000,0", "--disable-features=CalculateNativeWinOcclusion", "--no-default-browser-check"];
  const browser = spawn(browserExe, [...mode, ...NO_THROTTLE, `--remote-debugging-port=${dbg}`, `--user-data-dir=${path.join(tmp, "browser")}`, "--no-first-run", "--hide-scrollbars", `--window-size=${W},${H}`, "--force-device-scale-factor=2", `http://127.0.0.1:${port}/`], { stdio: "ignore" });
  await waitFor(async () => (await fetch(`http://127.0.0.1:${dbg}/json`)).ok, 15000, "browser");
  const page = await connect(dbg, (t) => t.type === "page");
  await page.send("Page.enable");
  await page.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  await page.send("Page.reload");
  await waitFor(() => page.js("!!document.getElementById('pairBtn')"), 10000, "page");
  const a = actor(page);
  await a.overlay();
  const stop = () => { try { page.close(); } catch {} try { browser.kill(); } catch {} try { server.kill(); } catch {} };
  return { page, a, server, tmp, stop, log: () => log, vault: path.join(tmp, "vault"), vaultName };
}

export async function pair(ctx, name = "iPad") {
  const { js } = ctx.page;
  // the page starts on a neutral screen; wait for it to ask for pairing before answering
  await waitFor(() => js("!document.getElementById('pair').hidden"), 15000, "pairing screen");
  await js(`document.getElementById('deviceName').value = ${JSON.stringify(name)}; document.getElementById('pairBtn').click()`);
  await waitFor(() => js(`document.getElementById('pair').hidden && !document.getElementById('idle').hidden && document.getElementById('idleVault').textContent.includes(${JSON.stringify(ctx.vaultName)})`), 15000, "paired");
}

/** Obsidian starts a drawing (the PoC host's "n" command = the plugin's "Start drawing"). */
export async function startDrawing(ctx) {
  ctx.server.stdin.write("n\n");
  await waitFor(() => ctx.page.js("document.getElementById('idle').hidden && !document.getElementById('finish').disabled"), 10000, "session");
  await sleep(300);
}

// The real Pencil demo ink, fitted to the canvas.
const demo = JSON.parse(readFileSync("tests/fixtures/demo-drawing.json", "utf8"));
export function demoInk({ scale = 1.6, dx = 0, dy = -20 } = {}) {
  const all = demo.strokes.flatMap((s) => s.pts.filter((_, i) => i % 3 !== 2));
  const xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const ox = (W - (box.x1 - box.x0) * scale) / 2 - box.x0 * scale + dx;
  const oy = BAR + (H - BAR - (box.y1 - box.y0) * scale) / 2 - box.y0 * scale + dy;
  const at = (x, y) => [ox + x * scale, oy + y * scale];
  // densify: the fixture keeps every few samples; a live Pencil reports many more
  const pts = (s) => {
    const r = [];
    for (let i = 0; i < s.pts.length; i += 3) r.push([...at(s.pts[i], s.pts[i + 1]), Math.max(0.05, s.pts[i + 2] || 0.5)]);
    if (r.length === 1) return [r[0], [r[0][0] + 0.6, r[0][1] + 0.6, r[0][2]]];
    const d = [r[0]];
    for (let i = 1; i < r.length; i++) {
      const [p, q] = [r[i - 1], r[i]], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 5));
      for (let k = 1; k <= n; k++) d.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n, p[2] + ((q[2] - p[2]) * k) / n]);
    }
    return d;
  };
  return { strokes: demo.strokes, pts, at };
}

/** Sets a range input the way a finger would leave it. */
export const setRange = (js, id, v) => js(`{ const r = document.getElementById(${JSON.stringify(id)}); r.value = ${JSON.stringify(String(v))}; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }`);

// ---------------------------------------------------------------------------------------------
let T; // the app's own geometry + the test handwriting font
async function tools() {
  T ??= await loadTs(`export { worldPorts } from "./shared/symbols/geometry"; export { getSymbol } from "./shared/symbols/index"; export { handwrite, LETTER } from "./tests/fixtures/handwriting";`);
  return T;
}

/** Page helpers shared by the scenes. */
export function kit(ctx) {
  const { page, a } = ctx;
  const { js } = page;
  const k = {
    sess: () => js("JSON.parse(localStorage.getItem('inkbridge.session') || 'null')"),
    strokes: async () => (await k.sess())?.doc.strokes ?? [],
    settle: () => a.wait(550), // the iPad saves its copy 400 ms after a change
    tool: (t) => a.click(`[data-tool=${t}]`),
    boardLeft: () => js("Math.round(document.getElementById('board').getBoundingClientRect().left)"),
    /** world -> client at 100 % zoom */
    async at(x, y) { return [(await k.boardLeft()) + x, BAR + y]; },
    libOpen: () => js("document.body.classList.contains('lib-open')"),
    async openLibrary() { if (!(await k.libOpen())) { await a.click("#moreBtn"); await a.click("#libBtn", { wait: 450 }); } },
    async closeLibrary() { if (await k.libOpen()) { await a.click("#moreBtn"); await a.click("#libBtn", { wait: 450 }); } await hidePops(page); },
    async shelf(id) {
      // the tab row scrolls sideways: bring the tab into view first, as a finger would
      await js(`document.querySelector('[data-shelf=${id}]').scrollIntoView({ inline: "center", block: "nearest" })`);
      await a.wait(200);
      await a.click(`[data-shelf=${id}]`, { wait: 350 });
    },
    async search(q) {
      await a.focus("#libSearch", { wait: 120 });
      await js("(() => { const i = document.getElementById('libSearch'); i.value = ''; i.dispatchEvent(new Event('input')); })()");
      await a.type(q, { dt: 70 });
      await a.wait(350);
    },
    /** drag a library tile onto the page, to world (x, y) */
    async dragTile(key, x, y) {
      const from = await a.center(`[data-key="${key}"]`);
      await js("__demo.dot(true)");
      await a.glide(...from);
      await a.drag(from, await k.at(x, y), { steps: 30 });
      await k.settle();
    },
    /** tap a tile, then the page */
    async placeTile(key, x, y) {
      // scrolls the shelf to the tile if it is out of view (a person scrolls to it)
      if (await js(`(() => { const t = document.querySelector('[data-key="${key}"]'), r = t.getBoundingClientRect(), l = t.closest('.lib-body, .lib-list') ?? t.parentElement.parentElement, b = l.getBoundingClientRect(); if (r.top >= b.top && r.bottom <= b.bottom) return false; t.scrollIntoView({ block: "center" }); return true; })()`)) await a.wait(350);
      await a.click(`[data-key="${key}"]`, { wait: 300 });
      const [cx, cy] = await k.at(x, y);
      await a.glide(cx, cy, { pointerType: "pen" });
      await a.tap(cx, cy);
      await k.settle();
    },
    async ports(id) {
      const { worldPorts, getSymbol } = await tools();
      const s = (await k.strokes()).find((q) => q.id === id);
      return worldPorts(s, getSymbol(s.sym));
    },
    newest: async (pred) => (await k.strokes()).filter(pred).at(-1),
    /** Client-pixel bounds of the ink strokes whose centre is inside the client box b (the picked ink). */
    async inkBox(b) {
      const left = await k.boardLeft();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const s of await k.strokes()) {
        if (s.kind || !s.pts?.length) continue;
        const xs = s.pts.filter((_, i) => i % 3 === 0), ys = s.pts.filter((_, i) => i % 3 === 1);
        const cx = left + (Math.min(...xs) + Math.max(...xs)) / 2, cy = BAR + (Math.min(...ys) + Math.max(...ys)) / 2;
        if (cx < b[0] || cx > b[2] || cy < b[1] || cy > b[3]) continue;
        x0 = Math.min(x0, left + Math.min(...xs)); x1 = Math.max(x1, left + Math.max(...xs));
        y0 = Math.min(y0, BAR + Math.min(...ys)); y1 = Math.max(y1, BAR + Math.max(...ys));
      }
      if (!Number.isFinite(x0)) {
        const all = (await k.strokes()).map((s) => { const xs = s.pts.filter((_, i) => i % 3 === 0), ys = s.pts.filter((_, i) => i % 3 === 1); return `${s.kind ?? "pen"}:${Math.round(left + Math.min(...xs))},${Math.round(BAR + Math.min(...ys))}` + (s.tf ? " tf" : ""); });
        throw new Error(`no ink in ${b.map(Math.round)}; strokes: ${all.join(" ")}`);
      }
      return [x0, y0, x1, y1];
    },
    /** handwriting in the test font, at world (ox, oy), written at a person's pace */
    async write(node, { seed = 7, ox, oy, size = 40, dt = 9 } = {}) {
      const { handwrite } = await tools();
      const ink = handwrite(node, { seed, ox, oy, size });
      const left = await k.boardLeft();
      for (const s of ink) {
        const pts = Array.from({ length: s.length / 2 }, (_, i) => [left + s[2 * i], BAR + s[2 * i + 1]]);
        await a.pen(densify(pts, 4).map((p, i, all) => [p[0], p[1], 0.45 + 0.2 * Math.sin((i / all.length) * Math.PI)]), { dt });
        await a.wait(70);
      }
      const all = ink.flat();
      const xs = all.filter((_, i) => i % 2 === 0), ys = all.filter((_, i) => i % 2 === 1);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    },
    escape: () => js("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))"),
    hideToast: () => js("document.getElementById('toast').className = 'toast'"),
  };
  return k;
}

/** The demo drawing: shapes with the line tool, words with the pen (real Pencil strokes). */
export async function drawDemo(ctx, { fast = false, words = true, shapes = true, place } = {}) {
  const { a, page } = ctx;
  const ink = demoInk(place);
  const dt = fast ? 0 : 7;
  if (shapes) {
    // from the pen: tap Shape (picks it), tap again (opens the shapes), choose Line
    await page.js("document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-shape=line]').click()");
    for (const s of ink.strokes.filter((s) => s.kind === "shape")) {
      const p = ink.pts(s);
      await a.pen(line(p[0][0], p[0][1], p.at(-1)[0], p.at(-1)[1], 18), { dt });
      if (!fast) await a.wait(60);
    }
  }
  if (words) {
    await page.js("document.querySelector('[data-tool=pen]').click()");
    for (const s of ink.strokes.filter((s) => !s.kind)) { await a.pen(ink.pts(s), { dt }); if (!fast) await a.wait(70); }
  }
  await page.js("document.querySelectorAll('.pop').forEach((p) => (p.hidden = true))");
  return ink;
}

const hidePops = (page) => page.js("document.querySelectorAll('.pop').forEach((p) => (p.hidden = true)); document.getElementById('menu').classList.remove('show')");
const end = async (ctx, rec, hold = 1800) => {
  await ctx.a.caption(0, "");
  await ctx.page.js("__demo.dot(false)");
  await ctx.a.wait(600);
  await rec.stop(hold);
};

export const scenes = {
  /** Pen, shapes, colours, thickness, highlighter, eraser, undo, grid. */
  async tools(ctx, rec) {
    const { page, a } = ctx, k = kit(ctx);
    await startDrawing(ctx);
    await k.hideToast();
    await rec.start();
    const ink = demoInk();
    await a.caption(1, "Shapes: lines come out straight");
    await a.click("[data-tool=shape]", { wait: 150 });
    await a.click("[data-tool=shape]", { wait: 350 });
    await a.click("[data-shape=line]", { wait: 250 });
    for (const s of ink.strokes.filter((s) => s.kind === "shape")) {
      const p = ink.pts(s);
      // a slightly wobbly hand-drawn line; the tool straightens it
      const pts = line(p[0][0], p[0][1], p.at(-1)[0], p.at(-1)[1], 18).map(([x, y], i) => [x + Math.sin(i / 2.5) * 2.5, y + Math.cos(i / 3) * 2.5]);
      await a.pen(pts, { dt: 12 });
      await a.wait(80);
    }
    await a.caption(2, "Write with the pen: pressure shapes the line");
    await k.tool("pen");
    for (const s of ink.strokes.filter((s) => !s.kind)) { await a.pen(ink.pts(s), { dt: 7 }); await a.wait(50); }
    await a.caption(3, "Pick a shape, a colour, a thickness");
    await a.click("[data-tool=shape]", { wait: 200 });
    await a.click("[data-tool=shape]", { wait: 350 });
    await a.click("[data-shape=ellipse]", { wait: 250 });
    await hidePops(page);
    await a.click("#paletteBtn", { wait: 450 });
    await a.click('[data-pcolor="#dc2626"]', { wait: 300 });
    await a.click("#sizeBtn", { wait: 450 });
    await a.click('[data-psize="3"]', { wait: 350 });
    await hidePops(page);
    const [ex0, ey0] = ink.at(440, 80), [ex1, ey1] = ink.at(660, 160);
    await a.pen(line(ex0, ey0, ex1, ey1, 20), { dt: 14 });
    await a.click("[data-tool=shape]", { wait: 350 });
    await a.click("[data-shape=arrow]", { wait: 250 });
    await hidePops(page);
    const [ax0, ay] = ink.at(672, 120), [ax1] = ink.at(812, 120);
    await a.pen(line(ax0, ay, ax1, ay, 16), { dt: 14 });
    await a.caption(4, "Highlighter");
    await k.tool("hl");
    const [hx0, hy] = ink.at(838, 110), [hx1] = ink.at(918, 110);
    await a.pen(line(hx0, hy, hx1, hy, 18), { dt: 14 });
    await a.caption(5, "Eraser, undo, redo");
    await k.tool("eraser");
    const emx = (ax0 + ax1) / 2;
    await a.pen(line(emx, ay - 22, emx, ay + 22, 10), { dt: 16 });
    await a.wait(450);
    await a.click("#undo", { wait: 650 });
    await a.click("#redo", { wait: 650 });
    await a.click("#undo", { wait: 650 });
    await a.caption(6, "Engineering grid on or off");
    await a.click("#gridBtn", { wait: 1000 });
    await a.click("#gridBtn", { wait: 700 });
    await k.tool("pen");
    await end(ctx, rec);
  },

  /** Aa turns circled handwriting into text; ∑ turns a circled formula into LaTeX. */
  async handwriting(ctx, rec) {
    const { page, a } = ctx, k = kit(ctx);
    await startDrawing(ctx);
    const ink = demoInk();
    // the diagram is drawn before the recording (the tools GIF shows drawing it); maths has its own GIF (obsidian.mjs)
    await page.js("document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-shape=line]').click()");
    for (const s of ink.strokes.filter((s) => s.kind === "shape")) { const p = ink.pts(s); await a.pen(line(p[0][0], p[0][1], p.at(-1)[0], p.at(-1)[1], 18), { dt: 0 }); }
    await page.js("document.querySelector('[data-tool=pen]').click()");
    for (const s of ink.strokes.filter((s) => !s.kind)) await a.pen(ink.pts(s), { dt: 0 });
    await hidePops(page);
    await k.settle();
    await k.hideToast();
    await page.js("__demo.dot(false)");
    await rec.start();
    await a.caption(1, "Aa: circle a handwritten word");
    await a.wait(700);
    await k.tool("text");
    const words = [
      { want: /^master$/i, box: [455, 90, 645, 148], font: "kalam" },
      { want: /^pc-?1$/i, box: [510, 278, 622, 340], font: "kalam" },
    ];
    const read = [];
    for (const [n, w] of words.entries()) {
      const [x0, y0] = ink.at(w.box[0], w.box[1]), [x1, y1] = ink.at(w.box[2], w.box[3]);
      await a.pen(loop(x0, y0, x1, y1, 18), { dt: 9 });
      await a.clock.until(() => page.js("!document.getElementById('textSheet').hidden && !document.getElementById('textInput').disabled"), 25000, "recognition");
      const text = (await page.js("document.getElementById('textInput').value")).trim();
      read.push(text);
      if (n === 0) await a.caption(2, "Check the text, pick a handwriting font, Apply");
      await a.wait(900);
      if (!w.want.test(text)) { await a.click("#textCancel"); continue; }
      await a.click(`[data-font=${w.font}]`, { wait: 450 });
      await a.click("#textApply", { wait: 800 });
    }
    console.log("recognizer read:", JSON.stringify(read));
    await a.caption(3, "Tap a text later to change its words, font or size");
    const txt = (await k.strokes()).find((s) => s.kind === "text" && !s.note);
    const [tx, ty] = await k.at(txt.pts[0] + 30, txt.pts[1] + 10);
    await a.glide(tx, ty, { pointerType: "pen" });
    await a.tap(tx, ty);
    await a.clock.until(() => page.js("!document.getElementById('textSheet').hidden"), 5000, "text editor");
    await a.wait(700);
    await a.click('[data-font="patrick-hand"]', { wait: 700 });
    await a.click("#textApply", { wait: 900 });
    await end(ctx, rec, 2000);
  },

  /** Library sidebar → parts → wires → labels: an RC low-pass filter. */
  async circuit(ctx, rec) {
    const { page, a } = ctx, k = kit(ctx);
    await startDrawing(ctx);
    await k.hideToast();
    await rec.start();
    await a.caption(1, "Open the library: 629 engineering symbols");
    await a.wait(400);
    await k.openLibrary();
    await k.shelf("analog");
    await a.wait(500);
    await a.caption(2, "Search, tap a symbol, tap the page");
    await k.search("voltage source");
    await k.placeTile("s:analog.voltage-source", 280, 384);
    await a.click("#selRotate", { wait: 450 });
    await k.search("resistor");
    await k.placeTile("s:analog.resistor-ansi", 464, 264);
    await k.search("capacitor");
    await k.placeTile("s:analog.capacitor", 648, 384);
    await a.click("#selRotate", { wait: 450 });
    await k.search("ground");
    await k.placeTile("s:analog.ground", 280, 504);
    await k.placeTile("s:analog.ground", 648, 504);
    await k.escape();
    await a.caption(3, "Wire tool: pin to pin, squared off for you");
    await k.tool("wire");
    const st = await k.strokes();
    const sym = (id) => st.filter((s) => s.kind === "symbol" && s.sym === id);
    const [v] = sym("analog.voltage-source"), [r] = sym("analog.resistor-ansi"), [c] = sym("analog.capacitor"), [g1, g2] = sym("analog.ground");
    const P = async (s) => (await k.ports(s.id)).sort((p, q) => p.y - q.y || p.x - q.x);
    const [vTop, vBot] = await P(v), [rL, rR] = (await P(r)).sort((p, q) => p.x - q.x), [cTop, cBot] = await P(c), [g1p] = await P(g1), [g2p] = await P(g2);
    const wire = async (p, q) => {
      const [x0, y0] = await k.at(p.x + 3, p.y + 2), [x1, y1] = await k.at(q.x - 2, q.y + 3);
      await a.glide(x0, y0, { pointerType: "pen", steps: 8 });
      await a.pen(densify([[x0, y0], [x1, y0], [x1, y1]], 6).map((pt) => [pt[0], pt[1], 0.5]), { dt: 8 });
      await k.settle();
    };
    await wire(vTop, rL);
    await wire(rR, cTop);
    await wire(cBot, g2p);
    await wire(vBot, g1p);
    await k.closeLibrary();
    await a.caption(4, "Select a part: label, value, rotate, flip");
    await k.tool("select");
    const lab = async (s, value) => {
      const [x, y] = await k.at(s.pts[0], s.pts[1]);
      await a.glide(x, y, { pointerType: "pen" });
      await a.tap(x, y);
      await a.wait(300);
      await a.click("#selEdit", { wait: 300 });
      await a.focus("#symValue", { wait: 100 });
      await page.js("document.getElementById('symValue').value = ''");
      await a.type(value, { dt: 75 });
      await a.click("#symApply", { wait: 450 });
    };
    await lab(r, "10 kΩ");
    await lab(c, "100 nF");
    await lab(v, "5 V");
    await k.escape();
    await end(ctx, rec, 2200);
  },

  /** Templates across the fields. */
  async networks(ctx, rec) {
    const { page, a } = ctx, k = kit(ctx);
    await startDrawing(ctx);
    await k.hideToast();
    await rec.start();
    await a.caption(1, "Networks: routers, switches, firewalls, hosts, cloud");
    await a.wait(400);
    await k.openLibrary();
    await k.shelf("network");
    await a.wait(900);
    await a.caption(2, "Tap a part, tap the page");
    const parts = [
      ["network.cloud", 430, 84], ["network.firewall", 430, 196], ["network.router", 430, 304], ["network.switch", 430, 420],
      ["network.access-point", 640, 304], ["network.pc", 250, 560], ["network.laptop", 430, 560], ["network.nas", 610, 560],
    ];
    for (const [id, x, y] of parts) await k.placeTile(`s:${id}`, x, y);
    await k.escape();
    await a.caption(3, "Wire tool: link port to port");
    await k.tool("wire");
    const st = await k.strokes();
    const one = (id, i = 0) => st.filter((s) => s.kind === "symbol" && s.sym === id)[i];
    const port = async (s, n) => (await k.ports(s.id)).find((p) => p.n === n);
    const link = async (s, sn, t, tn) => {
      const p = await port(s, sn), q = await port(t, tn);
      const [x0, y0] = await k.at(p.x, p.y + (sn === "S" ? -2 : 0)), [x1, y1] = await k.at(q.x, q.y + (tn === "N" ? 2 : 0));
      const mid = (y0 + y1) / 2;
      await a.glide(x0, y0, { pointerType: "pen", steps: 8 });
      const path = sn === "E" ? [[x0, y0], [x1, y1]] : [[x0, y0], [x0, mid], [x1, mid], [x1, y1]];
      await a.pen(densify(path, 6).map((pt) => [pt[0], pt[1], 0.5]), { dt: 8 });
      await k.settle();
    };
    const cloud = one("network.cloud"), fw = one("network.firewall"), r = one("network.router"), sw = one("network.switch");
    const ap = one("network.access-point"), pc = one("network.pc"), lap = one("network.laptop"), nas = one("network.nas");
    await link(cloud, "S", fw, "N");
    await link(fw, "S", r, "N");
    await link(r, "S", sw, "N");
    await link(r, "E", ap, "W");
    await link(sw, "S", pc, "N");
    await link(sw, "S", lap, "N");
    await link(sw, "S", nas, "N");
    await k.closeLibrary();
    await a.caption(4, "Name them: label and value on each part");
    await k.tool("select");
    const lab = async (s, value) => {
      const [x, y] = await k.at(s.pts[0], s.pts[1]);
      await a.glide(x, y, { pointerType: "pen" });
      await a.tap(x, y);
      await a.wait(300);
      await a.click("#selEdit", { wait: 300 });
      await a.focus("#symValue", { wait: 100 });
      await page.js("document.getElementById('symValue').value = ''");
      await a.type(value, { dt: 60 });
      await a.click("#symApply", { wait: 450 });
    };
    await lab(cloud, "Internet");
    await lab(r, "Gateway");
    await lab(nas, "192.168.1.50");
    await k.escape();
    await a.caption(5, "Move a part: its links follow");
    const [ax, ay] = await k.at(ap.pts[0], ap.pts[1]);
    await a.glide(ax, ay, { pointerType: "pen" });
    await a.pen(line(ax, ay, ax + 96, ay + 64, 20), { dt: 18 });
    await k.settle();
    await a.click("#selDone", { wait: 400 });
    await end(ctx, rec, 2200);
  },
  async templates(ctx, rec) {
    const { page, a } = ctx, k = kit(ctx);
    await startDrawing(ctx);
    await k.hideToast();
    await rec.start();
    await a.caption(1, "Templates: a whole diagram in one tap");
    await k.openLibrary();
    await k.shelf("templates");
    await a.wait(700);
    const list = [
      ["t:buck-converter", "Power electronics: buck converter"],
      ["t:dol-starter", "Electrical: direct-on-line motor starter"],
      ["t:mcu-architecture", "Embedded: microcontroller architecture"],
      ["t:office-network", "Networking: small office network"],
      ["t:half-adder", "Digital logic: half adder"],
      ["t:feedback-loop", "Control systems: feedback loop"],
    ];
    for (const [n, [key, text]] of list.entries()) {
      await page.js(`document.querySelector('[data-key="${key}"]').scrollIntoView({ block: 'center', behavior: 'instant' })`);
      await a.wait(200);
      await a.caption(n + 2, text);
      await k.placeTile(key, 460, 372);
      await k.escape();
      await a.wait(1700);
      if (n < list.length - 1) await page.js("document.getElementById('undo').click()");
    }
    await end(ctx, rec, 1500);
  },

  /** Sticky notes and the Select frame: move, resize, turn, recolour, edit. */
  async select(ctx, rec) {
    const { page, a } = ctx, k = kit(ctx);
    await startDrawing(ctx);
    // smaller and lower right, so the sticky note has the top-left corner to itself
    const ink = await drawDemo(ctx, { fast: true, place: { scale: 1.3, dx: 120, dy: 60 } });
    await k.settle();
    await k.hideToast();
    await page.js("__demo.dot(false)");
    await rec.start();
    await a.caption(1, "Sticky notes, from the library");
    await k.openLibrary();
    await k.shelf("notes");
    await a.wait(500);
    await a.click('[data-key="n:yellow"]', { wait: 300 });
    const [nx, ny] = await k.at(40, 40);
    await a.glide(nx, ny, { pointerType: "pen" });
    await a.tap(nx, ny);
    await a.clock.until(() => page.js("!document.getElementById('textSheet').hidden"), 5000, "note editor");
    await a.wait(300);
    await a.type("Ask: which bus address?", { dt: 60 });
    await a.click("#notePaper [data-paper=pink]", { wait: 400 });
    await a.click("#textApply", { wait: 600 });
    await k.closeLibrary();
    await k.settle();
    let note = await k.newest((s) => s.kind === "text" && s.note);
    const e = await a.handle("ew-resize", (await k.boardLeft()) + note.pts[0] + note.nw, BAR + note.pts[1] + 16);
    await a.caption(2, "Drag a side to widen it");
    await a.glide(...e, { pointerType: "pen" });
    await a.pen(line(e[0], e[1], e[0] + 90, e[1], 18), { dt: 16 });
    await k.settle();
    await a.caption(3, "Select: circle ink to pick it");
    await k.tool("select");
    const [x0, y0] = ink.at(455, 90), [x1, y1] = ink.at(645, 148);
    await a.pen(loop(x0, y0, x1, y1, 18), { dt: 9 });
    await a.wait(500);
    await a.caption(4, "Drag to move");
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, MX = 70, MY = -50; // up and right, into free space
    await a.pen(line(mx, my, mx + MX, my + MY, 22), { dt: 16 });
    await k.settle();
    await a.caption(5, "Corner to resize, round handle to turn");
    let box = await k.inkBox([x0 + MX - 30, y0 + MY - 30, x1 + MX + 30, y1 + MY + 30]);
    const se = await a.handle("nwse-resize", box[2] + 10, box[3] + 10, { radius: 50 });
    await a.glide(...se, { pointerType: "pen" });
    await a.pen(line(se[0], se[1], se[0] + 50, se[1] + 22, 18), { dt: 16 });
    await k.settle();
    box = await k.inkBox([box[0] - 30, box[1] - 30, box[2] + 80, box[3] + 50]);
    const rot = await a.handle("grab", (box[0] + box[2]) / 2, box[1] - 36, { radius: 50 });
    await a.glide(...rot, { pointerType: "pen" });
    const cx = rot[0], cy = (box[1] + box[3]) / 2, rr = cy - rot[1];
    await a.pen(Array.from({ length: 16 }, (_, i) => { const t = -Math.PI / 2 + (i / 15) * 0.35; return [cx + rr * Math.cos(t), cy + rr * Math.sin(t)]; }), { dt: 20 });
    await k.settle();
    await a.caption(6, "Recolour, duplicate, delete from the bar");
    await a.click("#selColor", { wait: 350 });
    await a.click('[data-pcolor="#2563eb"]', { wait: 600 });
    await hidePops(page);
    await a.caption(7, "Double-tap a note to edit it");
    note = await k.newest((s) => s.kind === "text" && s.note);
    const [tx, ty] = await k.at(note.pts[0] + 30, note.pts[1] + 6);
    await a.glide(tx, ty, { pointerType: "pen" });
    await k.settle(); // let the recolour save land first, or it can split the two taps
    await a.doubleTap(tx, ty);
    await a.clock.until(() => page.js("!document.getElementById('textSheet').hidden"), 3000, "note edit");
    await a.wait(300);
    await page.js("(() => { const i = document.getElementById('textInput'); i.setSelectionRange(i.value.length, i.value.length); i.focus(); })()");
    await a.type(" 0x48", { dt: 80 });
    await a.click("#textApply", { wait: 700 });
    await k.escape();
    await end(ctx, rec);
  },
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve("scripts/demos/ipad.mjs")) {
  const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(scenes);
  let ctx;
  try {
    for (const name of want) {
      ctx = await startIpad();
      await pair(ctx);
      const dir = path.resolve(".demo-rec", name);
      mkdirSync(dir, { recursive: true });
      const rec = new Recorder(ctx.page, dir, { fps: 10 });
      ctx.a.clock = rec;
      const t0 = Date.now();
      await scenes[name](ctx, rec);
      console.log(`${name}: ${rec.frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      ctx.stop();
      ctx = null;
    }
  } catch (e) {
    console.error("FAILED:", e.stack ?? e.message, "\n" + (ctx?.log().slice(-1500) ?? ""));
    process.exitCode = 1;
  } finally {
    ctx?.stop();
  }
}
