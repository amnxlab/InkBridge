// Synthetic handwriting for tests: a tiny stroke "font" plus a formula layout (superscripts,
// subscripts, fractions, roots, integrals), with seeded wobble, slant and size jitter so no two
// renderings are identical. Coordinates are world units; one letter is ~LETTER units tall.
// Test-only: none of this ships.

export const LETTER = 40;

type Pt = [number, number];
type Glyph = { w: number; s: Pt[][] };

// Glyph space: x 0..w, y 0 (ascender) .. 1 (baseline); x-height at 0.45; descenders to 1.35.
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 14): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    p.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return p;
}
const bowl = (cx: number) => arc(cx, 0.725, 0.21, 0.27, -20, 345, 18);

const G: Record<string, Glyph> = {
  a: { w: 0.5, s: [bowl(0.22), [[0.44, 0.47], [0.45, 1.0]]] },
  b: { w: 0.5, s: [[[0.02, 0.0], [0.02, 1.0]], arc(0.23, 0.73, 0.21, 0.26, 180, 540, 18)] },
  c: { w: 0.4, s: [arc(0.22, 0.75, 0.19, 0.24, -40, -310, 16)] },
  d: { w: 0.5, s: [bowl(0.22), [[0.44, 0.0], [0.45, 1.0]]] },
  e: { w: 0.45, s: [[[0.03, 0.72], [0.43, 0.72], ...arc(0.23, 0.73, 0.21, 0.27, 0, -300, 16)]] },
  f: { w: 0.4, s: [[...arc(0.3, 0.15, 0.13, 0.13, -10, -180, 8), [0.17, 1.3]], [[0.02, 0.48], [0.36, 0.48]]] },
  i: { w: 0.2, s: [[[0.1, 0.47], [0.1, 1.0]], [[0.1, 0.25], [0.11, 0.27]]] },
  k: { w: 0.45, s: [[[0.03, 0.0], [0.03, 1.0]], [[0.4, 0.45], [0.05, 0.75], [0.42, 1.0]]] },
  m: { w: 0.75, s: [[[0.02, 0.47], [0.02, 1.0]], [[0.02, 0.62], ...arc(0.2, 0.66, 0.18, 0.18, 180, 360, 8), [0.38, 1.0]], [[0.38, 0.66], ...arc(0.56, 0.66, 0.18, 0.18, 180, 360, 8), [0.74, 1.0]]] },
  n: { w: 0.5, s: [[[0.02, 0.47], [0.02, 1.0]], [[0.02, 0.62], ...arc(0.22, 0.66, 0.2, 0.19, 180, 360, 8), [0.42, 1.0]]] },
  r: { w: 0.38, s: [[[0.03, 0.47], [0.03, 1.0]], [[0.03, 0.66], ...arc(0.22, 0.65, 0.19, 0.17, 180, 300, 6)]] },
  s: { w: 0.42, s: [[...arc(0.21, 0.6, 0.18, 0.13, -30, -270, 9), ...arc(0.21, 0.86, 0.18, 0.14, -90, 150, 9)]] },
  t: { w: 0.36, s: [[[0.15, 0.15], [0.15, 0.9], ...arc(0.27, 0.9, 0.12, 0.1, 180, 90, 4)], [[0.0, 0.47], [0.34, 0.47]]] },
  // Written as two back-to-back arcs, as maths handwriting does to tell x from the times sign.
  x: { w: 0.5, s: [arc(0.02, 0.735, 0.24, 0.27, -80, 80, 8), arc(0.48, 0.735, 0.24, 0.27, 260, 100, 8)] },
  y: { w: 0.5, s: [[[0.02, 0.47], [0.25, 0.92]], [[0.48, 0.47], [0.14, 1.35]]] },
  z: { w: 0.45, s: [[[0.03, 0.48], [0.42, 0.48], [0.03, 1.0], [0.43, 1.0]]] },
  E: { w: 0.5, s: [[[0.45, 0.02], [0.04, 0.02], [0.04, 1.0], [0.46, 1.0]], [[0.04, 0.5], [0.38, 0.5]]] },
  F: { w: 0.45, s: [[[0.44, 0.02], [0.04, 0.02], [0.04, 1.0]], [[0.04, 0.5], [0.36, 0.5]]] },
  V: { w: 0.6, s: [[[0.02, 0.02], [0.3, 1.0], [0.58, 0.02]]] },
  R: { w: 0.55, s: [[[0.04, 1.0], [0.04, 0.02], ...arc(0.24, 0.27, 0.22, 0.25, -90, 90, 8), [0.04, 0.52], [0.5, 1.0]]] },
  "0": { w: 0.5, s: [arc(0.25, 0.5, 0.22, 0.48, -90, 275, 20)] },
  "1": { w: 0.25, s: [[[0.04, 0.16], [0.16, 0.02], [0.15, 1.0]]] },
  "2": { w: 0.5, s: [[...arc(0.24, 0.27, 0.21, 0.23, 200, 400, 10), [0.03, 1.0], [0.47, 1.0]]] },
  "3": { w: 0.48, s: [[...arc(0.22, 0.26, 0.2, 0.22, 210, 450, 10), ...arc(0.22, 0.74, 0.23, 0.26, -90, 150, 10)]] },
  "4": { w: 0.5, s: [[[0.36, 1.0], [0.36, 0.02], [0.02, 0.68], [0.48, 0.68]]] },
  "+": { w: 0.5, s: [[[0.25, 0.42], [0.25, 0.95]], [[0.0, 0.68], [0.5, 0.68]]] },
  "-": { w: 0.45, s: [[[0.02, 0.68], [0.43, 0.68]]] },
  "=": { w: 0.5, s: [[[0.02, 0.58], [0.48, 0.58]], [[0.02, 0.8], [0.48, 0.8]]] },
  "(": { w: 0.25, s: [arc(0.35, 0.55, 0.3, 0.6, 235, 125, 12)] },
  ")": { w: 0.25, s: [arc(-0.1, 0.55, 0.3, 0.6, -55, 55, 12)] },
  alpha: { w: 0.6, s: [[[0.58, 0.47], ...arc(0.26, 0.74, 0.24, 0.26, -30, -330, 16), [0.6, 1.02]]] },
  beta: { w: 0.5, s: [[[0.05, 1.35], [0.05, 0.25], ...arc(0.22, 0.24, 0.17, 0.22, 180, 450, 10), ...arc(0.22, 0.73, 0.22, 0.27, -90, 180, 10)]] },
  pi: { w: 0.6, s: [[[0.0, 0.52], [0.6, 0.47]], [[0.16, 0.5], [0.13, 1.0]], [[0.45, 0.48], [0.5, 1.0]]] },
  theta: { w: 0.5, s: [arc(0.25, 0.5, 0.22, 0.48, -90, 275, 18), [[0.04, 0.5], [0.46, 0.5]]] },
  omega: { w: 0.7, s: [[...arc(0.18, 0.72, 0.17, 0.28, -120, -270, 8), ...arc(0.18, 0.72, 0.17, 0.28, 90, 0, 4), ...arc(0.52, 0.72, 0.17, 0.28, 180, 90, 4), ...arc(0.52, 0.72, 0.17, 0.28, 90, -60, 8)]] },
  int: { w: 0.45, s: [[...arc(0.38, -0.18, 0.08, 0.1, 0, -180, 6), [0.25, 0.4], [0.2, 1.1], ...arc(0.12, 1.2, 0.08, 0.1, 0, 180, 6)]] },
  dot: { w: 0.2, s: [[[0.1, 0.95], [0.11, 0.97]]] },
};

