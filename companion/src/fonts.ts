// Handwriting fonts on the iPad: fetched from the plugin once, cached in local storage so
// text keeps rendering offline, parsed with the same code the plugin uses for the SVG.
import { FONT_IDS, type FontId } from "../../shared/drawing";
import { FontBook, fontUrl } from "../../shared/fonts";
import { http } from "./connection/http";
import { store } from "./connection/store";

const buffers = new Map<FontId, ArrayBuffer>();
const loading = new Map<FontId, Promise<boolean>>();

export const fontBook = new FontBook((id) => buffers.get(id) ?? null);

function fromB64(b64: string): ArrayBuffer {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
function toB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Make a font available. Resolves true once it can be used. */
export function ensureFont(id: FontId): Promise<boolean> {
  if (buffers.has(id)) return Promise.resolve(true);
  const cached = store.font(id);
  if (cached) {
    try {
      buffers.set(id, fromB64(cached));
      return Promise.resolve(true);
    } catch {
      /* fetch again */
    }
  }
  let p = loading.get(id);
  if (!p) {
    p = http(fontUrl(id))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        buffers.set(id, buf);
        store.setFont(id, toB64(buf)); // best effort; storage may be full
        return true;
      })
      .catch(() => false)
      .finally(() => loading.delete(id));
    loading.set(id, p);
  }
  return p;
}

/** Fetch every font in the background (after connecting), so all of them work offline later. */
export function preloadFonts(): void {
  for (const id of FONT_IDS) void ensureFont(id);
}
