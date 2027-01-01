// Turns handwritten strokes into the picture the formula model reads.
//
// The model (pix2text-mfr, a TrOCR-style encoder-decoder) was trained on formula crops stretched to a
// 384 x 384 RGB square, normalised to -1..1 (mean 0.5, std 0.5). We do the same: crop to the ink, pad,
// draw dark ink on white at the formula's own proportions, then scale it into the square. Drawing is done
// by distance-to-segment in the formula's own units, so the stretch never thins one direction of a line.
// Pure arithmetic, no canvas: it runs the same in a Web Worker, in Obsidian and in tests.

export const MODEL_SIZE = 384;

export interface RasterOptions {
  /** Output side in pixels (the model wants 384). */
  size?: number;
  /** Ink width as a fraction of the writing's line height. */
  weight?: number;
  /** Blank margin around the ink, as a fraction of the larger side. */
  margin?: number;
  /**
   * How far the formula may be stretched out of its own proportions to fill the square: 1 keeps the
   * proportions exactly (letterbox), Infinity always fills it. Letterboxing measured best on synthetic
   * handwriting (stretching makes a lowercase x read as X), so it is the default.
   */
  maxStretch?: number;
}

/** Ink bounding box of flat [x, y, x, y, ...] strokes, or null when there are no points. */
export function inkBounds(strokes: number[][]): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) {
    for (let i = 0; i + 1 < s.length; i += 2) {
      const x = s[i], y = s[i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x0 === Infinity ? null : { x0, y0, x1, y1 };
}

/**
 * A rough height of one written character: the median height of the strokes, which is stable
 * against a long fraction bar or a tall integral sign.
 */
export function letterHeight(strokes: number[][]): number {
  const hs: number[] = [];
  for (const s of strokes) {
    const b = inkBounds([s]);
    if (b) hs.push(Math.max(b.y1 - b.y0, (b.x1 - b.x0) * 0.6));
  }
  if (!hs.length) return 1;
  hs.sort((a, b) => a - b);
  return Math.max(hs[Math.floor(hs.length / 2)], 1e-6);
}

/** Grey levels 0 (ink) .. 1 (paper), row-major, size x size. */
export function rasterize(strokes: number[][], opts: RasterOptions = {}): Float32Array {
  const size = opts.size ?? MODEL_SIZE;
  const out = new Float32Array(size * size).fill(1);
  const b = inkBounds(strokes);
  if (!b) return out;
  const lh = letterHeight(strokes);
  const half = Math.max(lh * (opts.weight ?? 0.08), 1e-6) / 2;
  const w = b.x1 - b.x0, h = b.y1 - b.y0;
  const pad = Math.max(w, h, lh) * (opts.margin ?? 0.06) + half;
  // The page the ink sits on, in world units, before stretching to the square.
  let pw = w + 2 * pad, ph = h + 2 * pad;
  // Limit the distortion: widen the page (tall ink) or heighten it (wide ink) until its aspect is
  // within maxStretch of square, keeping the ink centred.
  const k = opts.maxStretch ?? 1;
  if (pw / ph > k) ph = pw / k;
  else if (ph / pw > k) pw = ph / k;
  const px0 = (b.x0 + b.x1) / 2 - pw / 2, py0 = (b.y0 + b.y1) / 2 - ph / 2;
  const sx = size / pw, sy = size / ph;
  // Coverage via 2 x 2 supersampling; soft edge over a quarter pixel keeps lines smooth.
  const sub = [0.25, 0.75];
  const edge = Math.min(1 / sx, 1 / sy) * 0.5;
  for (const s of strokes) {
    const n = s.length >> 1;
    for (let i = 0; i < n; i++) {
      const ax = s[2 * i], ay = s[2 * i + 1];
      const bx = i + 1 < n ? s[2 * i + 2] : ax, by = i + 1 < n ? s[2 * i + 3] : ay;
      if (i + 1 >= n && n > 1) break;
      const r = half + edge;
      const cx0 = Math.max(0, Math.floor((Math.min(ax, bx) - r - px0) * sx));
      const cx1 = Math.min(size - 1, Math.ceil((Math.max(ax, bx) + r - px0) * sx));
      const cy0 = Math.max(0, Math.floor((Math.min(ay, by) - r - py0) * sy));
      const cy1 = Math.min(size - 1, Math.ceil((Math.max(ay, by) + r - py0) * sy));
      const dx = bx - ax, dy = by - ay;
      const len2 = dx * dx + dy * dy;
      for (let y = cy0; y <= cy1; y++) {
        for (let x = cx0; x <= cx1; x++) {
          let cover = 0;
          for (const oy of sub) {
            for (const ox of sub) {
              const wx = px0 + (x + ox) / sx, wy = py0 + (y + oy) / sy;
              let t = len2 > 0 ? ((wx - ax) * dx + (wy - ay) * dy) / len2 : 0;
              t = t < 0 ? 0 : t > 1 ? 1 : t;
              const ex = wx - (ax + t * dx), ey = wy - (ay + t * dy);
              const d = Math.sqrt(ex * ex + ey * ey);
              cover += d <= half ? 1 : d < half + edge ? (half + edge - d) / edge : 0;
            }
          }
          const v = 1 - cover / 4;
          const k = y * size + x;
          if (v < out[k]) out[k] = v;
        }
      }
    }
  }
  return out;
}

/** The model's input tensor data: 3 identical channels, (v - 0.5) / 0.5. */
export function toPixelValues(grey: Float32Array, size = MODEL_SIZE): Float32Array {
  const plane = size * size;
  const px = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const v = grey[i] * 2 - 1;
    px[i] = v;
    px[plane + i] = v;
    px[2 * plane + i] = v;
  }
  return px;
}
