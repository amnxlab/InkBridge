// Handwriting to maths, sticky notes and the Select geometry: the pure parts, plus the download,
// the request handler and (when the model files are on this machine) real recognition.
import { describe, expect, it } from "vitest";
import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { MODEL_SIZE, inkBounds, letterHeight, rasterize, toPixelValues } from "../shared/math/raster";
import { decodeIds, tidyLatex, vocabFrom } from "../shared/math/latex";
import { flattenPath, outlineOf, parseTransform } from "../shared/math/outline";
import { LIMITS, MATH_PATH_RE, stretchStrokes, transformStrokes, validateStroke, type Stroke } from "../shared/drawing";
import { NOTE_COLORS, mathBox, noteRect, renderSvg, strokesBounds } from "../shared/render";
import { textLines, wrapText } from "../shared/text";
import { parseClientMessage } from "../shared/protocol";
import { emptyDrawing } from "../shared/drawing";
import { insertMathBlock } from "../src/storage/markdown";
import { makeTypesetter, loadRecognizer } from "../src/math/core";
import { MathModel, MODEL_BYTES, MODEL_FILES, type Fetcher, type ModelStorage } from "../src/math/model";
import { makeMathHandler } from "../src/math/handler";
import type { ClientConn } from "../src/connection/server";
import { handwrite, type Node } from "./fixtures/handwriting";

const typeset = makeTypesetter();

describe("handwriting picture for the model", () => {
  it("is white without ink, has dark ink where strokes are, and keeps the proportions", () => {
    const blank = rasterize([]);
    expect(blank.length).toBe(MODEL_SIZE * MODEL_SIZE);
    expect(blank.every((v) => v === 1)).toBe(true);
    // A wide horizontal line: letterboxed, so the ink sits in a band in the middle rows only.
    const g = rasterize([[0, 0, 400, 0], [0, 20, 400, 20]], { size: 64 });
    let darkRows = 0;
    for (let y = 0; y < 64; y++) {
      let dark = false;
      for (let x = 0; x < 64; x++) if (g[y * 64 + x] < 0.5) dark = true;
      if (dark) darkRows++;
    }
    expect(darkRows).toBeGreaterThan(0);
    expect(darkRows).toBeLessThan(20);
    expect(g[0]).toBe(1); // margin stays white
    const px = toPixelValues(g, 64);
    expect(px.length).toBe(3 * 64 * 64);
    expect(px[0]).toBe(1);
    expect(px.some((v) => v < 0)).toBe(true);
  });

  it("measures ink and letter height", () => {
    expect(inkBounds([])).toBeNull();
    expect(inkBounds([[1, 2, 5, 9]])).toEqual({ x0: 1, y0: 2, x1: 5, y1: 9 });
    const strokes = handwrite(["a", "b", "c"], { seed: 3 });
    const h = letterHeight(strokes);
    expect(h).toBeGreaterThan(10);
    expect(h).toBeLessThan(80);
  });
});

describe("model output to LaTeX", () => {
  it("decodes byte-level tokens and tidies the spacing", () => {
    const vocab = vocabFrom({
      model: { vocab: { "<pad>": 0, "<s>": 1, "</s>": 2, "\\frac": 3, "{": 4, "a": 5, "}": 6, "Ġb": 7, "Ġ": 8 } },
      added_tokens: [0, 1, 2].map((id) => ({ id, special: true })),
    });
    expect(decodeIds([1, 3, 4, 5, 6, 4, 7, 6, 2], vocab)).toBe("\\frac{a}{ b}");
    expect(tidyLatex("\\frac { a } { b }")).toBe("\\frac{a}{b}");
    expect(tidyLatex("\\alpha x + 1")).toBe("\\alpha x+1"); // a command keeps the space before a letter
    expect(tidyLatex("a \\! b")).toBe("a b");
    expect(tidyLatex("\\begin{matrix} a & b \\\\ c & d \\\\ \\end{matrix}")).toBe("\\begin{matrix}a&b\\\\ c&d\\end{matrix}"); // "\\\\ " keeps its space, like LaTeX-OCR
  });
});

