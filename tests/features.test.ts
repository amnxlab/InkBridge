// Highlighter, shapes, handwriting -> text: model, rendering, protocol and the recognition route.
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import * as path from "path";
import { emptyDrawing, LIMITS, transformStrokes, validateStroke, ValidationError, type Stroke } from "../shared/drawing";
import { renderSvg, strokesBounds } from "../shared/render";
import { layoutText } from "../shared/text";
import { FONTS, FontBook, toArrayBuffer } from "../shared/fonts";
import { parseClientMessage, PROTOCOL_VERSION as V, RECOGNIZE_LIMITS } from "../shared/protocol";
import { pairDevice, startStack, TestClient, type Stack } from "./helpers";
import type { Recognizer } from "../src/recognition/windows-ink";

const fonts = new FontBook((id) => toArrayBuffer(readFileSync(path.join("assets", "fonts", FONTS[id].file))));
const text = (over: Partial<Stroke> = {}): Stroke => ({ id: "txt0001", t: 5, color: "auto", width: 1, pen: false, kind: "text", text: "hello world", font: "kalam", size: 32, pts: [10, 50, 0], ...over });

describe("stroke kinds", () => {
  it("accepts highlighter and shape strokes and keeps their kind", () => {
    expect(validateStroke({ id: "hl0001", t: 1, color: "#facc15", width: 12, pen: false, kind: "hl", pts: [0, 0, 0.5, 9, 9, 0.5] }).kind).toBe("hl");
    expect(validateStroke({ id: "sh0001", t: 1, color: "auto", width: 2, pen: false, kind: "shape", pts: [0, 0, 0.5, 9, 9, 0.5] }).kind).toBe("shape");
  });
  it("rejects unknown kinds", () => {
    expect(() => validateStroke({ id: "x00001", t: 1, color: "auto", width: 2, pen: false, kind: "script", pts: [0, 0, 0.5] })).toThrow(ValidationError);
  });
  it("cleans text: control and bidi-override characters dropped, line breaks kept, bad font falls back, size bounded", () => {
    const s = validateStroke(text({ text: "a\u0000b\r\nc\u202e\u2066d", font: "comic-sans" as never }));
    expect(s.text).toBe("ab\ncd");
    expect(s.font).toBe("kalam");
    expect(() => validateStroke(text({ size: 10_000 }))).toThrow(ValidationError);
    expect(() => validateStroke(text({ text: "   " }))).toThrow(ValidationError);
    expect(() => validateStroke(text({ pts: [0, 0, 0, 5, 5, 0] }))).toThrow(ValidationError);
  });
  it("caps text length and line count", () => {
    const s = validateStroke(text({ text: "x\n".repeat(100) + "y".repeat(5000) }));
    expect(s.text!.split("\n").length).toBeLessThanOrEqual(40);
    expect(s.text!.length).toBeLessThanOrEqual(2000);
  });
  it("old drawings (no kind) still validate unchanged", () => {
    const s = validateStroke({ id: "old001", t: 1, color: "auto", width: 2, pen: true, pts: [0, 0, 0.5] });
    expect("kind" in s).toBe(false);
  });
});

describe("text layout", () => {
  const font = fonts.get("kalam")!;
  it("is deterministic per stroke id and humanised per glyph", () => {
    const a = layoutText(text({ text: "aaaa" }), font);
    const b = layoutText(text({ text: "aaaa" }), font);
    expect(a.d).toBe(b.d);
    const other = layoutText(text({ id: "txt0002", text: "aaaa" }), font);
    expect(other.d).not.toBe(a.d); // another item gets its own variation
    const plain = layoutText(text({ text: "aaaa" }), font, false);
    expect(plain.d).not.toBe(a.d); // variation is really applied
  });
  it("measures width and stacks lines", () => {
    const one = layoutText(text({ text: "hello" }), font);
    const two = layoutText(text({ text: "hello\nworld" }), font);
    expect(one.w).toBeGreaterThan(32 * 1.5);
    expect(two.h).toBeGreaterThan(one.h + 32);
  });
  it("loads all four bundled fonts", () => {
    for (const id of Object.keys(FONTS) as (keyof typeof FONTS)[]) expect(fonts.get(id), id).not.toBeNull();
  });
});

