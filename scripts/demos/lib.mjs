// Shared tools for the README demo recordings (scripts/demos/*.mjs).
//
// Everything is driven through the Chrome DevTools Protocol against the real app: the iPad page in
// headless Edge/Chrome, and real Obsidian. A recording is a series of screenshots on the script's
// clock (see Recorder), turned into a GIF by scripts/demos/gif.py.
//
// Two things are added on top of the page while recording, and only then:
//  - a pen/pointer dot, because synthetic input has no visible cursor;
//  - a small caption, so a looping GIF says what it is showing.
import { promises as fs, existsSync, mkdirSync, rmSync } from "fs";
import path from "path";

/** Keeps a page's timers at full speed: without these a headless or hidden page clamps setTimeout to 1 s. */
export const NO_THROTTLE = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function waitFor(fn, ms, what) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < ms) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e.message; }
    await sleep(120);
  }
  throw new Error(`timeout: ${what} (last: ${JSON.stringify(last)?.slice(0, 200)})`);
}

/** CDP client with event listeners (the test helper only queues events). */
export async function connect(port, match) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const target = list.find(match);
  if (!target) throw new Error("no matching CDP target: " + list.map((t) => `${t.type} ${t.url}`).join(", "));
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map(), listeners = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) for (const fn of listeners.get(m.method) ?? []) fn(m.params);
  };
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const send = (method, params = {}) => {
    const i = ++id;
    if (process.env.DEMO_DEBUG && !method.startsWith("Page.screencast")) console.log(new Date().toISOString().slice(11, 23), method, JSON.stringify(params).slice(0, 90));
    ws.send(JSON.stringify({ id: i, method, params }));
    return new Promise((res, rej) => {
      const t = setTimeout(() => { pending.delete(i); rej(new Error(method + ": no answer in 30 s")); }, 30000);
      pending.set(i, (m) => { clearTimeout(t); m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result); });
    });
  };
  const js = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).slice(0, 500));
    return r.result.value;
  };
  const on = (method, fn) => { if (!listeners.has(method)) listeners.set(method, []); listeners.get(method).push(fn); };
  const off = (method) => listeners.delete(method);
  return { send, js, on, off, close: () => ws.close(), target };
}

/**
 * The overlay: pointer dot + caption, and the input injector. Installed with Runtime.evaluate (and
 * again after a reload); it adds two fixed, click-through elements on top of the page.
 *
 * Input is dispatched inside the page as PointerEvents (pen with pressure, or mouse), followed by a
 * click after a short tap, the way a browser does. Not through CDP's Input domain: Chrome held
 * synthetic CDP input for 5 s at a time and stopped producing frames after library interactions.
 * Synthetic pointers have no browser-side capture, so setPointerCapture is made not to throw; the
 * injector sends every move and the release to the element the press went to, like a captured pointer.
 */