describe("typeset outline", () => {
  it("turns every path command into absolute M L Q C Z", () => {
    const out: string[] = [];
    flattenPath("m 1 1 h 2 v 2 H 0 V 0 z t 1 1 s 1 1 2 2 a 1 1 0 0 1 2 0", parseTransform("translate(1 1) scale(2)"), (c, p) => out.push(c + p.join(",")));
    expect(out.join(" ")).toMatch(/^[MLQCZ0-9 .,-]*$/);
    expect(out[0]).toBe("M3,3"); // (1, 1) scaled by 2, moved by 1
    expect(out[1]).toBe("L7,3");
    expect(parseTransform("matrix(1 0 0 -1 0 5)")).toEqual([1, 0, 0, -1, 0, 5]);
  });

  it("typesets LaTeX with MathJax into a path the drawing format accepts", () => {
    const x = typeset("x^2");
    expect(x.error).toBeUndefined();
    expect(x.d.length).toBeGreaterThan(50);
    expect(x.d).toMatch(MATH_PATH_RE);
    const frac = typeset("\\frac{a+b}{c}");
    expect(frac.h).toBeGreaterThan(x.h); // a fraction is taller than a power
    const big = typeset("\\int_0^1 \\begin{pmatrix} \\alpha & \\beta \\\\ \\gamma & \\nabla \\end{pmatrix} dx");
    expect(big.d).toMatch(MATH_PATH_RE);
    expect(big.w).toBeGreaterThan(frac.w);
  });

  it("reports bad LaTeX instead of drawing an error box", () => {
    const bad = typeset("\\frac{a}{");
    expect(bad.d).toBe("");
    expect(bad.error).toBeTruthy();
    expect(typeset("\\notacommand x").d).toBe("");
  });

  it("outlines a plain SVG tree with the origin at the top left", () => {
    const o = outlineOf({ kind: "svg", attributes: { viewBox: "0 -1000 2000 1000" }, children: [{ kind: "rect", attributes: { x: "0", y: "-1000", width: "1000", height: "1000" } }] });
    expect(o.w).toBeCloseTo(2, 3);
    expect(o.h).toBeCloseTo(1, 3);
    expect(o.d.startsWith("M0 0")).toBe(true);
  });
});

const eq = (over: Partial<Stroke> = {}): Stroke => {
  const t = typeset("\\frac{1}{2}");
  return { id: "eqeq", t: 1, color: "auto", width: 2, pen: false, pts: [100, 50, 0], kind: "math", text: t.tex, d: t.d, dim: [t.w, t.h], size: 30, ...over };
};
const note = (over: Partial<Stroke> = {}): Stroke => ({ id: "note", t: 2, color: "auto", width: 2, pen: false, pts: [10, 30, 0], kind: "text", text: "Check the relay coil voltage", font: "kalam", size: 20, note: true, ...over });
const ink = (): Stroke => ({ id: "inkk", t: 3, color: "auto", width: 2, pen: true, pts: [0, 0, 0.5, 100, 50, 0.5] });

