// README demo recordings with REAL Obsidian: an isolated Obsidian (own profile, own home folder, a
// throwaway vault) runs the built plugin, and the real iPad page in headless Edge connects to it and
// pairs through the real pairing dialog. Both windows are captured every frame and put side by side.
//   node scripts/demos/obsidian.mjs [scene ...]      (after `npm run build`; Windows, Obsidian installed)
// Your own Obsidian, vaults and paired devices are not touched.
import { spawn, execSync } from "child_process";
import { promises as fs, existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { NO_THROTTLE, OVERLAY, Recorder, actor, browserPath, connect, loop, sleep, waitFor } from "./lib.mjs";
import { W, H, demoInk, kit } from "./ipad.mjs";

const ROOT = path.resolve(".");
const OBSIDIAN = path.join(process.env.LOCALAPPDATA, "Programs", "Obsidian", "Obsidian.exe");
const PORT = 18790, ODBG = 9339, BDBG = 9338;
// The Obsidian window as recorded (CSS px): a note column next to the iPad.
const OW = 820, OH = H;
const NOTE = "Lab notebook.md";

const NOTE_TEXT = `# Lab notebook

## I²C bus: controller and two boards

The controller is the bus master; each board answers on its own address.

### Sketch


### To check

- Pull-ups: 4.7 kΩ on SDA and SCL.
- Address of PC-2 before wiring.
`;

const MATH_TEXT = `# Lab notebook

## Rotating shaft

The encoder reads the shaft speed in revolutions per second.

### Working


### To check

- Sign of the angle at start-up.
`;

/** Which note each scene writes in. */
const NOTES = { maths: MATH_TEXT };

export async function startObsidian({ dark = true, text = NOTE_TEXT } = {}) {
  const scratch = path.join(os.tmpdir(), "inkbridge-demo-obsidian");
  rmSync(scratch, { recursive: true, force: true });
  const vault = path.join(scratch, "Engineering notes");
  const userDir = path.join(scratch, "user"), home = path.join(scratch, "home"), tmp = path.join(scratch, "browser");
  const plug = path.join(vault, ".obsidian", "plugins", "inkbridge");
  for (const d of [plug, userDir, home, tmp]) mkdirSync(d, { recursive: true });
  for (const f of ["main.js", "manifest.json", "styles.css"]) await fs.copyFile(path.join(ROOT, "dist", f), path.join(plug, f));
  // The maths model, as if already downloaded (same pinned files), so no download notice shows.
  const model = process.env.INKBRIDGE_MATH_MODEL;
  if (model) {
    mkdirSync(path.join(plug, "math"), { recursive: true });
    for (const f of ["encoder_model.onnx", "decoder_model.onnx", "tokenizer.json"]) await fs.copyFile(path.join(model, f), path.join(plug, "math", f));
    await fs.copyFile(path.join(ROOT, "node_modules", "onnxruntime-web", "dist", "ort-wasm-simd-threaded.wasm"), path.join(plug, "math", "ort-wasm-simd-threaded.wasm"));
  }
  writeFileSync(path.join(plug, "data.json"), JSON.stringify({ port: PORT, folder: "Attachments/InkBridge", mathRecognition: !!model }));
  writeFileSync(path.join(vault, ".obsidian", "community-plugins.json"), JSON.stringify(["inkbridge"]));
  writeFileSync(path.join(vault, ".obsidian", "appearance.json"), JSON.stringify({ theme: dark ? "obsidian" : "moonstone", baseFontSize: 19 }));
  writeFileSync(path.join(vault, ".obsidian", "app.json"), JSON.stringify({ showInlineTitle: false, livePreview: true }));
  writeFileSync(path.join(vault, NOTE), text);
  writeFileSync(path.join(userDir, "obsidian.json"), JSON.stringify({ vaults: { inkbridgedemo0001: { path: vault, ts: Date.now(), open: true } } }));
  const flags = ["--disable-features=CalculateNativeWinOcclusion", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows"];
  const obs = spawn(OBSIDIAN, [`--user-data-dir=${userDir}`, `--remote-debugging-port=${ODBG}`, ...flags], { stdio: "ignore", env: { ...process.env, USERPROFILE: home, HOME: home } });
  await waitFor(async () => (await (await fetch(`http://127.0.0.1:${ODBG}/json`)).json()).some((t) => t.url.startsWith("app://obsidian.md/index.html")), 30000, "obsidian window");
  const o = await connect(ODBG, (t) => t.type === "page" && t.url.startsWith("app://obsidian.md/index.html"));
  await o.send("Page.enable");
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    const ok = await o.js(`(() => { const b = [...document.querySelectorAll('.modal button')].find(b => /trust author/i.test(b.textContent)); if (b) { b.click(); return false; } return !!(window.app && app.plugins.plugins.inkbridge?.server?.running); })()`).catch(() => false);
    if (ok) break;
    await sleep(250);
  }
  await waitFor(() => o.js("!!app.plugins.plugins.inkbridge?.server?.running"), 30000, "plugin server");
  await sleep(2500);
  for (const t of await (await fetch(`http://127.0.0.1:${ODBG}/json`)).json()) {
    if (t.type === "page" && !t.url.startsWith("app://obsidian.md/index.html")) await fetch(`http://127.0.0.1:${ODBG}/json/close/${t.id}`).catch(() => undefined);
  }
  await o.js(`document.querySelectorAll('.modal-container').forEach(m => m.querySelector('.modal-close-button')?.click())`);
  await o.send("Emulation.setDeviceMetricsOverride", { width: OW, height: OH, deviceScaleFactor: 2, mobile: false });
  await o.js(`(async () => {
    app.workspace.leftSplit.collapse(); app.workspace.rightSplit.collapse();
    await app.workspace.openLinkText(${JSON.stringify(NOTE)}, "", false);
  })()`);
  await waitFor(() => o.js(`app.workspace.getActiveFile()?.path === ${JSON.stringify(NOTE)}`), 10000, "note open");
  await o.js(OVERLAY);

  // the iPad page, served by the plugin
  const browser = spawn(browserPath(), ["--headless=new", ...NO_THROTTLE, `--remote-debugging-port=${BDBG}`, `--user-data-dir=${tmp}`, "--no-first-run", "--hide-scrollbars", `--window-size=${W},${H}`, "--force-device-scale-factor=2", `http://127.0.0.1:${PORT}/`], { stdio: "ignore" });
  await waitFor(async () => (await fetch(`http://127.0.0.1:${BDBG}/json`)).ok, 15000, "browser");
  const p = await connect(BDBG, (t) => t.type === "page");
  await p.send("Page.enable");
  await p.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: false });
  await p.send("Page.reload");
  await waitFor(() => p.js("!!document.getElementById('pairBtn')"), 15000, "iPad page");
  const a = actor(p);
  await a.overlay();
  const stop = () => {
    try { p.close(); o.close(); } catch {}
    try { browser.kill(); } catch {}
    try { execSync(`taskkill /PID ${obs.pid} /T /F`, { stdio: "ignore" }); } catch {}
  };
  return { o, page: p, a, vault, stop, vaultName: "Engineering notes", ib: (expr) => o.js(`(async () => { const ib = app.plugins.plugins.inkbridge; return ${expr}; })()`) };
}

