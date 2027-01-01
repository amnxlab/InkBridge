// Small helpers for handing circled handwriting to a recognizer.
import type { Stroke } from "../../../shared/drawing";

/** Thin points out (recognizers need shape, not every Pencil sample), oldest stroke first. */
export function recognitionStrokes(strokes: Stroke[]): number[][] {
  return [...strokes].sort((a, b) => a.t - b.t).map((s) => {
    const out: number[] = [];
    for (let i = 0; i < s.pts.length; i += 3) {
      const x = Math.round(s.pts[i] * 10) / 10, y = Math.round(s.pts[i + 1] * 10) / 10;
      const n = out.length;
      if (n && (x - out[n - 2]) ** 2 + (y - out[n - 1]) ** 2 < 1.5) continue;
      out.push(x, y);
    }
    return out;
  });
}

/** The colour most of the ink was written in. */
export function mostCommonColor(strokes: Stroke[]): Stroke["color"] {
  const n = new Map<string, number>();
  for (const s of strokes) n.set(s.color, (n.get(s.color) ?? 0) + s.pts.length);
  return ([...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "auto") as Stroke["color"];
}
