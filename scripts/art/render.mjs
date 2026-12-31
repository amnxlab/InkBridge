// Renders the README images from the HTML pages in this folder with headless Edge/Chrome.
// Inputs: docs/images/src/* (from npm run screenshots) and assets/brand/*. Output: docs/images/*.png
//   node scripts/art/render.mjs
import { spawn } from "child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { pathToFileURL } from "url";
import { connectPage } from "../../tests/e2e/cdp.mjs";

const DBG = 9336;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browserPath = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe"].find(existsSync);
const pages = [
  // [page, output, query, root selector]
  ["banner.html", "banner.png", "", "body"],
  ["social.html", "social-preview.png", "", "#root", 1], // GitHub social preview: 1280x640, under 1 MB
  ["hero.html", "hero.png", "", "#root"],
  // One opaque image: the Obsidian directory's listing page does not support <picture> light/dark variants.
  ["how-it-works.html", "how-it-works.png", "?panel", "#root"],
  ["tools.html", "tools.png", "", "#root"],
  ["text.html", "handwriting-to-text.png", "", "#root"],
  ["text-panel.html", "text-panel.png", "", "#root"],
  ["themes.html", "themes.png", "", "#root"],
  ["live.html", "live-preview.png", "", "#root"],
  ["ready.html", "ipad-ready.png", "", "#root"],
  ["pairing.html", "pairing.png", "", "#root"],
];

// The drawing's "auto" ink follows the page colour scheme; the banner needs it fixed on each background.
const src = path.resolve("docs/images/src");
const svg = readFileSync(path.join(src, "demo-final.svg"), "utf8").replace(/<style>.*?<\/style>/s, "");
const fixed = (c) => svg.replace(/class="a"/g, `fill="${c}"`).replace(/class="s"/g, `stroke="${c}"`);
writeFileSync(path.join(src, "demo-on-dark.svg"), fixed("#e8eaf0"));
writeFileSync(path.join(src, "demo-on-light.svg"), fixed("#1f2328"));

const tmp = mkdtempSync(path.join(os.tmpdir(), "inkbridge-art-"));
const browser = spawn(browserPath, ["--headless=new", `--remote-debugging-port=${DBG}`, `--user-data-dir=${tmp}`, "--no-first-run", "--allow-file-access-from-files", "--window-size=1600,1000", "about:blank"], { stdio: "ignore" });
try {
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${DBG}/json`)).ok) break; } catch {} await sleep(150); }
  const page = await connectPage(DBG, (t) => t.type === "page");
  await page.send("Page.enable");
  await page.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  const only = process.argv.slice(2); // e.g. node scripts/art/render.mjs how-it-works.png
  for (const [file, outName, query, root, scale = 2] of pages) {
    if (only.length && !only.includes(outName)) continue;
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 2, mobile: false });
    await page.send("Page.navigate", { url: pathToFileURL(path.resolve("scripts/art", file)).href + query });
    await sleep(300);
    await page.js(`new Promise((r) => { const done = () => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))).then(() => document.fonts.ready).then(r); document.readyState === "complete" ? done() : addEventListener("load", done); })`);
    const box = await page.js(`(() => { const b = document.querySelector(${JSON.stringify(root)}); const r = b.getBoundingClientRect(); return { x: r.x, y: r.y, width: Math.ceil(Math.max(r.width, b.scrollWidth)), height: Math.ceil(Math.max(r.height, b.scrollHeight)) }; })()`);
    await page.send("Emulation.setDeviceMetricsOverride", { width: Math.max(box.width, 200), height: Math.max(box.height, 100), deviceScaleFactor: scale, mobile: false });
    await sleep(200);
    const shot = await page.send("Page.captureScreenshot", { format: "png", clip: { ...box, scale: 1 }, captureBeyondViewport: true });
    writeFileSync(path.resolve("docs/images", outName), Buffer.from(shot.data, "base64"));
    console.log(`docs/images/${outName}  ${box.width * scale}x${box.height * scale}`);
  }
  page.close();
} finally {
  browser.kill();
}