export const OVERLAY = `(() => {
  if (window.__demo) return;
  const d = document;
  for (const k of ["setPointerCapture", "releasePointerCapture"]) {
    const orig = Element.prototype[k];
    Element.prototype[k] = function (id) { try { return orig.call(this, id); } catch { /* synthetic pointer */ } };
  }
  const dot = d.createElement("div"), cap = d.createElement("div"), step = d.createElement("b"), txt = d.createElement("span");
  Object.assign(dot.style, { position: "fixed", left: "0", top: "0", width: "14px", height: "14px", margin: "-7px 0 0 -7px", borderRadius: "50%",
    background: "rgba(79,140,255,.28)", border: "2px solid rgba(79,140,255,.95)", boxShadow: "0 0 0 3px rgba(255,255,255,.35)",
    zIndex: "2147483647", pointerEvents: "none", opacity: "0", transition: "opacity .25s, width .08s, height .08s, margin .08s" });
  Object.assign(cap.style, { position: "fixed", zIndex: "2147483646", pointerEvents: "none", opacity: "0", transition: "opacity .35s",
    font: "600 15px/1.25 'Segoe UI', system-ui, sans-serif", color: "#f2f4f8", background: "rgba(20,23,31,.88)",
    border: "1px solid rgba(247,213,126,.55)", borderRadius: "999px", padding: "7px 14px 7px 8px", display: "flex", alignItems: "center", gap: "9px",
    boxShadow: "0 8px 24px rgba(0,0,0,.28)", whiteSpace: "nowrap" });
  Object.assign(step.style, { background: "#f7d57e", color: "#14171f", borderRadius: "999px", minWidth: "22px", height: "22px", display: "grid", placeItems: "center", fontSize: "12.5px" });
  cap.append(step, txt);
  d.documentElement.append(dot, cap);
  const place = (x, y) => { dot.style.transform = "translate(" + x + "px," + y + "px)"; };
  const big = (on) => { const s = on ? 10 : 7; dot.style.width = dot.style.height = 2 * s + "px"; dot.style.margin = -s + "px 0 0 " + -s + "px"; };
  const held = new Map(); // pointerId -> { target, x, y }
  window.__demo = {
    pos: { right: "18px", top: "66px" },
    caption(n, text) {
      if (!text) { cap.style.opacity = "0"; return; }
      step.textContent = n; step.style.display = n ? "grid" : "none"; txt.textContent = text;
      Object.assign(cap.style, { left: "", right: "", top: "", bottom: "" }, this.pos); cap.style.opacity = "1";
    },
    dot(show) { dot.style.opacity = show ? "1" : "0"; },
    press() { big(true); setTimeout(() => big(false), 140); },
    at(x, y) { place(x, y); },
    /** type: down | move | up. o: { pointerType, pressure, shift } */
    input(type, x, y, o = {}) {
      const pt = o.pointerType || "pen", id = pt === "mouse" ? 1 : 2, h = held.get(id);
      const target = type === "down" || !h ? d.elementFromPoint(x, y) : h.target;
      if (!target) return false;
      const down = type === "down" || (type === "move" && !!h);
      const init = { bubbles: true, cancelable: true, composed: true, view: window, pointerId: id, pointerType: pt, isPrimary: true,
        clientX: x, clientY: y, screenX: x, screenY: y, width: 1, height: 1, shiftKey: !!o.shift,
        pressure: down ? (pt === "mouse" ? 0.5 : (o.pressure ?? 0.5)) : 0, buttons: down ? 1 : 0, button: type === "move" ? -1 : 0 };
      place(x, y);
      if (type === "down") { held.set(id, { target, x, y }); big(true); dot.style.opacity = "1"; }
      target.dispatchEvent(new PointerEvent("pointer" + type, init));
      if (type === "up") {
        held.delete(id); big(false);
        const over = d.elementFromPoint(x, y);
        if (h && Math.hypot(x - h.x, y - h.y) < 8 && over && (h.target === over || h.target.contains(over) || over.contains(h.target)))
          h.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, shiftKey: !!o.shift, detail: 1 }));
      }
      return true;
    },
  };
})()`;

/**
 * Records frames on the script's own clock: a screenshot each time the recording's time passes a
 * frame boundary. Input steps advance the clock by the time a person would take (tick); waiting for
 * the app (animations, saving, recognition) advances it with real time (wait). So a slow screenshot
 * or a busy machine never changes the pace of the GIF, and nothing the app does is sped up.
 */
export class Recorder {
  /** pages: one page, or [left, right] for a side-by-side recording (both captured every frame). */
  constructor(pages, dir, { fps = 12 } = {}) {
    this.pages = Array.isArray(pages) ? pages : [pages];
    this.dir = dir;
    this.fps = fps;
    this.frames = [];
    this.cap = null;
    this.on = false;
  }
  async start() {
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(this.dir, { recursive: true });
    this.frames = [];
    this.vt = 0;
    this.lastCap = 0;
    this.on = true;
    await this.capture(0);
  }
  /** The caption under the GIF (drawn by gif.py, outside the app), from this frame on. */
  caption(n, text) {
    if (process.env.DEMO_TIMING) console.log(`[timing] ${((Date.now() - (this.t0 ??= Date.now())) / 1000).toFixed(1)} s real, ${this.frames.length} frames, ${((this.shotMs ?? 0) / 1000).toFixed(1)} s in screenshots, step ${n}`);
    this.cap = text ? { n, text } : null;
  }
  async capture(t) {
    const n = String(this.frames.length).padStart(5, "0");
    const s0 = Date.now();
    const shots = await Promise.all(this.pages.map((p) => p.send("Page.captureScreenshot", { format: "png" })));
    this.shotMs = (this.shotMs ?? 0) + Date.now() - s0;
    if (process.env.DEMO_TIMING && Date.now() - s0 > 600 && !this.slowSeen) { this.slowSeen = true; console.log(`[timing] first slow screenshot at frame ${this.frames.length}: ${Date.now() - s0} ms`, new Error().stack.split("\n").slice(2, 6).join(" | ")); }
    const files = shots.map((_, i) => `${n}${"ab"[i]}.png`);
    await Promise.all(shots.map((r, i) => fs.writeFile(path.join(this.dir, files[i]), Buffer.from(r.data, "base64"))));
    this.frames.push({ file: files[0], file2: files[1], t, cap: this.cap });
  }
  /** Input time: advances the recording clock by `ms`, capturing at each frame boundary passed. */
  async tick(ms) {
    if (!this.on) return;
    this.vt += ms / 1000;
    const f = 1 / this.fps;
    while (this.vt - this.lastCap >= f - 1e-9) {
      this.lastCap += f;
      await this.capture(this.lastCap);
    }
  }
  /** App time: lets `ms` of real time pass, capturing along the way. */
  async wait(ms) {
    if (!this.on) return sleep(ms);
    const f = 1000 / this.fps, t0 = Date.now();
    for (let done = 0; done < ms; done += f) {
      const lag = t0 + done + f - Date.now();
      if (lag > 0) await sleep(lag);
      await this.tick(Math.min(f, ms - done));
    }
  }
  /** Waits for the app (real time, captured) until fn() is truthy. */
  async until(fn, ms, what) {
    const t0 = Date.now();
    let last;
    while (Date.now() - t0 < ms) {
      try { last = await fn(); if (last) return last; } catch (e) { last = e.message; }
      await this.wait(1000 / this.fps);
    }
    throw new Error(`timeout: ${what} (last: ${JSON.stringify(last)?.slice(0, 200)})`);
  }
  async stop(hold = 1200) {
    await this.tick(1000 / this.fps);
    this.on = false;
    await fs.writeFile(path.join(this.dir, "frames.json"), JSON.stringify({ frames: this.frames, end: this.vt + hold / 1000 }));
    return this.frames.length;
  }
}

