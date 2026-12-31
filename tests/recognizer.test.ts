// Real Windows handwriting recognizer (offline, built into Windows). Skipped on other systems.
import { afterAll, describe, expect, it } from "vitest";
import { WindowsInkRecognizer, groupLines } from "../src/recognition/windows-ink";

/** Synthetic handwriting for "hi" at (ox, oy): h = stem + arch, i = stem + dot. */
export function handwrittenHi(ox = 0, oy = 0): number[][] {
  const h1: number[] = [], h2: number[] = [], i1: number[] = [];
  for (let y = 0; y <= 100; y += 5) h1.push(ox + 10, oy + y);
  for (let a = 0; a <= 180; a += 10) {
    const r = (Math.PI * a) / 180;
    h2.push(ox + 30 - 20 * Math.cos(r), oy + 70 - 25 * Math.sin(r));
  }
  for (let y = 70; y <= 100; y += 5) h2.push(ox + 50, oy + y);
  for (let y = 50; y <= 100; y += 5) i1.push(ox + 70, oy + y);
  return [h1, h2, i1, [ox + 70, oy + 32, ox + 71, oy + 33]];
}

describe("line grouping", () => {
  it("orders words left to right within lines, lines top to bottom", () => {
    const w = (c: string, x: number, y: number) => ({ c: [c], x, y, w: 40, h: 30 });
    const lines = groupLines([w("world", 100, 2), w("second", 0, 80), w("hello", 0, 0), w("line", 90, 84)]);
    expect(lines.map((l) => l.words.map((c) => c[0]).join(" "))).toEqual(["hello world", "second line"]);
  });
});

describe.skipIf(!WindowsInkRecognizer.supported())("Windows ink recognizer", () => {
  const rec = new WindowsInkRecognizer();
  afterAll(() => rec.dispose());

  it("recognises synthetic handwriting offline", { timeout: 30_000 }, async () => {
    const lines = await rec.recognize(handwrittenHi());
    expect(lines).toHaveLength(1);
    expect(lines[0].words[0].map((c) => c.toLowerCase())).toContain("hi");
  });

  it("returns two lines for two rows of writing, and stays up for later requests", { timeout: 30_000 }, async () => {
    const lines = await rec.recognize([...handwrittenHi(0, 0), ...handwrittenHi(0, 200)]);
    expect(lines).toHaveLength(2);
    const again = await rec.recognize(handwrittenHi(500, 500));
    expect(again[0].words[0].map((c) => c.toLowerCase())).toContain("hi");
  });
});
