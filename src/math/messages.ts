// Messages between the plugin and its math worker (src/math/worker.ts). Both sides are our code.

export type ToWorker =
  /** Typeset LaTeX into an outline. Works without the model. */
  | { type: "render"; id: number; tex: string }
  /** Load the recognition model (one time per worker). */
  | { type: "load"; id: number; wasm: ArrayBuffer; encoder: ArrayBuffer; decoder: ArrayBuffer; tokenizer: string }
  /** Read handwriting (flat [x, y, ...] lists) as LaTeX, then typeset it. */
  | { type: "recognize"; id: number; strokes: number[][] };

export interface Typeset {
  tex: string;
  /** Outline in em units, or "" when the LaTeX could not be typeset. */
  d: string;
  w: number;
  h: number;
  /** Why it could not be typeset (bad LaTeX), when d is "". */
  error?: string;
}

export type FromWorker =
  | ({ type: "done"; id: number; ok: true; ms: number } & Typeset)
  | { type: "loaded"; id: number; ok: true; ms: number }
  | { type: "failed"; id: number; ok: false; message: string };
