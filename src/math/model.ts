// The handwriting-to-LaTeX model: what is downloaded, from where, and how it is checked.
//
// Downloaded once, by itself, right after the plugin is installed (unless the user turns handwriting
// to maths off in Settings). Every file is pinned to an exact version (a Hugging Face
// commit, an npm release) and to its SHA-256 hash; a file whose hash differs is thrown away, never
// used. Files live in the plugin's own folder (<vault>/.obsidian/plugins/inkbridge/math/), are written
// under a temporary name first and renamed only once complete and verified. After that, recognition
// runs offline.

const HF = "https://huggingface.co/breezedeus/pix2text-mfr-1.5/resolve/1cef9f0bdcd6a4c63df7de1311fb0894593340cc";
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist";

export interface ModelFile {
  name: string;
  url: string;
  bytes: number;
  sha256: string;
  /** What the file is (for the docs and messages). */
  what: string;
}

export const MODEL_FILES: readonly ModelFile[] = [
  { name: "encoder_model.onnx", url: `${HF}/encoder_model.onnx`, bytes: 87_510_770, sha256: "080a3f660f08bc9ebcacdd96e34be6b6400f8c7e62d7cd0dd8251badc37f610b", what: "pix2text-mfr 1.5 encoder (MIT)" },
  { name: "decoder_model.onnx", url: `${HF}/decoder_model.onnx`, bytes: 32_026_253, sha256: "917deb98e91a0453c5f234f58a0f32f9fb037de8527c7eb4ed394daf9e692f2a", what: "pix2text-mfr 1.5 decoder (MIT)" },
  { name: "tokenizer.json", url: `${HF}/tokenizer.json`, bytes: 113_168, sha256: "4ffbeb2143e6a38324bb6111b7a8109530d38a076a8439aa5777535f0a32758a", what: "pix2text-mfr 1.5 vocabulary (MIT)" },
  { name: "ort-wasm-simd-threaded.wasm", url: `${ORT}/ort-wasm-simd-threaded.wasm`, bytes: 14_848_852, sha256: "4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d", what: "ONNX Runtime Web 1.31.1 WebAssembly (MIT)" },
];

export const MODEL_BYTES = MODEL_FILES.reduce((n, f) => n + f.bytes, 0);
export const MODEL_HOSTS = ["huggingface.co", "cdn.jsdelivr.net"] as const;

/** Where model files are kept (the plugin folder's adapter, or memory in tests). */
export interface ModelStorage {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<ArrayBuffer>;
  write(path: string, data: ArrayBuffer): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  size(path: string): Promise<number | null>;
}

/** Downloads one URL; reports bytes received so far. */
export type Fetcher = (url: string, progress: (received: number) => void, signal: AbortSignal) => Promise<ArrayBuffer>;

export type ModelState = "missing" | "downloading" | "ready" | "broken";

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

export class MathModel {
  state: ModelState = "missing";
  /** 0..1 while downloading. */
  progress = 0;
  error: string | null = null;
  private abort: AbortController | null = null;
  private listeners = new Set<() => void>();

  constructor(private readonly store: ModelStorage, readonly dir: string, private readonly fetcher: Fetcher) {}

  on(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  private path(f: ModelFile): string {
    return `${this.dir}/${f.name}`;
  }

  /** Looks at the files on disk (size only; hashes were checked when they were downloaded). */
  async refresh(): Promise<ModelState> {
    if (this.state === "downloading") return this.state;
    let present = 0;
    for (const f of MODEL_FILES) if ((await this.store.size(this.path(f))) === f.bytes) present++;
    this.state = present === MODEL_FILES.length ? "ready" : present === 0 ? "missing" : "broken";
    this.changed();
    return this.state;
  }

  /**
   * Download what is missing. Resolves true when every file is
   * present and verified; a failure leaves no partial file behind.
   */
  async download(): Promise<boolean> {
    if (this.state === "downloading") return false;
    this.state = "downloading";
    this.progress = 0;
    this.error = null;
    this.abort = new AbortController();
    this.changed();
    const signal = this.abort.signal;
    let done = 0;
    try {
      await this.store.mkdir(this.dir);
      for (const f of MODEL_FILES) {
        const target = this.path(f);
        if ((await this.store.size(target)) === f.bytes) {
          done += f.bytes;
          continue;
        }
        const data = await this.fetcher(f.url, (got) => {
          this.progress = Math.min(1, (done + got) / MODEL_BYTES);
          this.changed();
        }, signal);
        if (signal.aborted) throw new Error("Download cancelled.");
        if (data.byteLength !== f.bytes) throw new Error(`${f.name}: expected ${f.bytes} bytes, got ${data.byteLength}.`);
        const hash = await sha256Hex(data);
        if (hash !== f.sha256) throw new Error(`${f.name}: checksum mismatch, the file was not used.`);
        const tmp = `${target}.part`;
        await this.store.write(tmp, data);
        if (await this.store.exists(target)) await this.store.remove(target);
        await this.store.rename(tmp, target);
        done += f.bytes;
        this.progress = done / MODEL_BYTES;
        this.changed();
      }
      this.state = "ready";
      this.progress = 1;
      return true;
    } catch (e) {
      this.error = signal.aborted ? "Download cancelled." : (e as Error).message;
      for (const f of MODEL_FILES) await this.store.remove(`${this.path(f)}.part`).catch(() => undefined);
      this.state = "missing";
      await this.refresh().catch(() => undefined);
      return false;
    } finally {
      this.abort = null;
      this.changed();
    }
  }

  cancel(): void {
    this.abort?.abort();
  }

  /** Delete the downloaded files (Settings → Remove). */
  async remove(): Promise<void> {
    this.cancel();
    for (const f of MODEL_FILES) {
      for (const p of [this.path(f), `${this.path(f)}.part`]) if (await this.store.exists(p)) await this.store.remove(p);
    }
    this.state = "missing";
    this.progress = 0;
    this.changed();
  }

  /** The files the worker needs. */
  async files(): Promise<{ wasm: ArrayBuffer; encoder: ArrayBuffer; decoder: ArrayBuffer; tokenizer: string }> {
    const read = (n: string) => this.store.read(`${this.dir}/${n}`);
    const [wasm, encoder, decoder, tok] = await Promise.all([read("ort-wasm-simd-threaded.wasm"), read("encoder_model.onnx"), read("decoder_model.onnx"), read("tokenizer.json")]);
    return { wasm, encoder, decoder, tokenizer: new TextDecoder().decode(tok) };
  }
}

/**
 * Streaming download with progress (fetch). Hugging Face and jsDelivr both allow cross-origin
 * requests, which is what Obsidian's window makes.
 */
export const fetchWithProgress: Fetcher = async (url, progress, signal) => {
  const res = await fetch(url, { signal, redirect: "follow", credentials: "omit", cache: "no-store" });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}.`);
  const reader = res.body?.getReader();
  if (!reader) return await res.arrayBuffer();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.byteLength;
    progress(got);
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
};