describe("SVG output", () => {
  const doc = emptyDrawing("ink_feature01", 1000, 700, "blank", false);
  doc.strokes = [
    { id: "hl0001", t: 1, color: "#facc15", width: 12, pen: false, kind: "hl", pts: [0, 0, 0.5, 100, 0, 0.5] },
    { id: "sh0001", t: 2, color: "auto", width: 2, pen: false, kind: "shape", pts: [0, 40, 0.5, 100, 40, 0.5, 100, 90, 0.5] },
    text({ t: 3 }),
  ];
  it("draws highlighter translucent, shapes as outlines and text as glyph outlines", () => {
    const svg = renderSvg(doc, { exportWidth: 680, text: fonts.renderer });
    expect(svg).toMatch(/fill="#facc15" fill-opacity="0.35"/);
    expect(svg).toMatch(/<path class="s" fill="none" stroke-width="3" stroke-linecap="round"/);
    expect(svg).not.toContain("<text");
    expect(svg.match(/<path/g)!.length).toBe(3);
    expect(svg).toContain(".s{stroke:#e6e6e6}"); // auto ink also follows the theme for outlines
  });
  it("falls back to escaped <text> when no font renderer is available", () => {
    const d2 = { ...doc, strokes: [text({ text: "<script>alert(1)</script> & \"x\"" })] };
    const svg = renderSvg(d2, { exportWidth: 680 });
    expect(svg).toContain("<text");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&#60;script&#62;");
  });
  it("includes text in the drawing bounds", () => {
    const b = strokesBounds([text({ pts: [500, 300, 0] })], fonts.renderer)!;
    expect(b.x).toBeCloseTo(500, 0);
    expect(b.w).toBeGreaterThan(100);
    expect(b.y).toBeLessThan(300);
  });
});

describe("sticky notes", () => {
  it("keeps note: true on text, drops any other value", () => {
    expect(validateStroke(text({ note: true })).note).toBe(true);
    expect("note" in validateStroke(text({ note: "yes" as never }))).toBe(false);
    expect("note" in validateStroke(text())).toBe(false);
  });
  it("draws the note card behind the text and counts it in the bounds", () => {
    const d = { ...emptyDrawing("ink_feature02", 1000, 700, "blank", false), strokes: [text({ note: true })] };
    const svg = renderSvg(d, { exportWidth: 680, text: fonts.renderer });
    expect(svg).toMatch(/<rect [^>]*fill="#fff1a8"/);
    expect(svg.indexOf("<rect")).toBeLessThan(svg.indexOf('<path'));
    const plain = strokesBounds([text()], fonts.renderer)!;
    const card = strokesBounds([text({ note: true })], fonts.renderer)!;
    expect(card.w).toBeGreaterThan(plain.w);
    expect(card.x).toBeLessThan(plain.x);
  });
});

describe("moving and resizing (select tool)", () => {
  const ink: Stroke = { id: "ink0001", t: 1, color: "auto", width: 2, pen: true, pts: [10, 10, 0.5, 30, 20, 0.7] };
  it("moves points and keeps ids, pressure and the original untouched", () => {
    const [m] = transformStrokes([ink], 0, 0, 1, 5, -5);
    expect(m.pts).toEqual([15, 5, 0.5, 35, 15, 0.7]);
    expect(m.id).toBe(ink.id);
    expect(ink.pts[0]).toBe(10);
  });
  it("scales about the anchor; ink width and text size scale too, within limits", () => {
    const [m] = transformStrokes([ink], 10, 10, 2, 0, 0);
    expect(m.pts).toEqual([10, 10, 0.5, 50, 30, 0.7]);
    expect(m.width).toBe(4);
    const [t] = transformStrokes([text()], 10, 50, 3, 0, 0);
    expect(t.size).toBe(96);
    expect(transformStrokes([text()], 0, 0, 1000, 0, 0)[0].size).toBe(LIMITS.maxFontSize);
    expect(transformStrokes([ink], 0, 0, 0.001, 0, 0)[0].width).toBe(LIMITS.minWidth);
    expect(Math.abs(transformStrokes([ink], 0, 0, 1, 1e9, 0)[0].pts[0])).toBeLessThanOrEqual(LIMITS.maxCoord);
  });
});

