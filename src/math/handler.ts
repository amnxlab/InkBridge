// Answers RECOGNIZE_MATH and RENDER_MATH from a paired iPad.
import { PROTOCOL_VERSION as V, type ClientMessage, type MathFailure } from "../../shared/protocol";
import type { ClientConn } from "../connection/server";
import type { Typeset } from "./messages";
import type { ModelState } from "./model";

type MathMsg = Extract<ClientMessage, { type: "RECOGNIZE_MATH" | "RENDER_MATH" }>;

export interface MathDeps {
  render(tex: string): Promise<Typeset>;
  recognize(strokes: number[][]): Promise<Typeset>;
  /** The model on disk right now. */
  modelState(): Promise<ModelState>;
  /** Handwriting to maths is switched on in Settings. */
  enabled(): boolean;
  /** 0..1 while the model downloads. */
  progress(): number;
  /** Fetch the model now (it normally arrives right after the plugin is installed). */
  startDownload(): void;
  log(m: string): void;
}

export function makeMathHandler(deps: MathDeps) {
  const busy = new Set<number>();
  const fail = (c: ClientConn, requestId: number, reason: MathFailure, message: string, tex?: string) =>
    c.send({ v: V, type: "MATH", requestId, ok: false, reason, message, ...(tex !== undefined ? { tex } : {}) });
  const answer = (c: ClientConn, requestId: number, t: Typeset) => {
    if (!t.d) return fail(c, requestId, "invalid", t.error ? `That LaTeX can't be shown: ${t.error}` : "That LaTeX can't be shown.", t.tex);
    c.send({ v: V, type: "MATH", requestId, ok: true, tex: t.tex, d: t.d, w: t.w, h: t.h });
  };

  return async (c: ClientConn, msg: MathMsg): Promise<void> => {
    const { requestId } = msg;
    if (msg.type === "RENDER_MATH") {
      try {
        answer(c, requestId, await deps.render(msg.tex));
      } catch (e) {
        deps.log(`typesetting failed: ${(e as Error).message}`);
        fail(c, requestId, "failed", "Couldn't typeset that. Try again.", msg.tex);
      }
      return;
    }
    // Off means off, also when the model is already installed.
    if (!deps.enabled()) return fail(c, requestId, "declined", "Handwriting to maths is turned off in Obsidian → Settings → InkBridge. You can still type LaTeX.");
    const state = await deps.modelState();
    if (state !== "ready") {
      if (state === "downloading") {
        const pct = Math.round(deps.progress() * 100);
        return fail(c, requestId, "setup", `Obsidian is still downloading the maths model (${pct}%, a one-time download). Circle the equation again in a minute; you can type LaTeX meanwhile.`);
      }
      deps.startDownload();
      return fail(c, requestId, "setup", "Obsidian is downloading the maths model now (a one-time download). Circle the equation again in a minute; you can type LaTeX meanwhile.");
    }
    if (busy.has(c.id)) return fail(c, requestId, "busy", "Still reading the previous equation.");
    busy.add(c.id);
    try {
      answer(c, requestId, await deps.recognize(msg.strokes));
    } catch (e) {
      deps.log(`maths recognition failed: ${(e as Error).message}`);
      fail(c, requestId, "failed", "Couldn't read that. Try again, or type the LaTeX.");
    } finally {
      busy.delete(c.id);
    }
  };
}