/** Pairs the iPad page through the real dialog (not recorded: the dialog shows this computer's addresses). */
export async function pairWithObsidian(ctx) {
  const { o, page } = ctx;
  await o.js(`app.commands.executeCommandById("inkbridge:pair-device")`);
  await waitFor(() => ctx.ib("ib.server.pairingOpen"), 5000, "pairing window");
  await waitFor(() => page.js("!document.getElementById('pair').hidden"), 15000, "pairing screen");
  await page.js(`document.getElementById('deviceName').value = "iPad"; document.getElementById('pairBtn').click()`);
  await waitFor(() => o.js(`!![...document.querySelectorAll('.modal button')].find(b => b.textContent === 'Approve')`), 10000, "approve");
  await o.js(`[...document.querySelectorAll('.modal button')].find(b => b.textContent === 'Approve').click()`);
  await waitFor(() => page.js(`document.getElementById('pair').hidden && !document.getElementById('idle').hidden && document.getElementById('idleVault').textContent.includes(${JSON.stringify(ctx.vaultName)})`), 15000, "paired");
  await o.js(`document.querySelectorAll('.modal-container').forEach(m => m.querySelector('.modal-close-button')?.click())`);
  await sleep(600);
}

/** Obsidian's mouse (real CDP input: Obsidian's hover states need it). */
function obsMouse(o, clock) {
  let last = [OW / 2, OH / 2];
  const ev = (type, x, y, button = "none", buttons = 0) => o.send("Input.dispatchMouseEvent", { type, x, y, button, buttons, clickCount: 1 });
  const m = {
    async glide(x, y, { steps = 14, dt = 16 } = {}) {
      const [x0, y0] = last;
      await o.js("__demo.dot(true)");
      for (let i = 1; i <= steps; i++) {
        const k = i / steps, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        await ev("mouseMoved", x0 + (x - x0) * e, y0 + (y - y0) * e);
        await clock.tick(dt);
      }
      last = [x, y];
    },
    async click(x, y, button = "left") {
      await m.glide(x, y);
      await ev("mousePressed", x, y, button, button === "left" ? 1 : 2);
      await o.js("__demo.press()");
      await clock.tick(80);
      await ev("mouseReleased", x, y, button, 0);
    },
    async center(sel) {
      const c = await o.js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`);
      if (!c) throw new Error("not in Obsidian: " + sel);
      return c;
    },
  };
  return m;
}

export const scenes = {
  /** The hero: write on the iPad, it appears in the note live; later, Edit on iPad reopens it. */
  async overview(ctx, rec) {
    const { o, page, a } = ctx;
    const om = obsMouse(o, rec);
    // cursor on the empty line under "### Sketch"
    await o.js(`(() => { const e = app.workspace.activeEditor.editor; const l = e.getValue().split("\\n").indexOf("### Sketch") + 1; e.focus(); e.setCursor({ line: l, ch: 0 }); })()`);
    await sleep(400);
    await rec.start();
    a.caption(1, "In a note, right-click → Start writing on the iPad");
    await rec.wait(700);
    const line = await o.js(`(() => { const r = document.querySelector(".cm-active.cm-line")?.getBoundingClientRect(); return r ? [r.left + 120, r.top + r.height / 2] : null; })()`);
    await om.click(line[0], line[1], "right");
    await rec.until(() => o.js(`!![...document.querySelectorAll(".menu-item-title")].find(e => e.textContent === "Start writing on the iPad")`), 5000, "menu");
    await rec.wait(500);
    const item = await o.js(`(() => { const e = [...document.querySelectorAll(".menu-item")].find(e => e.textContent.includes("Start writing on the iPad")); e.classList.add("inkbridge-demo-item"); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await om.click(item[0], item[1]);
    await rec.until(() => page.js("document.getElementById('idle').hidden && !document.getElementById('finish').disabled"), 10000, "drawing on the iPad");
    await o.js("__demo.dot(false)");
    await rec.wait(700);
    a.caption(2, "Write with Apple Pencil: the note shows it as you go");
    await page.js("document.getElementById('toast').className = 'toast'");
    const ink = demoInk();
    await page.js("document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-tool=shape]').click(); document.querySelector('[data-shape=line]').click(); document.querySelectorAll('.pop').forEach((p) => (p.hidden = true))");
    for (const s of ink.strokes.filter((s) => s.kind === "shape")) {
      const p = ink.pts(s);
      const pts = Array.from({ length: 19 }, (_, i) => [p[0][0] + ((p.at(-1)[0] - p[0][0]) * i) / 18, p[0][1] + ((p.at(-1)[1] - p[0][1]) * i) / 18]);
      await a.pen(pts, { dt: 14 });
      await rec.wait(90);
    }
    await page.js("document.querySelector('[data-tool=pen]').click()");
    for (const s of ink.strokes.filter((s) => !s.kind)) { await a.pen(ink.pts(s), { dt: 8 }); await rec.wait(70); }
    await page.js("__demo.dot(false)");
    await rec.wait(900);
    a.caption(3, "Finish: an SVG in the note, the editable strokes beside it");
    await a.click("#finish", { wait: 400 });
    await rec.until(() => page.js("!document.getElementById('idle').hidden"), 10000, "finished");
    await rec.wait(1600);
    a.caption(4, "Later: hover the drawing → Edit on iPad");
    const img = await o.js(`(() => { const i = document.querySelector('.internal-embed img'); i.scrollIntoView({ block: "center" }); const r = i.getBoundingClientRect(); return [r.left + r.width * 0.55, r.top + r.height * 0.5]; })()`);
    await rec.wait(300);
    await om.glide(img[0], img[1]);
    await rec.until(() => o.js(`!!document.querySelector(".inkbridge-edit-button.is-shown")`), 5000, "edit button");
    await rec.wait(700);
    const btn = await om.center(".inkbridge-edit-button.is-shown");
    await om.click(btn[0], btn[1]);
    await rec.until(() => page.js("document.getElementById('idle').hidden && !document.getElementById('finish').disabled"), 10000, "editing on the iPad");
    // off the picture, as a person would, so Obsidian's own image buttons don't stay up
    await om.glide(img[0], img[1] + 260);
    await o.js("__demo.dot(false)");
    await rec.wait(800);
    a.caption(5, "The same strokes come back: change them, Finish again");
    await page.js("document.getElementById('toast').className = 'toast'");
    await a.click("[data-tool=hl]", { wait: 250 });
    const [hx0, hy] = ink.at(452, 152), [hx1] = ink.at(648, 152);
    await a.pen(Array.from({ length: 19 }, (_, i) => [hx0 + ((hx1 - hx0) * i) / 18, hy]), { dt: 14 });
    await rec.wait(500);
    await a.click("#finish", { wait: 400 });
    await rec.until(() => page.js("!document.getElementById('idle').hidden"), 10000, "finished");
    await page.js("__demo.dot(false)");
    a.caption(0, "");
    await rec.wait(1500);
    await rec.stop(1500);
  },

  /** Maths: handwriting on the iPad becomes LaTeX in the note, rendered by Obsidian. */
  async maths(ctx, rec) {
    const { o, page, a } = ctx;
    const k = kit(ctx);
    // a drawing under "### Working" (the overview shows how it starts)
    await o.js(`(() => { const e = app.workspace.activeEditor.editor; const l = e.getValue().split("\\n").indexOf("### Working") + 1; e.focus(); e.setCursor({ line: l, ch: 0 }); })()`);
    await o.js(`app.commands.executeCommandById("inkbridge:start-writing")`);
    await waitFor(() => page.js("document.getElementById('idle').hidden && !document.getElementById('finish').disabled"), 10000, "drawing on the iPad");
    await page.js("document.getElementById('toast').className = 'toast'; __demo.dot(false)");
    await sleep(800);
    await rec.start();
    a.caption(1, "Write a formula with Apple Pencil");
    await rec.wait(500);
    const formula = async (node, at, seed) => {
      await k.tool("pen");
      const b = await k.write(node, { seed, ox: at[0], oy: at[1], size: 54 });
      await rec.wait(300);
      return b;
    };
    const circle = async (b) => {
      await k.tool("math");
      const [l, t] = await k.at(b.x0, b.y0), [r, bt] = await k.at(b.x1, b.y1);
      await a.pen(loop(l, t, r, bt, 26), { dt: 9 });
      await rec.until(() => page.js("!document.getElementById('mathSheet').hidden && !document.getElementById('mathInput').disabled"), 90000, "maths answer");
      return page.js("document.getElementById('mathInput').value");
    };
    const inNote = (tex) => o.js(`app.workspace.activeEditor.editor.getValue().includes(${JSON.stringify(tex)})`);
    const b1 = await formula(["\\omega", "=", "2", "\\pi", "f"], [150, 60], 11);
    a.caption(2, "Circle it with ∑: an offline model reads the LaTeX");
    const t1 = await circle(b1);
    console.log("maths read 1:", JSON.stringify(t1));
    await rec.wait(1800);
    a.caption(3, "Add to note: a $$ block under the drawing, rendered by Obsidian");
    await a.click("#mathNote", { wait: 300 });
    await rec.until(() => inNote(t1), 5000, "block in the note");
    await rec.wait(1400);
    a.caption(4, "Replace the ink: the equation stays typeset in the drawing");
    await a.click("#mathApply", { wait: 1400 });
    a.caption(5, "Integrals, fractions, roots, Greek letters");
    const b2 = await formula({ int: ["x", "dx"], lo: "0", hi: "1" }, [170, 300], 10);
    const t2 = await circle(b2);
    console.log("maths read 2:", JSON.stringify(t2));
    await rec.wait(1400);
    await a.click("#mathNote", { wait: 300 });
    await rec.until(() => inNote(t2), 5000, "second block");
    await a.click("#mathApply", { wait: 1200 });
    a.caption(6, "Finish: drawing and LaTeX stay in the note");
    await a.click("#finish", { wait: 400 });
    await rec.until(() => page.js("!document.getElementById('idle').hidden"), 10000, "finished");
    await page.js("__demo.dot(false)");
    await rec.wait(1800);
    a.caption(0, "");
    await rec.wait(600);
    await rec.stop(1500);
  },
};

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve("scripts/demos/obsidian.mjs")) {
  if (!existsSync(OBSIDIAN)) throw new Error("Obsidian is not installed at " + OBSIDIAN);
  const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(scenes);
  let ctx;
  try {
    for (const name of want) {
      ctx = await startObsidian({ text: NOTES[name] });
      await pairWithObsidian(ctx);
      const rec = new Recorder([ctx.page, ctx.o], path.resolve(".demo-rec", name), { fps: 10 });
      ctx.a.clock = rec;
      const t0 = Date.now();
      await scenes[name](ctx, rec);
      console.log(`${name}: ${rec.frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
      ctx.stop();
      ctx = null;
    }
  } catch (e) {
    console.error("FAILED:", e.stack ?? e.message);
    process.exitCode = 1;
  } finally {
    ctx?.stop();
  }
}