describe("RECOGNIZE message", () => {
  const msg = (strokes: unknown, requestId: unknown = 1) => JSON.stringify({ v: V, type: "RECOGNIZE", requestId, strokes });
  it("parses valid strokes", () => {
    const m = parseClientMessage(msg([[0, 0, 10.123, 10], [5, 5]]));
    expect(m).toEqual({ v: V, type: "RECOGNIZE", requestId: 1, strokes: [[0, 0, 10.12, 10], [5, 5]] });
  });
  it("rejects malformed or oversized input", () => {
    expect(() => parseClientMessage(msg([]))).toThrow();
    expect(() => parseClientMessage(msg([[0, 0, 1]]))).toThrow(); // odd length
    expect(() => parseClientMessage(msg([[0, "1"]]))).toThrow();
    expect(() => parseClientMessage(msg([[0, null]]))).toThrow();
    expect(() => parseClientMessage(msg([[0, 1e9]]))).toThrow();
    expect(() => parseClientMessage(msg([[0, 0]], -1))).toThrow();
    const big = Array.from({ length: 13 }, () => Array.from({ length: 10_000 }, (_, i) => i % 100));
    expect(RECOGNIZE_LIMITS.maxTotalPoints).toBeLessThan(13 * 5_000);
    expect(() => parseClientMessage(msg(big))).toThrow();
  });
});

describe("DRAWING_REQUEST message", () => {
  it("parses with no fields", () => {
    expect(parseClientMessage(JSON.stringify({ v: V, type: "DRAWING_REQUEST" }))).toEqual({ v: V, type: "DRAWING_REQUEST" });
  });
});

describe("recognition over the WebSocket", () => {
  const stacks: Stack[] = [];
  const clients: TestClient[] = [];
  afterEach(async () => {
    for (const c of clients.splice(0)) c.close();
    for (const s of stacks.splice(0)) await s.close();
  });
  async function setup(recognizer: Recognizer | null) {
    const s = await startStack({ recognizer });
    stacks.push(s);
    const c = await TestClient.authed(s.port, await pairDevice(s));
    clients.push(c);
    return c;
  }

  it("answers with the recognizer's lines", async () => {
    const seen: number[][][] = [];
    const c = await setup({ recognize: async (st) => (seen.push(st), [{ words: [["hello", "hallo"], ["world"]] }]), dispose: () => undefined });
    c.send({ type: "RECOGNIZE", requestId: 7, strokes: [[1, 2, 3, 4]] });
    const r = await c.next("RECOGNIZED");
    expect(r).toMatchObject({ requestId: 7, ok: true, lines: [{ words: [["hello", "hallo"], ["world"]] }] });
    expect(seen).toEqual([[[1, 2, 3, 4]]]);
  });

  it("says unavailable without a recognizer (e.g. macOS)", async () => {
    const c = await setup(null);
    c.send({ type: "RECOGNIZE", requestId: 1, strokes: [[1, 2]] });
    expect(await c.next("RECOGNIZED")).toMatchObject({ ok: false, reason: "unavailable" });
  });

  it("allows one request at a time per device and reports failures without crashing", async () => {
    let release!: () => void;
    let calls = 0;
    const c = await setup({
      recognize: () => {
        calls++;
        if (calls === 1) return new Promise((res) => (release = () => res([{ words: [["ok"]] }])));
        return Promise.reject(new Error("boom"));
      },
      dispose: () => undefined,
    });
    c.send({ type: "RECOGNIZE", requestId: 1, strokes: [[1, 2]] });
    await new Promise((r) => setTimeout(r, 50));
    c.send({ type: "RECOGNIZE", requestId: 2, strokes: [[1, 2]] });
    expect(await c.next("RECOGNIZED")).toMatchObject({ requestId: 2, ok: false, reason: "busy" });
    release();
    expect(await c.next("RECOGNIZED")).toMatchObject({ requestId: 1, ok: true });
    c.send({ type: "RECOGNIZE", requestId: 3, strokes: [[1, 2]] });
    expect(await c.next("RECOGNIZED")).toMatchObject({ requestId: 3, ok: false, reason: "failed" });
  });

  it("refuses RECOGNIZE before authentication", async () => {
    const s = await startStack({ recognizer: { recognize: async () => [], dispose: () => undefined } });
    stacks.push(s);
    const c = await TestClient.connect(s.port);
    clients.push(c);
    c.send({ type: "RECOGNIZE", requestId: 1, strokes: [[1, 2]] });
    await c.waitClosed();
    expect(c.inbox.some((m) => m.type === "RECOGNIZED")).toBe(false);
  });
});
