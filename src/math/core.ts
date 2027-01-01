// Typesetting and recognition, without any messaging: used by the maths worker inside Obsidian and
// by the stand-alone PoC server (Node) the end-to-end tests run against.
//
//  - typesetting: MathJax (TeX input, SVG output, no font cache) -> one outline path (shared/math/outline)
//  - recognition: strokes -> 384 x 384 picture (shared/math/raster) -> pix2text-mfr encoder/decoder
//    (ONNX Runtime Web, WebAssembly, one thread) -> greedy decoding -> LaTeX
import * as ort from "onnxruntime-web/wasm";
import { mathjax } from "mathjax-full/js/mathjax.js";
import { TeX } from "mathjax-full/js/input/tex.js";
import { SVG } from "mathjax-full/js/output/svg.js";
import { liteAdaptor } from "mathjax-full/js/adaptors/liteAdaptor.js";
import { RegisterHTMLHandler } from "mathjax-full/js/handlers/html.js";
import "mathjax-full/js/input/tex/base/BaseConfiguration.js";
import "mathjax-full/js/input/tex/ams/AmsConfiguration.js";
import "mathjax-full/js/input/tex/newcommand/NewcommandConfiguration.js";
import "mathjax-full/js/input/tex/boldsymbol/BoldsymbolConfiguration.js";
import { outlineOf, type SvgNode } from "../../shared/math/outline";
import { rasterize, toPixelValues, MODEL_SIZE } from "../../shared/math/raster";
import { decodeIds, tidyLatex, vocabFrom } from "../../shared/math/latex";
import type { Typeset } from "./messages";

export interface ModelFiles {
  wasm: ArrayBuffer;
  encoder: ArrayBuffer;
  decoder: ArrayBuffer;
  tokenizer: string;
}

function findSvg(n: SvgNode): SvgNode | null {
  if (n.kind === "svg") return n;
  for (const c of n.children ?? []) {
    const f = findSvg(c);
    if (f) return f;
  }
  return null;
}

/** LaTeX -> outline. Bad LaTeX comes back with an empty outline and the reason. */
export function makeTypesetter(): (source: string) => Typeset {
  const adaptor = liteAdaptor();
  RegisterHTMLHandler(adaptor);
  const tex = new TeX({
    packages: ["base", "ams", "newcommand", "boldsymbol"],
    // Report bad LaTeX to us instead of typesetting a red error box into the drawing.
    formatError: (_jax: unknown, err: Error) => {
      throw err;
    },
  });
  const doc = mathjax.document("", { InputJax: tex, OutputJax: new SVG({ fontCache: "none" }) });
  return (source) => {
    try {
      const out: unknown = doc.convert(source, { display: true }); // a LiteElement tree
      const svg = findSvg(out as SvgNode);
      if (!svg) return { tex: source, d: "", w: 0, h: 0, error: "Nothing to show" };
      const o = outlineOf(svg);
      return { tex: source, d: o.d, w: o.w, h: o.h };
    } catch (e) {
      return { tex: source, d: "", w: 0, h: 0, error: (e as Error).message || "Invalid LaTeX" };
    }
  };
}

const BOS = 1, EOS = 2, MAX_TOKENS = 256;

/** Load the model; returns a function that reads handwriting (flat [x, y, ...] lists) as LaTeX. */
export async function loadRecognizer(files: ModelFiles): Promise<(strokes: number[][]) => Promise<string>> {
  ort.env.wasm.wasmBinary = files.wasm;
  // Obsidian's window is not cross-origin isolated, so WebAssembly threads are unavailable anyway.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  const opts: ort.InferenceSession.SessionOptions = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const enc = await ort.InferenceSession.create(new Uint8Array(files.encoder), opts);
  const dec = await ort.InferenceSession.create(new Uint8Array(files.decoder), opts);
  const vocab = vocabFrom(JSON.parse(files.tokenizer));
  return async (strokes) => {
    const pixels = new ort.Tensor("float32", toPixelValues(rasterize(strokes)), [1, 3, MODEL_SIZE, MODEL_SIZE]);
    const e = await enc.run({ [enc.inputNames[0]]: pixels });
    const hidden = e[enc.outputNames[0]];
    const ids = [BOS];
    for (let step = 0; step < MAX_TOKENS; step++) {
      const input = new ort.Tensor("int64", BigInt64Array.from(ids.map((n) => BigInt(n))), [1, ids.length]);
      const out = await dec.run({ input_ids: input, encoder_hidden_states: hidden });
      const logits = out[dec.outputNames[0]];
      const v = logits.dims[2], off = (ids.length - 1) * v, d = logits.data as Float32Array;
      let best = 0;
      for (let k = 1; k < v; k++) if (d[off + k] > d[off + best]) best = k;
      if (best === EOS) break;
      ids.push(best);
    }
    return tidyLatex(decodeIds(ids, vocab));
  };
}