describe("equations and sticky notes in the drawing format", () => {
  it("accepts a typeset equation and rejects anything but numbers in its outline", () => {
    expect(validateStroke(eq())).toMatchObject({ kind: "math", size: 30 });
    expect(() => validateStroke(eq({ d: "M0 0 L1 1\"/><script>" }))).toThrow(/outline/);
    expect(() => validateStroke(eq({ d: "M0 0 A1 1 0 0 0 1 1" }))).toThrow(/outline/);
    expect(() => validateStroke(eq({ text: " " }))).toThrow(/source/);
    expect(() => validateStroke(eq({ text: "x".repeat(LIMITS.maxTexChars + 1) }))).toThrow(/source/);
    expect(() => validateStroke(eq({ dim: [1] as unknown as [number, number] }))).toThrow(/size/);
    expect(() => validateStroke(eq({ pts: [0, 0, 0, 1, 1, 0] }))).toThrow(/anchor/);
  });

  it("keeps note colour and width, drops the default colour, rejects others", () => {
    expect(validateStroke(note({ fill: "blue", nw: 180 }))).toMatchObject({ fill: "blue", nw: 180 });
    expect(validateStroke(note({ fill: "yellow" })).fill).toBeUndefined();
    expect(() => validateStroke(note({ fill: "red" as never }))).toThrow(/colour/);
    expect(() => validateStroke(note({ nw: 5 }))).toThrow();
    // A plain text (not a note) never carries note fields.
    expect(validateStroke(note({ note: undefined, fill: "blue", nw: 180 }))).not.toHaveProperty("fill");
  });

  it("renders equations as a path and notes in their colour, with nothing executable", () => {
    const d = emptyDrawing("ink_abcdef", 800, 600, "blank", false);
    d.strokes = [eq(), note({ fill: "green", nw: 200 }), ink()];
    const svg = renderSvg(d, { exportWidth: 680 });
    expect(svg).toMatch(/<path[^>]*transform="matrix\(30 0 0 30 100 50\)"/);
    expect(svg).toContain(`fill="${NOTE_COLORS.green.fill}"`);
    expect(svg).not.toMatch(/<script|on\w+=|href=|foreignObject/i);
    const b = strokesBounds(d.strokes)!;
    const m = mathBox(eq());
    expect(b.x + b.w).toBeGreaterThanOrEqual(m.x + m.w);
  });

  it("wraps note text to the card width", () => {
    const measure = (s: string) => s.length * 10;
    expect(wrapText("aa bb cc", 50, measure)).toEqual(["aa bb", "cc"]);
    expect(wrapText("a\nb", 100, measure)).toEqual(["a", "b"]);
    expect(wrapText("x abcdefghij y", 40, measure)).toEqual(["x", "abcd", "efgh", "ij y"]);
    expect(textLines(note({ nw: 120 }), measure).length).toBeGreaterThan(1);
    expect(textLines(note(), measure)).toEqual(["Check the relay coil voltage"]);
    const card = noteRect({ x: 10, y: 10, w: 30, h: 20 }, 20, 200);
    expect(card.w).toBe(200);
    expect(card.h).toBeGreaterThanOrEqual(200 * 0.62);
  });
});

describe("Select: resize, stretch, rotate", () => {
  it("scales equations and note widths with the corner handles", () => {
    const [e, n] = transformStrokes([eq(), note({ nw: 200 })], 0, 0, 2, 0, 0);
    expect(e.size).toBe(60);
    expect(e.pts.slice(0, 2)).toEqual([200, 100]);
    expect(n.nw).toBe(400);
    expect(n.size).toBe(40);
  });

  it("stretches ink, widens notes keeping the anchored edge, and never distorts text or equations", () => {
    const [i, n, e] = stretchStrokes([ink(), note({ nw: 200 }), eq()], 0, 0, 1.5, 1);
    expect(i.pts).toEqual([0, 0, 0.5, 150, 50, 0.5]);
    expect(n.nw).toBe(300);
    expect(e).toEqual(eq());
    // Left handle: anchor on the right edge, the right edge stays where it was.
    const pad = Math.max(6, 20 * 0.45);
    const right = 10 - pad + 200;
    const [w] = stretchStrokes([note({ nw: 200 })], right, 0, 0.5, 1);
    expect(w.nw).toBe(100);
    expect(w.pts[0] - pad + w.nw!).toBeCloseTo(right, 1);
    expect(stretchStrokes([note({ nw: 200 })], 0, 0, 0.01, 1)[0].nw).toBe(LIMITS.minNoteWidth);
  });
});

