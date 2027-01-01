// Recognised handwriting is redrawn as text in a handwriting font. The text becomes plain
// glyph outlines (an SVG path), so the result looks the same on the iPad canvas, in the
// SVG Obsidian shows, and anywhere else the SVG is opened, with no font needed there.
//
// A font repeats every letter identically, which reads as "typed". Each glyph therefore gets
// a small, seeded variation (size, tilt, baseline, spacing) so the line looks written by hand.
// The seed is the stroke id, so the same text item always renders exactly the same way.
import type { Font, Glyph, PathCommand } from "opentype.js";
import { notePad, type Stroke } from "./drawing";

export const LINE_HEIGHT = 1.3;

export interface TextLayout {
  /** Filled outline of all glyphs, in world units. */
  d: string;
  /** Box around the text, in world units. */
  x: number;
  y: number;
  w: number;
  h: number;
}

const r = (n: number) => Math.round(n * 100) / 100;

/** Small deterministic PRNG (mulberry32) seeded from a string. */
function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pathData(cmds: PathCommand[], T: (x: number, y: number) => [number, number]): string {
  let d = "";
  for (const c of cmds) {
    if (c.type === "Z") {
      d += "Z";
      continue;
    }
    const [x, y] = T(c.x ?? 0, c.y ?? 0);
    if (c.type === "M" || c.type === "L") d += `${c.type}${r(x)},${r(y)}`;
    else if (c.type === "Q") {
      const [x1, y1] = T(c.x1 ?? 0, c.y1 ?? 0);
      d += `Q${r(x1)},${r(y1)} ${r(x)},${r(y)}`;
    } else if (c.type === "C") {
      const [x1, y1] = T(c.x1 ?? 0, c.y1 ?? 0);
      const [x2, y2] = T(c.x2 ?? 0, c.y2 ?? 0);
      d += `C${r(x1)},${r(y1)} ${r(x2)},${r(y2)} ${r(x)},${r(y)}`;
    }
  }
  return d;
}

/**
 * Break text into lines no wider than maxW: at spaces where possible, inside a word only when the
 * word alone is too wide. Existing line breaks are kept.
 */
export function wrapText(text: string, maxW: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  // A word wider than the card on its own: split it by characters, keep the rest as the line.
  const breakLong = (line: string): string => {
    while (measure(line.trimEnd()) > maxW && [...line.trimEnd()].length > 1) {
      const chars = [...line];
      let n = chars.length - 1;
      while (n > 1 && measure(chars.slice(0, n).join("")) > maxW) n--;
      out.push(chars.slice(0, n).join(""));
      line = chars.slice(n).join("");
    }
    return line;
  };
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(?<= )/)) {
      const tryLine = line + word;
      if (!line || measure(tryLine.trimEnd()) <= maxW) {
        line = line ? tryLine : breakLong(tryLine);
        continue;
      }
      out.push(line.trimEnd());
      line = breakLong(word);
    }
    out.push(line.trimEnd());
  }
  return out;
}

/** The lines a text stroke shows: wrapped to the card for a sized sticky note, else as written. */
export function textLines(s: Stroke, measure: (t: string) => number): string[] {
  const text = s.text ?? "";
  if (!s.note || s.nw === undefined) return text.split("\n");
  return wrapText(text, Math.max(1, s.nw - 2 * notePad(s.size ?? 24)), measure);
}

/** Lay out a "text" stroke: pts[0..1] is the left end of the first line's baseline. */
export function layoutText(s: Stroke, font: Font, humanize = true): TextLayout {
  const size = s.size ?? 24;
  const x0 = s.pts[0], y0 = s.pts[1];
  const scale = size / font.unitsPerEm;
  const rand = seeded(s.id);
  const jitter = (amount: number) => (humanize ? (rand() - 0.5) * amount : 0);
  const phase = rand() * Math.PI * 2;
  const measure = (t: string) => {
    let w = 0;
    let prev: Glyph | null = null;
    for (const ch of t) {
      const g = font.charToGlyph(ch);
      if (prev) w += font.getKerningValue(prev, g) * scale;
      w += (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
      prev = g;
    }
    return w;
  };
  const lines = textLines(s, measure);
  let d = "";
  let maxW = 0;
  lines.forEach((line, li) => {
    const base = y0 + li * size * LINE_HEIGHT;
    let x = x0;
    let prev: Glyph | null = null;
    let i = 0;
    for (const ch of line) {
      const g = font.charToGlyph(ch);
      if (prev) x += font.getKerningValue(prev, g) * scale;
      const advance = (g.advanceWidth ?? font.unitsPerEm * 0.5) * scale;
      if (ch.trim()) {
        const k = 1 + jitter(0.08); // size wobble, +-4%
        const rot = jitter(0.07); // tilt, about +-2 degrees
        const dy = jitter(0.05 * size) + (humanize ? Math.sin(phase + i * 0.55) * 0.018 * size : 0); // baseline drift
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const ox = x, oy = base + dy;
        d += pathData(g.getPath(0, 0, size * k).commands, (px, py) => [ox + px * cos - py * sin, oy + px * sin + py * cos]);
      }
      x += advance + jitter(0.03 * size);
      prev = g;
      i++;
    }
    maxW = Math.max(maxW, x - x0);
  });
  const asc = (font.ascender / font.unitsPerEm) * size;
  const desc = (-font.descender / font.unitsPerEm) * size;
  return { d, x: x0, y: y0 - asc, w: Math.max(maxW, size * 0.3), h: asc + desc + (lines.length - 1) * size * LINE_HEIGHT };
}

/** Box of a text stroke when its font is not available (rough, used only for layout bounds). */
export function estimateTextBox(s: Stroke): { x: number; y: number; w: number; h: number } {
  const size = s.size ?? 24;
  const lines = textLines(s, (t) => [...t].length * size * 0.5);
  const longest = Math.max(1, ...lines.map((l) => [...l].length));
  return { x: s.pts[0], y: s.pts[1] - size * 0.95, w: longest * size * 0.5, h: size * 1.25 + (lines.length - 1) * size * LINE_HEIGHT };
}