/** Pen, mouse, keyboard and captions on one page, at a human pace (times go to the recorder's clock). */
export function actor(page, clock = { tick: async () => {}, wait: sleep, until: waitFor }) {
  const { js } = page;
  const inp = (type, x, y, o = {}) => js(`__demo.input(${JSON.stringify(type)}, ${x}, ${y}, ${JSON.stringify(o)})`);
  const self = {
    clock,
    wait: (ms) => self.clock.wait(ms),
    /** One pen stroke through [[x, y, pressure?], ...] in page pixels; `dt` ms between samples. */
    async pen(points, { dt = 9, pressure = 0.55, pointerType = "pen", shift = false } = {}) {
      const p = (q) => q[2] ?? pressure;
      await inp("down", points[0][0], points[0][1], { pointerType, pressure: p(points[0]), shift });
      for (const q of points.slice(1)) { await inp("move", q[0], q[1], { pointerType, pressure: p(q), shift }); await self.clock.tick(dt); }
      const last = points.at(-1);
      await inp("up", last[0], last[1], { pointerType, shift });
      self.last = [last[0], last[1]];
    },
    async tap(x, y, { pointerType = "pen", shift = false, hold = 70 } = {}) {
      await inp("move", x, y, { pointerType });
      await inp("down", x, y, { pointerType, shift });
      await self.clock.tick(hold);
      await inp("up", x, y, { pointerType, shift });
      self.last = [x, y];
    },
    /**
     * Two quick taps. Sent back to back in real time, with no frame captured in between: a
     * screenshot takes longer than the app allows between the taps of a double-tap.
     */
    async doubleTap(x, y, { pointerType = "pen" } = {}) {
      // Busy-wait, not setTimeout: a headless page clamps timers to 1 s, which would split the taps.
      await js(`(() => { const o = ${JSON.stringify({ pointerType })}, pause = (ms) => { const t = performance.now() + ms; while (performance.now() < t); };
        for (let i = 0; i < 2; i++) { __demo.input("down", ${x}, ${y}, o); pause(60); __demo.input("up", ${x}, ${y}, o); pause(90); } })()`);
      await self.clock.tick(300);
      self.last = [x, y];
    },
    /** Moves the pointer to (x, y) at a hand's pace (hover events, so previews follow it). */
    async glide(x, y, { from, steps = 12, dt = 16, pointerType = "mouse" } = {}) {
      const [x0, y0] = from ?? self.last ?? [x - 120, y + 80];
      await js("__demo.dot(true)");
      for (let i = 1; i <= steps; i++) {
        const k = i / steps, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        await inp("move", x0 + (x - x0) * e, y0 + (y - y0) * e, { pointerType });
        await self.clock.tick(dt);
      }
      self.last = [x, y];
    },
    /** Glide to an element and tap it. */
    async click(selector, { pointerType = "mouse", glide = true, wait = 260 } = {}) {
      const c = await self.center(selector);
      if (glide) await self.glide(c[0], c[1], { pointerType });
      await self.tap(c[0], c[1], { pointerType });
      await self.wait(wait);
    },
    /** Glide to a text field and put the caret in it (a synthetic press does not focus a field). */
    async focus(selector, { wait = 150 } = {}) {
      const c = await self.center(selector);
      await self.glide(c[0], c[1]);
      await js(`(() => { __demo.press(); const e = document.querySelector(${JSON.stringify(selector)}); e.focus(); const n = e.value?.length ?? 0; e.setSelectionRange?.(n, n); })()`);
      self.last = c;
      await self.wait(wait);
    },
    /** Press at a, move to b, release (library tiles, handles). */
    async drag(a, b, { steps = 26, dt = 16, pointerType = "mouse" } = {}) {
      const pts = [a];
      for (let i = 1; i <= steps; i++) {
        const k = i / steps, e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        pts.push([a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]);
      }
      await self.pen(pts, { dt, pointerType });
    },
    /** Finds a selection handle by the cursor the page shows over it, near a guess (not recorded). */
    async handle(cursor, gx, gy, { radius = 40, step = 3 } = {}) {
      const found = await js(`(() => {
        const probe = (x, y) => { __demo.input("move", x, y, { pointerType: "mouse" }); const e = document.elementFromPoint(x, y); return e ? getComputedStyle(e).cursor : ""; };
        const pts = [];
        for (let dy = -${radius}; dy <= ${radius}; dy += ${step}) for (let dx = -${radius}; dx <= ${radius}; dx += ${step}) pts.push([dx, dy]);
        pts.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
        for (const [dx, dy] of pts) {
          const x = ${gx} + dx, y = ${gy} + dy;
          if (probe(x, y) !== ${JSON.stringify(cursor)}) continue;
          let x0 = x, x1 = x, y0 = y, y1 = y;
          while (x0 > x - 30 && probe(x0 - 1, y) === ${JSON.stringify(cursor)}) x0--;
          while (x1 < x + 30 && probe(x1 + 1, y) === ${JSON.stringify(cursor)}) x1++;
          const cx = (x0 + x1) / 2;
          while (y0 > y - 30 && probe(cx, y0 - 1) === ${JSON.stringify(cursor)}) y0--;
          while (y1 < y + 30 && probe(cx, y1 + 1) === ${JSON.stringify(cursor)}) y1++;
          return [cx, (y0 + y1) / 2];
        }
        return null;
      })()`);
      if (!found) throw new Error(`no ${cursor} handle near ${Math.round(gx)},${Math.round(gy)}`);
      return found;
    },
    async center(selector) {
      const c = await js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`);
      if (!c) throw new Error("not on the page: " + selector);
      return c;
    },
    /** Types into the focused field one character at a time (value + input event), then lets go of it. */
    async type(text, { dt = 55, keep = false } = {}) {
      for (const ch of text) {
        await js(`(() => { const e = document.activeElement; if (!e || !("value" in e)) throw new Error("no field has the focus"); const s = e.selectionStart ?? e.value.length, t = e.selectionEnd ?? s; e.value = e.value.slice(0, s) + ${JSON.stringify(ch)} + e.value.slice(t); e.setSelectionRange?.(s + 1, s + 1); e.dispatchEvent(new InputEvent("input", { bubbles: true, data: ${JSON.stringify(ch)}, inputType: "insertText" })); })()`);
        await self.clock.tick(dt);
      }
      if (!keep) await js("document.activeElement && document.activeElement.blur && document.activeElement.blur()");
    },
    caption: async (n, text) => { self.clock.caption?.(n, text); },
    overlay: () => js(OVERLAY),
  };
  return self;
}

/** A smooth closed loop around a box (lasso / circle-to-recognise). */
export function loop(x0, y0, x1, y1, pad = 22, n = 44) {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2 + pad, ry = (y1 - y0) / 2 + pad;
  return Array.from({ length: n + 4 }, (_, i) => { const t = -Math.PI / 2 + (i / n) * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t), 0.5]; });
}

/** Adds points so a stroke is reported as densely as a live Pencil (~every `step` px). */
export function densify(points, step = 4) {
  const d = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1], q = points[i], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let k = 1; k <= n; k++) d.push(p.map((v, j) => v + ((q[j] ?? v) - v) * (k / n)));
  }
  return d;
}

export const line = (x0, y0, x1, y1, n = 16) => Array.from({ length: n + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);

export function browserPath() {
  return ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
}

/**
 * Loads the app's own TypeScript (symbol geometry, the test handwriting font) into this script with
 * esbuild, so scenes aim at real pins instead of guessed coordinates.
 */
export async function loadTs(code) {
  const esbuild = await import("esbuild");
  const r = await esbuild.build({ stdin: { contents: code, resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "esm", platform: "node", write: false, logLevel: "silent" });
  return import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64"));
}