// --- formula layout ------------------------------------------------------------------------------

export type Node = string | Node[] | { sup: Node; base: Node } | { sub: Node; base: Node } | { num: Node; den: Node } | { sqrt: Node } | { int: Node; lo?: Node; hi?: Node } | { matrix: Node[][] };

interface Box { s: Pt[][]; w: number; top: number; bot: number }

function glyphBox(name: string, scale: number, rnd: () => number, slant: number): Box {
  const g = G[name];
  if (!g) throw new Error(`no glyph ${name}`);
  const j = 1 + (rnd() - 0.5) * 0.12;
  const k = scale * j;
  const s = g.s.map((st) => st.map(([x, y]): Pt => [(x + (1 - y) * slant) * k, (y - 1) * k]));
  let top = 0, bot = 0;
  for (const st of s) for (const p of st) { top = Math.min(top, p[1]); bot = Math.max(bot, p[1]); }
  return { s, w: g.w * k, top, bot };
}

function shift(b: Box, dx: number, dy: number): Box {
  return { s: b.s.map((st) => st.map(([x, y]): Pt => [x + dx, y + dy])), w: b.w, top: b.top + dy, bot: b.bot + dy };
}

function hcat(parts: Box[], gap: number): Box {
  let x = 0;
  const out: Pt[][] = [];
  let top = 0, bot = 0;
  parts.forEach((p, i) => {
    out.push(...shift(p, x, 0).s);
    top = Math.min(top, p.top);
    bot = Math.max(bot, p.bot);
    x += p.w + (i < parts.length - 1 ? gap : 0);
  });
  return { s: out, w: x, top, bot };
}