describe("maths in notes and on the wire", () => {
  it("puts LaTeX as a display block under the drawing, in order", () => {
    const md = "# Notes\n\n![[ink_abcdef.svg]]\nafter\n";
    const one = insertMathBlock(md, "ink_abcdef", "x^2");
    expect(one.underDrawing).toBe(true);
    expect(one.text).toBe("# Notes\n\n![[ink_abcdef.svg]]\n\n$$\nx^2\n$$\nafter\n");
    const two = insertMathBlock(one.text, "ink_abcdef", "$y$");
    expect(two.text).toContain("$$\nx^2\n$$\n\n$$\ny\n$$\nafter");
    const none = insertMathBlock("text\n\n", "ink_zzzzzz", "a");
    expect(none).toEqual({ text: "text\n\n$$\na\n$$\n", underDrawing: false });
  });

  it("parses maths requests and rejects bad ones", () => {
    const m = parseClientMessage(JSON.stringify({ v: 1, type: "RECOGNIZE_MATH", requestId: 4, strokes: [[0, 0, 5, 5]] }));
    expect(m).toMatchObject({ type: "RECOGNIZE_MATH", requestId: 4 });
    expect(parseClientMessage(JSON.stringify({ v: 1, type: "RENDER_MATH", requestId: 1, tex: " x " }))).toMatchObject({ tex: "x" });
    expect(() => parseClientMessage(JSON.stringify({ v: 1, type: "RENDER_MATH", requestId: 1, tex: "" }))).toThrow();
    expect(() => parseClientMessage(JSON.stringify({ v: 1, type: "RENDER_MATH", requestId: -1, tex: "x" }))).toThrow();
    expect(() => parseClientMessage(JSON.stringify({ v: 1, type: "RENDER_MATH", requestId: 1, tex: "x".repeat(LIMITS.maxTexChars + 1) }))).toThrow();
    expect(() => parseClientMessage(JSON.stringify({ v: 1, type: "RECOGNIZE_MATH", requestId: 1, strokes: "x" }))).toThrow();
  });
});

// --- model download --------------------------------------------------------------------------

function memStore() {
  const files = new Map<string, ArrayBuffer>();
  const store: ModelStorage = {
    exists: async (p) => files.has(p),
    read: async (p) => files.get(p)!,
    write: async (p, d) => void files.set(p, d),
    rename: async (a, b) => {
      files.set(b, files.get(a)!);
      files.delete(a);
    },
    remove: async (p) => void files.delete(p),
    mkdir: async () => undefined,
    size: async (p) => files.get(p)?.byteLength ?? null,
  };
  return { files, store };
}

/** Fake files whose hashes match MODEL_FILES: we patch the expected hash per file name. */
function fakeServer(bad?: string) {
  const bodies = new Map<string, ArrayBuffer>();
  for (const f of MODEL_FILES) {
    const body = new Uint8Array(f.bytes);
    body[0] = f.name.length;
    bodies.set(f.url, body.buffer);
  }
  const hashes = new Map(MODEL_FILES.map((f) => [f.name, createHash("sha256").update(new Uint8Array(bodies.get(f.url)!)).digest("hex")]));
  const fetched: string[] = [];
  const fetcher: Fetcher = async (url, progress) => {
    fetched.push(url);
    const b = bodies.get(url)!;
    progress(b.byteLength / 2);
    progress(b.byteLength);
    if (bad && url.endsWith(bad)) return new Uint8Array(b.byteLength).buffer; // wrong content, right size
    return b;
  };
  return { fetcher, fetched, hashes };
}

describe("maths model download", () => {
  // The real hashes are pinned; for the test we swap them for the fake files' hashes.
  const withHashes = async (hashes: Map<string, string>, fn: () => Promise<void>) => {
    const saved = MODEL_FILES.map((f) => f.sha256);
    MODEL_FILES.forEach((f) => ((f as { sha256: string }).sha256 = hashes.get(f.name)!));
    try {
      await fn();
    } finally {
      MODEL_FILES.forEach((f, i) => ((f as { sha256: string }).sha256 = saved[i]));
    }
  };

  it("pins every file by size and SHA-256 at two hosts only", () => {
    for (const f of MODEL_FILES) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(new URL(f.url).protocol).toBe("https:");
      expect(["huggingface.co", "cdn.jsdelivr.net"]).toContain(new URL(f.url).hostname);
      expect(f.url).toMatch(/1cef9f0bdcd6a4c63df7de1311fb0894593340cc|onnxruntime-web@1\.31\.1/);
    }
    expect(MODEL_BYTES).toBeGreaterThan(130e6);
  }, 120_000);

  it("downloads, verifies, reports progress, and does not download twice", async () => {
    const { store, files } = memStore();
    const srv = fakeServer();
    await withHashes(srv.hashes, async () => {
      const m = new MathModel(store, "p/math", srv.fetcher);
      expect(await m.refresh()).toBe("missing");
      const seen: number[] = [];
      m.on(() => seen.push(m.progress));
      expect(await m.download()).toBe(true);
      expect(m.state).toBe("ready");
      expect(seen.some((p) => p > 0 && p < 1)).toBe(true);
      expect([...files.keys()].some((k) => k.endsWith(".part"))).toBe(false);
      expect(await new MathModel(store, "p/math", srv.fetcher).refresh()).toBe("ready");
      srv.fetched.length = 0;
      expect(await m.download()).toBe(true);
      expect(srv.fetched).toEqual([]);
      await m.remove();
      expect(files.size).toBe(0);
      expect(m.state).toBe("missing");
    });
  }, 120_000);

  it("refuses a file with the wrong checksum and leaves nothing half-written", async () => {
    const { store, files } = memStore();
    const srv = fakeServer("decoder_model.onnx");
    await withHashes(srv.hashes, async () => {
      const m = new MathModel(store, "p/math", srv.fetcher);
      expect(await m.download()).toBe(false);
      expect(m.error).toMatch(/checksum/);
      expect([...files.keys()].some((k) => k.endsWith(".part") || k.endsWith("decoder_model.onnx"))).toBe(false);
      expect(m.state).toBe("broken"); // the files before it were fine and stay
    });
  }, 120_000);
});

