// Token ids -> LaTeX for the formula model's byte-level BPE vocabulary, and LaTeX tidying.

/** GPT-2's byte <-> printable-character table, inverted: character -> byte. */
function byteDecoder(): Map<string, number> {
  const bs: number[] = [];
  for (let b = 33; b <= 126; b++) bs.push(b);
  for (let b = 161; b <= 172; b++) bs.push(b);
  for (let b = 174; b <= 255; b++) bs.push(b);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n++);
    }
  }
  const m = new Map<string, number>();
  bs.forEach((b, i) => m.set(String.fromCharCode(cs[i]), b));
  return m;
}

export interface Vocab {
  /** id -> token text (byte-level characters). */
  tokens: string[];
  /** ids never shown (pad, start, end, unknown, mask). */
  special: Set<number>;
}

/** Reads the vocabulary from a Hugging Face tokenizer.json. */
export function vocabFrom(tokenizerJson: unknown): Vocab {
  const j = tokenizerJson as { model?: { vocab?: Record<string, number> }; added_tokens?: { id: number; special?: boolean }[] };
  const v = j.model?.vocab;
  if (!v || typeof v !== "object") throw new Error("tokenizer.json has no vocabulary");
  const tokens: string[] = [];
  for (const [t, id] of Object.entries(v)) tokens[id] = t;
  const special = new Set<number>((j.added_tokens ?? []).filter((a) => a.special).map((a) => a.id));
  return { tokens, special };
}

let BYTES: Map<string, number> | null = null;

/** Token ids -> text, as the tokenizer's ByteLevel decoder does. */
export function decodeIds(ids: number[], vocab: Vocab): string {
  BYTES ??= byteDecoder();
  const bytes: number[] = [];
  for (const id of ids) {
    if (vocab.special.has(id)) continue;
    const t = vocab.tokens[id];
    if (t === undefined) continue;
    for (const ch of t) {
      const b = BYTES.get(ch);
      if (b !== undefined) bytes.push(b);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes)).trim();
}

/**
 * Removes the spaces the model puts between LaTeX tokens where they mean nothing, keeping those that
 * separate a command from a following letter ("\alpha x" must not become "\alphax").
 * Same rule as LaTeX-OCR's post-processing (MIT): squeeze space between two non-letters, between a
 * non-letter and a letter, and between a letter and a non-letter, until nothing changes.
 */
export function tidyLatex(s: string): string {
  // Negative thin spaces are typesetting noise from the training data, and a row break right before
  // \end{...} adds an empty row.
  s = s.replace(/\\!/g, " ").replace(/\\\\\s*(\\end\{)/g, "$1");
  const textCmd = /(\\(?:operatorname|mathrm|text|mathbf)\s?\*? {.*?})/g;
  s = s.replace(textCmd, (m) => m.replace(/ /g, ""));
  const letter = "[a-zA-Z]";
  const other = "[\\W_^\\d]";
  const a = new RegExp(`(?!\\\\ )(${other})\\s+?(${other})`, "g");
  const b = new RegExp(`(?!\\\\ )(${other})\\s+?(${letter})`, "g");
  const c = new RegExp(`(${letter})\\s+?(${other})`, "g");
  for (let i = 0; i < 50; i++) {
    const next = s.replace(a, "$1$2").replace(b, "$1$2").replace(c, "$1$2");
    if (next === s) break;
    s = next;
  }
  return s.trim();
}
