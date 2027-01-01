// Owns the math worker: starts it on first use (from the code embedded in main.js), loads the model
// into it when recognition is first needed, and ends it after a few idle minutes so the model's
// memory (a few hundred MB while loaded) is given back.
import type { FromWorker, ToWorker, Typeset } from "./messages";
import type { MathModel } from "./model";

const IDLE_MS = 5 * 60_000;
const RENDER_TIMEOUT_MS = 20_000;
const RECOGNIZE_TIMEOUT_MS = 120_000;

type Pending = { resolve: (m: FromWorker) => void; timer: number };

export interface WorkerLike {
  postMessage(m: ToWorker, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((e: MessageEvent<FromWorker>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
}

export class MathEngine {
  private worker: WorkerLike | null = null;
  private loaded: Promise<void> | null = null;
  private pending = new Map<number, Pending>();
  private seq = 1;
  private idle = 0;
  /** Recognition runs one at a time; typesetting requests may run in between. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly spawn: () => WorkerLike,
    private readonly model: MathModel,
    private readonly log: (m: string) => void = () => undefined,
  ) {}

  private start(): WorkerLike {
    if (this.worker) return this.worker;
    const w = this.spawn();
    w.onmessage = (e) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      window.clearTimeout(p.timer);
      p.resolve(e.data);
    };
    w.onerror = (e) => {
      this.log(`math worker error: ${e.message}`);
      this.stop();
    };
    this.worker = w;
    return w;
  }

  private call(m: ToWorker, timeout: number, transfer: Transferable[] = []): Promise<FromWorker> {
    const w = this.start();
    this.touch();
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(m.id);
        resolve({ type: "failed", id: m.id, ok: false, message: "Timed out." });
        this.stop(); // a stuck worker is restarted next time
      }, timeout);
      this.pending.set(m.id, { resolve, timer });
      w.postMessage(m, transfer);
    });
  }

  private touch(): void {
    window.clearTimeout(this.idle);
    this.idle = window.setTimeout(() => {
      if (this.pending.size === 0) this.stop();
      else this.touch();
    }, IDLE_MS);
  }

  /** Typeset LaTeX (no model needed). */
  async render(tex: string): Promise<Typeset> {
    const r = await this.call({ type: "render", id: this.seq++, tex }, RENDER_TIMEOUT_MS);
    if (r.type === "done") return r;
    throw new Error(r.ok ? "Unexpected answer" : r.message);
  }

  /** Read handwriting as LaTeX and typeset it. The model must be downloaded. */
  recognize(strokes: number[][]): Promise<Typeset & { ms: number }> {
    const run = async () => {
      await this.ensureLoaded();
      const r = await this.call({ type: "recognize", id: this.seq++, strokes }, RECOGNIZE_TIMEOUT_MS);
      if (r.type === "done") return r;
      throw new Error(r.ok ? "Unexpected answer" : r.message);
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private ensureLoaded(): Promise<void> {
    if (this.loaded && this.worker) return this.loaded;
    this.loaded = (async () => {
      const f = await this.model.files();
      const r = await this.call({ type: "load", id: this.seq++, ...f }, RECOGNIZE_TIMEOUT_MS, [f.wasm, f.encoder, f.decoder]);
      if (r.type !== "loaded") throw new Error(r.ok ? "Unexpected answer" : r.message);
    })();
    this.loaded.catch(() => (this.loaded = null));
    return this.loaded;
  }

  /** End the worker (idle, unload, model removed). The next request starts a fresh one. */
  stop(): void {
    window.clearTimeout(this.idle);
    this.worker?.terminate();
    this.worker = null;
    this.loaded = null;
    for (const [id, p] of this.pending) {
      window.clearTimeout(p.timer);
      p.resolve({ type: "failed", id, ok: false, message: "Stopped." });
    }
    this.pending.clear();
  }

  get running(): boolean {
    return !!this.worker;
  }
}

/** A module worker from code text (Obsidian has no file URL for code inside main.js). */
export function workerFromCode(code: string): () => WorkerLike {
  return () => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
    const w = new Worker(url, { type: "module", name: "InkBridge math" });
    // The worker has loaded its script once it runs; the URL is not needed after that.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    return w;
  };
}