// --- request handler --------------------------------------------------------------------------

function conn(id = 1) {
  const sent: Record<string, unknown>[] = [];
  return { c: { id, send: (m: Record<string, unknown>) => sent.push(m) } as unknown as ClientConn, sent };
}

describe("maths requests from the iPad", () => {
  const base = () => {
    let started = 0;
    let state: "missing" | "ready" | "downloading" = "missing";
    let enabled = true;
    const h = makeMathHandler({
      render: async (tex) => typeset(tex),
      recognize: async () => {
        await new Promise((r) => setTimeout(r, 20));
        return typeset("x^2");
      },
      modelState: async () => state,
      enabled: () => enabled,
      progress: () => 0.42,
      startDownload: () => void started++,
      log: () => undefined,
    });
    return { h, started: () => started, set: (s: typeof state) => (state = s), turnOff: () => (enabled = false), turnOn: () => (enabled = true) };
  };
  const rec = { v: 1, type: "RECOGNIZE_MATH" as const, requestId: 1, strokes: [[0, 0, 1, 1]] };

  it("typesets typed LaTeX without the model, and says why bad LaTeX fails", async () => {
    const { h } = base();
    const { c, sent } = conn();
    await h(c, { v: 1, type: "RENDER_MATH", requestId: 2, tex: "\\sqrt{2}" });
    expect(sent[0]).toMatchObject({ type: "MATH", requestId: 2, ok: true, tex: "\\sqrt{2}" });
    await h(c, { v: 1, type: "RENDER_MATH", requestId: 3, tex: "\\frac{" });
    expect(sent[1]).toMatchObject({ ok: false, reason: "invalid", tex: "\\frac{" });
  });

  it("starts the download if the model is not there yet, reports progress, honours off (installed or not), and reads once ready", async () => {
    const t = base();
    const { c, sent } = conn();
    await t.h(c, rec);
    expect(sent[0]).toMatchObject({ ok: false, reason: "setup" });
    expect(t.started()).toBe(1);
    t.set("downloading");
    await t.h(c, rec);
    expect(sent[1]).toMatchObject({ ok: false, reason: "setup" });
    expect(String(sent[1].message)).toContain("42%");
    expect(t.started()).toBe(1); // no second download while one runs
    t.set("missing");
    t.turnOff();
    await t.h(c, rec);
    expect(sent[2]).toMatchObject({ ok: false, reason: "declined" });
    expect(t.started()).toBe(1);
    t.set("ready");
    await t.h(c, rec);
    expect(sent[3]).toMatchObject({ ok: false, reason: "declined" }); // off means off, even when installed
    t.turnOn();
    await t.h(c, rec);
    expect(sent[4]).toMatchObject({ ok: true, tex: "x^2" });
  });

  it("reads one equation at a time per device", async () => {
    const t = base();
    t.set("ready");
    const { c, sent } = conn();
    await Promise.all([t.h(c, rec), t.h(c, { ...rec, requestId: 2 })]);
    expect(sent.find((m) => m.requestId === 2)).toMatchObject({ ok: false, reason: "busy" });
    expect(sent.find((m) => m.requestId === 1)).toMatchObject({ ok: true });
  });
});