function tokens(s: string): string[] {
  const out: string[] = [];
  const named = ["alpha", "beta", "pi", "theta", "omega", "int", "dot"];
  for (let i = 0; i < s.length; ) {
    const n = named.find((w) => s.startsWith(w, i) && s[i - 1] === "\\");
    if (s[i] === "\\") { i++; continue; }
    if (n) { out.push(n); i += n.length; continue; }
    if (s[i] !== " ") out.push(s[i]);
    i++;
  }
  return out;
}

function layout(n: Node, scale: number, rnd: () => number, slant: number): Box {
  const gap = scale * 0.14;
  if (typeof n === "string") return hcat(tokens(n).map((t) => glyphBox(t, scale, rnd, slant)), gap * (0.8 + rnd() * 0.5));
  if (Array.isArray(n)) return hcat(n.map((c) => layout(c, scale, rnd, slant)), gap * 1.4);
  if ("sup" in n) {
    const b = layout(n.base, scale, rnd, slant), e = layout(n.sup, scale * 0.6, rnd, slant);
    const r = shift(e, b.w + gap * 0.5, Math.min(b.top, -scale * 0.45) - e.bot + scale * 0.2);
    return { s: [...b.s, ...r.s], w: b.w + gap * 0.5 + e.w, top: Math.min(b.top, r.top), bot: b.bot };
  }
  if ("sub" in n) {
    const b = layout(n.base, scale, rnd, slant), e = layout(n.sub, scale * 0.6, rnd, slant);
    const r = shift(e, b.w + gap * 0.4, scale * 0.3);
    return { s: [...b.s, ...r.s], w: b.w + gap * 0.4 + e.w, top: b.top, bot: Math.max(b.bot, r.bot) };
  }
  if ("num" in n) {
    const a = layout(n.num, scale * 0.9, rnd, slant), d = layout(n.den, scale * 0.9, rnd, slant);
    const w = Math.max(a.w, d.w) + scale * 0.3;
    const bar = -scale * 0.32;
    const na = shift(a, (w - a.w) / 2, bar - scale * 0.14 - a.bot);
    const nd = shift(d, (w - d.w) / 2, bar + scale * 0.16 - d.top);
    const line: Pt[] = [[0, bar + (rnd() - 0.5) * 2], [w, bar + (rnd() - 0.5) * 4]];
    return { s: [...na.s, line, ...nd.s], w, top: na.top, bot: nd.bot };
  }
  if ("sqrt" in n) {
    const b = layout(n.sqrt, scale, rnd, slant);
    const x0 = scale * 0.45, top = b.top - scale * 0.15;
    const sign: Pt[] = [[0, -scale * 0.35], [scale * 0.12, -scale * 0.42], [scale * 0.28, scale * 0.05], [x0, top], [x0 + b.w + scale * 0.15, top]];
    return { s: [sign, ...shift(b, x0 + scale * 0.06, 0).s], w: x0 + b.w + scale * 0.15, top, bot: Math.max(b.bot, scale * 0.05) };
  }
  if ("int" in n) {
    const sign = glyphBox("int", scale * 1.5, rnd, slant);
    const placed = shift(sign, 0, scale * 0.25);
    const parts: Pt[][] = [...placed.s];
    let w = sign.w;
    if (n.hi) { const h = layout(n.hi, scale * 0.55, rnd, slant); parts.push(...shift(h, sign.w * 1.7, placed.top - h.top).s); }
    if (n.lo) { const l = layout(n.lo, scale * 0.55, rnd, slant); parts.push(...shift(l, sign.w * 0.4, placed.bot + scale * 0.05 - l.top).s); }
    w += scale * 0.75;
    const body = shift(layout(n.int, scale, rnd, slant), w, 0);
    return { s: [...parts, ...body.s], w: w + body.w, top: placed.top, bot: Math.max(placed.bot, body.bot) };
  }
  // matrix: rows of cells, with tall brackets
  const rows = n.matrix.map((r) => r.map((c) => layout(c, scale, rnd, slant)));
  const colW = rows[0].map((_, j) => Math.max(...rows.map((r) => r[j].w)));
  const rowH = scale * 1.4;
  const cells: Pt[][] = [];
  let x = scale * 0.5;
  colW.forEach((cw, j) => {
    rows.forEach((r, i) => cells.push(...shift(r[j], x + (cw - r[j].w) / 2, i * rowH).s));
    x += cw + scale * 0.6;
  });
  const top = -scale * 1.1, bot = (rows.length - 1) * rowH + scale * 0.3;
  const right = x - scale * 0.2;
  const lb: Pt[] = [[scale * 0.25, top], [scale * 0.05, top], [scale * 0.05, bot], [scale * 0.25, bot]];
  const rb: Pt[] = [[right - scale * 0.1, top], [right + scale * 0.1, top], [right + scale * 0.1, bot], [right - scale * 0.1, bot]];
  return { s: [lb, ...cells, rb], w: right + scale * 0.15, top, bot };
}

/** Seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Resample a polyline at roughly even spacing, the way a pen digitiser reports points. */
function densify(st: Pt[], step: number): Pt[] {
  const out: Pt[] = [st[0]];
  for (let i = 1; i < st.length; i++) {
    const [ax, ay] = st[i - 1], [bx, by] = st[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/**
 * Handwritten strokes for a formula, as flat [x, y, x, y, ...] lists (the RECOGNIZE format), placed
 * with its top-left near (ox, oy).
 */
export function handwrite(n: Node, opts: { seed?: number; ox?: number; oy?: number; size?: number } = {}): number[][] {
  const rnd = rng(opts.seed ?? 1);
  const slant = 0.08 + rnd() * 0.12;
  const size = opts.size ?? LETTER;
  const box = layout(n, size, rnd, slant);
  const ox = opts.ox ?? 100, oy = (opts.oy ?? 100) - box.top;
  // Low-frequency wobble: each stroke drifts a little, as a hand does.
  return box.s
    .filter((st) => st.length > 0)
    .map((st) => {
      const ph = rnd() * 6.28, amp = size * 0.015;
      const pts = densify(st, size * 0.06);
      const flat: number[] = [];
      pts.forEach(([x, y], i) => {
        flat.push(+(ox + x + Math.sin(ph + i * 0.35) * amp).toFixed(2), +(oy + y + Math.cos(ph + i * 0.29) * amp).toFixed(2));
      });
      return flat;
    });
}
