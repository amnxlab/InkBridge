import type { Background, InkColor } from "../../shared/drawing";

export interface UnplacedDrawing { id: string; reason: string; at: number }

export interface InkBridgeSettings {
  /** Master switch. Off = the server never runs. */
  serverEnabled: boolean;
  /** Start with Obsidian; otherwise the server starts on first use (Start writing / Pair). */
  autoStart: boolean;
  port: number;
  /** Optional TLS: absolute paths to a PEM certificate (+chain) and key, and the name it is issued for. */
  tlsCert: string;
  tlsKey: string;
  tlsHostname: string;

  penWidth: number;
  penColor: InkColor;
  background: Background;
  exportGrid: boolean;
  /** The full iPad canvas width maps to this many CSS px in the note. */
  exportWidth: number;
  autosaveSeconds: number;

  /** Vault folder for ink_<id>.json + ink_<id>.svg. */
  folder: string;
  /** On startup, resume an unfinished drawing; when off it is saved as an unplaced drawing instead. */
  restoreDrafts: boolean;
  /** Offer "write → text" on the iPad (Windows' built-in handwriting recognizer, offline). */
  recognition: boolean;
  /** Read handwritten maths on the iPad (∑). The model downloads by itself while this is on. */
  mathRecognition: boolean;
  /** Show "Edit on iPad" when hovering an InkBridge picture in a note. */
  editButton: boolean;

  unplaced: UnplacedDrawing[];
}

export const DEFAULT_SETTINGS: InkBridgeSettings = {
  serverEnabled: true,
  autoStart: true,
  port: 8765,
  tlsCert: "",
  tlsKey: "",
  tlsHostname: "",
  penWidth: 2.5,
  penColor: "auto",
  recognition: true,
  mathRecognition: true,
  editButton: true,
  background: "grid",
  exportGrid: false,
  exportWidth: 680,
  autosaveSeconds: 5,
  folder: "InkBridge",
  restoreDrafts: true,
  unplaced: [],
};

/**
 * A vault-relative folder that cannot escape the vault or touch the config folder.
 * Returns null when the input is unsafe.
 */
export function safeFolder(input: string, configDir: string): string | null {
  const p = input.replace(/\\/g, "/").replace(/\/+/g, "/").replace(/^\.\//, "").replace(/\/$/, "").trim();
  if (p === "" || p.startsWith("/") || /^[a-zA-Z]:/.test(p)) return null;
  const parts = p.split("/");
  if (parts.some((s) => s === "" || s === "." || s === ".." || Array.from(s).some((ch) => '<>:"|?*'.includes(ch) || (ch.codePointAt(0) ?? 0) <= 0x1f))) return null;
  if (parts[0] === configDir || parts[0] === ".trash") return null;
  return parts.join("/");
}
