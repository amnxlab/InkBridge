// MathJax SVG -> one filled outline path, so an equation is drawn like recognised text is: plain
// glyph outlines, the same on the iPad canvas, in the saved SVG and anywhere it is opened, with no
// fonts, no <use> references and no markup from the renderer in the drawing.
//
// Input is MathJax's SVG tree (its lite DOM: kind / attributes / children). Output uses absolute
// M, L, Q, C and Z only, in em units with the origin at the top-left of the equation.

export interface SvgNode {
  kind: string;
  attributes?: Record<string, string | number | undefined>;
  children?: SvgNode[];
}

export interface MathOutline {
  /** Filled outline, em units, origin top-left. */
  d: string;
  /** Width and height in em. */
  w: number;
  h: number;
}

type M = [number, number, number, number, number, number];
const ID: M = [1, 0, 0, 1, 0, 0];

function mul(a: M, b: M): M {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

const nums = (s: string) => (s.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);

/** SVG transform attribute -> matrix (translate, scale, matrix, rotate; what MathJax emits). */
export function parseTransform(t: string | undefined): M {
  let m = ID;
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = nums(args);
    if (fn === "translate") m = mul(m, [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]);
    else if (fn === "scale") m = mul(m, [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]);
    else if (fn === "matrix" && a.length === 6) m = mul(m, a as M);
    else if (fn === "rotate") {
      const r = ((a[0] ?? 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
      const cx = a[1] ?? 0, cy = a[2] ?? 0;
      m = mul(m, [1, 0, 0, 1, cx, cy]);
      m = mul(m, [c, s, -s, c, 0, 0]);
      m = mul(m, [1, 0, 0, 1, -cx, -cy]);
    }
  }
  return m;
}

/**
 * Any SVG path data -> absolute segments with the matrix applied. Arcs (MathJax never emits them)
 * become straight lines to their end point.
 */
export function flattenPath(d: string, m: M, emit: (cmd: string, pts: number[]) => void): void {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0;
  let qx = 0, qy = 0, cx = 0, cy = 0, last = "";
  const T = (px: number, py: number) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]];
  const num = () => Number(tokens[i++]);
  const more = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i]);
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "Z") {
      emit("Z", []);
      x = sx; y = sy; last = "Z";
      continue;
    }
    if (!more()) continue; // a command letter with no numbers after it
    if (C === "M") {
      x = ox + num(); y = oy + num(); sx = x; sy = y;
      emit("M", T(x, y));
      cmd = rel ? "l" : "L"; // further pairs are line-tos
      last = "M";
    } else if (C === "L") {
      x = ox + num(); y = oy + num(); emit("L", T(x, y)); last = "L";
    } else if (C === "H") {
      x = ox + num(); emit("L", T(x, y)); last = "L";
    } else if (C === "V") {
      y = (rel ? y : 0) + num(); emit("L", T(x, y)); last = "L";
    } else if (C === "Q") {
      qx = ox + num(); qy = oy + num(); x = ox + num(); y = oy + num();
      emit("Q", [...T(qx, qy), ...T(x, y)]); last = "Q";
    } else if (C === "T") {
      if (last === "Q") { qx = 2 * x - qx; qy = 2 * y - qy; } else { qx = x; qy = y; }
      x = ox + num(); y = oy + num();
      emit("Q", [...T(qx, qy), ...T(x, y)]); last = "Q";
    } else if (C === "C") {
      const x1 = ox + num(), y1 = oy + num();
      cx = ox + num(); cy = oy + num(); x = ox + num(); y = oy + num();
      emit("C", [...T(x1, y1), ...T(cx, cy), ...T(x, y)]); last = "C";
    } else if (C === "S") {
      const x1 = last === "C" ? 2 * x - cx : x, y1 = last === "C" ? 2 * y - cy : y;
      cx = ox + num(); cy = oy + num(); x = ox + num(); y = oy + num();
      emit("C", [...T(x1, y1), ...T(cx, cy), ...T(x, y)]); last = "C";
    } else if (C === "A") {
      i += 5;
      x = ox + num(); y = oy + num();
      emit("L", T(x, y)); last = "L";
    } else i++;
  }
}

