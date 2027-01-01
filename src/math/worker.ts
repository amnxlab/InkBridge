// The maths worker: runs in a Web Worker inside Obsidian, so typesetting and recognition never block
// the editor. Bundled on its own by scripts/build.mjs and embedded in main.js as text; nothing here
// is fetched from the network. The recognition model and the ONNX Runtime WebAssembly binary are
// handed in by the plugin, which downloaded them once (right after install) and checked their
// SHA-256 hashes. The work itself is in ./core.
import { loadRecognizer, makeTypesetter } from "./core";
import type { FromWorker, ToWorker } from "./messages";

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);
const typeset = makeTypesetter();
let recognize: ((strokes: number[][]) => Promise<string>) | null = null;

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  const t0 = performance.now();
  try {
    if (m.type === "render") post({ type: "done", id: m.id, ok: true, ms: performance.now() - t0, ...typeset(m.tex) });
    else if (m.type === "load") {
      recognize = await loadRecognizer(m);
      post({ type: "loaded", id: m.id, ok: true, ms: performance.now() - t0 });
    } else if (m.type === "recognize") {
      if (!recognize) throw new Error("The recognition model is not loaded.");
      const source = await recognize(m.strokes);
      post({ type: "done", id: m.id, ok: true, ms: performance.now() - t0, ...typeset(source) });
    }
  } catch (e) {
    post({ type: "failed", id: m.id, ok: false, message: (e as Error).message || String(e) });
  }
};
