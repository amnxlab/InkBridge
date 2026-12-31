// Answers RECOGNIZE requests from a paired iPad. One request per device at a time.
import { PROTOCOL_VERSION as V, type ClientMessage } from "../../shared/protocol";
import type { ClientConn } from "../connection/server";
import type { Recognizer } from "./windows-ink";

type RecognizeMsg = Extract<ClientMessage, { type: "RECOGNIZE" }>;

export function makeRecognizeHandler(recognizer: () => Recognizer | null, log: (m: string) => void = () => undefined) {
  const busy = new Set<number>();
  return async (c: ClientConn, msg: RecognizeMsg): Promise<void> => {
    const rec = recognizer();
    const { requestId } = msg;
    if (!rec) {
      c.send({ v: V, type: "RECOGNIZED", requestId, ok: false, reason: "unavailable", message: "Handwriting recognition needs Obsidian on Windows." });
      return;
    }
    if (busy.has(c.id)) {
      c.send({ v: V, type: "RECOGNIZED", requestId, ok: false, reason: "busy", message: "Still recognising the previous selection." });
      return;
    }
    busy.add(c.id);
    try {
      const lines = await rec.recognize(msg.strokes);
      c.send({ v: V, type: "RECOGNIZED", requestId, ok: true, lines });
    } catch (e) {
      log(`recognition failed: ${(e as Error).message}`);
      c.send({ v: V, type: "RECOGNIZED", requestId, ok: false, reason: "failed", message: "Recognition failed. Try again, or select less at once." });
    } finally {
      busy.delete(c.id);
    }
  };
}