// --- real recognition (only where the model files are on this machine) --------------------------

const MODEL_DIR = process.env.INKBRIDGE_MATH_MODEL ?? "";
const WASM = path.join(__dirname, "..", "node_modules", "onnxruntime-web", "dist", "ort-wasm-simd-threaded.wasm");
const haveModel = !!MODEL_DIR && existsSync(path.join(MODEL_DIR, "encoder_model.onnx")) && existsSync(WASM);

describe.skipIf(!haveModel)("real handwriting recognition (pix2text-mfr)", () => {
  const cases: [string, Node][] = [
    ["x^{2}+y^{2}=r^{2}", [{ sup: "2", base: "x" }, "+", { sup: "2", base: "y" }, "=", { sup: "2", base: "r" }]],
    ["E=mc^{2}", ["E", "=", "m", { sup: "2", base: "c" }]],
    ["\\frac{a+b}{c}", { num: "a+b", den: "c" }],
    ["\\int_{0}^{1}xdx", { int: ["x", "dx"], lo: "0", hi: "1" }],
    ["\\alpha+\\beta=\\pi", ["\\alpha", "+", "\\beta", "=", "\\pi"]],
    ["\\sqrt{x+1}", { sqrt: "x+1" }],
    ["\\frac{dy}{dx}", { num: "dy", den: "dx" }],
    ["x_{1}+x_{2}", [{ sub: "1", base: "x" }, "+", { sub: "2", base: "x" }]],
  ];
  // Compare what a reader sees: no spaces, no braces around single tokens, \mathrm{d} = d.
  const norm = (s: string) => s.replace(/\\mathrm\{d\}/g, "d").replace(/\\[,;: ]/g, "").replace(/\s+/g, "").replace(/\{(\\?\w)\}/g, "$1");

  it("reads synthetic handwriting of common engineering formulas", async () => {
    const read = await loadRecognizer({
      wasm: new Uint8Array(readFileSync(WASM)).buffer,
      encoder: new Uint8Array(readFileSync(path.join(MODEL_DIR, "encoder_model.onnx"))).buffer,
      decoder: new Uint8Array(readFileSync(path.join(MODEL_DIR, "decoder_model.onnx"))).buffer,
      tokenizer: readFileSync(path.join(MODEL_DIR, "tokenizer.json"), "utf8"),
    });
    let right = 0;
    const lines: string[] = [];
    for (const [i, [want, node]] of cases.entries()) {
      const got = await read(handwrite(node, { seed: 7 + i }));
      const ok = norm(got) === norm(want);
      if (ok) right++;
      lines.push(`${ok ? "ok " : "-- "} ${want}  ->  ${got}`);
      // Whatever it reads must typeset (that is what the iPad shows and the user corrects).
      expect(typeset(got).d, got).not.toBe("");
    }
    console.log(lines.join("\n"));
    expect(right).toBeGreaterThanOrEqual(6);
  }, 300_000);
});

describe("the installer fetches the same maths model", () => {
  it("scripts/install.ps1 pins every file to the same URL, size and SHA-256 as the plugin", () => {
    const ps = readFileSync(path.join(__dirname, "..", "scripts", "install.ps1"), "utf8");
    const hf = /\$HF = "([^"]+)"/.exec(ps)?.[1] ?? "", ort = /\$ORT = "([^"]+)"/.exec(ps)?.[1] ?? "";
    for (const f of MODEL_FILES) {
      const row = ps.split("\n").find((l) => l.includes(`name = "${f.name}"`)) ?? "";
      const url = (/url = "([^"]+)"/.exec(row)?.[1] ?? "").replace("$HF", hf).replace("$ORT", ort);
      expect(url, f.name).toBe(f.url);
      expect(row, f.name).toContain(`bytes = ${f.bytes};`);
      expect(row, f.name).toContain(`sha256 = "${f.sha256}"`);
    }
  });
});