const attr = (n: SvgNode, k: string) => {
  const v = n.attributes?.[k];
  return v === undefined ? undefined : String(v);
};
const len = (v: string | undefined, dflt = 0) => {
  const n = v === undefined ? NaN : parseFloat(v);
  return Number.isFinite(n) ? n : dflt;
};

/**
 * Flatten a MathJax <svg> into one outline. Coordinates come out in em (MathJax works in 1/1000 em),
 * shifted so the viewBox's top-left is the origin.
 */
export function outlineOf(svg: SvgNode, digits = 3): MathOutline {
  const vb = nums(attr(svg, "viewBox") ?? "0 0 0 0");
  const [vx, vy, vw, vh] = [vb[0] ?? 0, vb[1] ?? 0, vb[2] ?? 0, vb[3] ?? 0];
  // viewBox units -> em, origin moved to the top-left.
  const root: M = [1 / 1000, 0, 0, 1 / 1000, -vx / 1000, -vy / 1000];
  const parts: string[] = [];
  const p = 10 ** digits;
  const f = (n: number) => String(Math.round(n * p) / p);
  const emit = (cmd: string, pts: number[]) => parts.push(cmd + pts.map(f).join(" "));
  const walk = (n: SvgNode, m: M) => {
    const kind = n.kind.toLowerCase();
    if (kind === "#text" || kind === "#comment" || kind === "title" || kind === "desc" || kind === "defs" || kind === "style") return;
    if (attr(n, "visibility") === "hidden" || attr(n, "display") === "none") return;
    let mm = mul(m, parseTransform(attr(n, "transform")));
    if (kind === "svg" && n !== svg) {
      // Nested <svg>: x/y offset, plus its own viewBox scaling when it has one and a size.
      mm = mul(mm, [1, 0, 0, 1, len(attr(n, "x")), len(attr(n, "y"))]);
      const nvb = nums(attr(n, "viewBox") ?? "");
      const w = len(attr(n, "width"), NaN), h = len(attr(n, "height"), NaN);
      if (nvb.length === 4 && nvb[2] > 0 && nvb[3] > 0 && Number.isFinite(w) && Number.isFinite(h)) {
        mm = mul(mm, [w / nvb[2], 0, 0, h / nvb[3], -nvb[0] * (w / nvb[2]), -nvb[1] * (h / nvb[3])]);
      }
    }
    if (kind === "path") {
      const d = attr(n, "d");
      if (d) flattenPath(d, mm, emit);
    } else if (kind === "rect") {
      const x = len(attr(n, "x")), y = len(attr(n, "y")), w = len(attr(n, "width")), h = len(attr(n, "height"));
      if (w > 0 && h > 0) flattenPath(`M${x} ${y}H${x + w}V${y + h}H${x}Z`, mm, emit);
    } else if (kind === "line") {
      // Thin lines (array rules): draw as a slim rectangle so the outline stays fill-only.
      const x1 = len(attr(n, "x1")), y1 = len(attr(n, "y1")), x2 = len(attr(n, "x2")), y2 = len(attr(n, "y2"));
      const sw = len(attr(n, "stroke-width"), 40) / 2;
      const dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1;
      const nx = (-dy / l) * sw, ny = (dx / l) * sw;
      flattenPath(`M${x1 + nx} ${y1 + ny}L${x2 + nx} ${y2 + ny}L${x2 - nx} ${y2 - ny}L${x1 - nx} ${y1 - ny}Z`, mm, emit);
    }
    for (const c of n.children ?? []) walk(c, mm);
  };
  walk(svg, root);
  return { d: parts.join(""), w: Math.round((vw / 1000) * p) / p, h: Math.round((vh / 1000) * p) / p };
}
