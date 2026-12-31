// The bundled handwriting fonts (assets/fonts) and a cache of parsed fonts.
import { parse, type Font } from "opentype.js";
import { FONT_IDS, type FontId, type Stroke } from "./drawing";
import type { TextRenderer } from "./render";
import { layoutText, type TextLayout } from "./text";

export const FONTS: Record<FontId, { label: string; file: string }> = {
  kalam: { label: "Kalam", file: "kalam.ttf" },
  caveat: { label: "Caveat", file: "caveat.ttf" },
  "patrick-hand": { label: "Patrick Hand", file: "patrick-hand.ttf" },
  "indie-flower": { label: "Indie Flower", file: "indie-flower.ttf" },
};

/** URL path the plugin serves each font at (the iPad loads them from there). */
export const fontUrl = (id: FontId) => `/fonts/${FONTS[id].file}`;

export class FontBook {
  private fonts = new Map<FontId, Font | null>();

  /** `source` returns the font file's bytes, or null when it is not available (yet). */
  constructor(private readonly source: (id: FontId) => ArrayBuffer | null) {}

  get(id: FontId | undefined): Font | null {
    const key = id && (FONT_IDS as readonly string[]).includes(id) ? id : "kalam";
    if (!this.fonts.has(key)) {
      const bytes = this.source(key);
      if (!bytes) return null; // not cached: may become available later
      let font: Font | null = null;
      try {
        font = parse(bytes);
      } catch {
        font = null;
      }
      this.fonts.set(key, font);
    }
    return this.fonts.get(key) ?? null;
  }

  layout(s: Stroke): TextLayout | null {
    const f = this.get(s.font);
    return f ? layoutText(s, f) : null;
  }

  get renderer(): TextRenderer {
    return (s) => this.layout(s);
  }
}

/** The exact bytes of a Node Buffer as an ArrayBuffer (Buffers may share a larger pool). */
export function toArrayBuffer(b: Uint8Array): ArrayBuffer {
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
}
