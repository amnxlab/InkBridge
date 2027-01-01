// The maths sheet: circle a handwritten equation with the ∑ tool, check or edit the LaTeX it was
// read as, then put the typeset equation in the drawing, add it to the note, or copy it.
// Reading and typesetting both happen in Obsidian on the computer (MATH / RENDER_MATH).
import type { Stroke } from "../../../shared/drawing";
import type { ClientMessage, ServerMessage } from "../../../shared/protocol";
import type { Board, Selection } from "../canvas/board";
import type { LocalSession } from "../connection/store";
import { randomToken } from "../connection/store";
import { mostCommonColor, recognitionStrokes } from "./ink";
import { make } from "./dom";

type WithoutV<T> = T extends unknown ? Omit<T, "v"> : never;
type Outgoing = WithoutV<Extract<ClientMessage, { type: "RECOGNIZE_MATH" | "RENDER_MATH" | "INSERT_MATH" }>>;
type MathAnswer = Extract<ServerMessage, { type: "MATH" | "MATH_INSERTED" }>;

export interface MathSheetDeps {
  board: Board;
  send(m: Outgoing): boolean;
  connected(): boolean;
  session(): LocalSession | null;
  toast(text: string, error?: boolean): void;
  copy(text: string): void;
  /** Close the other panels before this one opens. */
  closeOthers(): void;
}

interface Editing {
  requestId: number;
  /** Ink being replaced (new) or the equation being changed (edit). */
  remove: Stroke[];
  edit: Stroke | null;
  x: number;
  y: number;
  /** Height the equation should have (the handwriting's), until a size is fixed. */
  inkHeight: number;
  size: number | null;
  color: Stroke["color"];
  t: number;
  typeset: { tex: string; d: string; w: number; h: number } | null;
  timer: number;
}

const KEYS: { label: string; insert: string; caret: number; title: string }[] = [
  { label: "a⁄b", insert: "\\frac{}{}", caret: 6, title: "Fraction" },
  { label: "xⁿ", insert: "^{}", caret: 2, title: "Power" },
  { label: "xₙ", insert: "_{}", caret: 2, title: "Subscript" },
  { label: "√", insert: "\\sqrt{}", caret: 6, title: "Square root" },
  { label: "∫", insert: "\\int_{}^{}", caret: 6, title: "Integral" },
  { label: "∑", insert: "\\sum_{}^{}", caret: 6, title: "Sum" },
  { label: "d/dx", insert: "\\frac{d}{dx}", caret: 12, title: "Derivative" },
  { label: "α", insert: "\\alpha ", caret: 7, title: "Greek alpha" },
  { label: "π", insert: "\\pi ", caret: 4, title: "Pi" },
  { label: "·", insert: "\\cdot ", caret: 6, title: "Multiply" },
  { label: "∞", insert: "\\infty ", caret: 7, title: "Infinity" },
  { label: "[ ]", insert: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}", caret: 15, title: "Matrix" },
];

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export class MathSheet {
  private ed: Editing | null = null;
  /** Add to note was sent: once Obsidian has the block, this ink leaves the drawing. */
  private toNote: { ed: Editing; sessionId: string } | null = null;
  private seq = 1;
  private typingTimer = 0;
  private input = $<HTMLTextAreaElement>("mathInput");

  constructor(private deps: MathSheetDeps) {
    $("mathKeys").replaceChildren(...KEYS.map((k) => {
      const b = make("button");
      b.className = "chip key";
      b.textContent = k.label;
      b.title = k.title;
      b.setAttribute("aria-label", k.title);
      b.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the caret in the field
      b.addEventListener("click", () => this.insert(k.insert, k.caret));
      return b;
    }));
    this.input.addEventListener("input", () => this.typed());
    this.input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        this.apply();
      }
    });
    $("mathCopy").addEventListener("click", () => this.copy());
    $("mathNote").addEventListener("click", () => this.addToNote());
    $("mathCancel").addEventListener("click", () => this.close());
    $("mathApply").addEventListener("click", () => this.apply());
  }

  get open(): boolean {
    return this.ed !== null;
  }

  /** ∑ tool: handwriting was circled. */
  circled(sel: Selection | null): void {
    if (!sel) {
      this.deps.toast("Circle a handwritten equation (pen ink) to turn it into LaTeX.");
      return;
    }
    if (!this.deps.connected()) {
      this.deps.board.clearSelection();
      this.deps.toast("Maths is read in Obsidian on your computer. Connect first.", true);
      return;
    }
    this.deps.closeOthers();
    const requestId = this.seq++;
    this.ed = {
      requestId, remove: sel.strokes, edit: null, x: sel.box.x, y: sel.box.y, inkHeight: sel.box.h, size: null,
      color: mostCommonColor(sel.strokes), t: Math.min(...sel.strokes.map((s) => s.t)), typeset: null, timer: 0,
    };
    this.deps.send({ type: "RECOGNIZE_MATH", requestId, strokes: recognitionStrokes(sel.strokes) });
    this.show("Handwriting → maths", "Reading the equation…", "Replace with equation");
    this.input.value = "";
    this.input.disabled = true;
    const ed = this.ed;
    // The first equation after Obsidian starts also loads the model, which takes a few seconds.
    ed.timer = window.setTimeout(() => {
      if (this.ed === ed && this.input.disabled) {
        this.input.disabled = false;
        this.status("No answer from Obsidian. Type the LaTeX instead.");
      }
    }, 60_000);
  }

  /** Change an equation that is already in the drawing. */
  edit(s: Stroke): void {
    if (s.kind !== "math") return;
    this.deps.closeOthers();
    this.ed = {
      requestId: this.seq++, remove: [s], edit: s, x: s.pts[0], y: s.pts[1], inkHeight: 0, size: s.size ?? 24, color: s.color, t: s.t,
      typeset: { tex: s.text ?? "", d: s.d ?? "", w: s.dim?.[0] ?? 1, h: s.dim?.[1] ?? 1 }, timer: 0,
    };
    this.show("Edit equation", "Change the LaTeX; the drawing shows the result.", "Update equation");
    this.input.disabled = false;
    this.input.value = s.text ?? "";
    this.preview();
    this.input.focus();
  }

  onMessage(m: MathAnswer): void {
    if (m.type === "MATH_INSERTED") {
      const sent = this.toNote;
      this.toNote = null;
      if (!m.ok || !sent) {
        this.deps.toast(m.message, !m.ok);
        this.sync();
        return;
      }
      // The equation is in the note now, so the drawing doesn't keep it too. Whatever else is
      // drawn stays; a drawing left empty adds no picture when it is finished.
      const gone = sent.sessionId === this.deps.session()?.sessionId ? this.deps.board.removeStrokes(sent.ed.remove.map((s) => s.id)) : 0;
      if (this.ed === sent.ed) this.close();
      this.deps.toast(gone ? `${m.message}; taken out of the drawing (Undo brings it back)` : m.message);
      return;
    }
    const ed = this.ed;
    if (!ed || m.requestId !== ed.requestId) return; // an older answer
    window.clearTimeout(ed.timer);
    const first = this.input.disabled;
    this.input.disabled = false;
    if (!m.ok) {
      if (m.tex !== undefined && first) this.input.value = m.tex;
      this.status(m.message);
      if (m.reason === "invalid") {
        ed.typeset = null;
        this.preview();
      }
      if (first) this.input.focus();
      return;
    }
    if (first || this.input.value.trim() === m.tex) {
      if (first) this.input.value = m.tex;
      ed.typeset = { tex: m.tex, d: m.d, w: m.w, h: m.h };
      this.status(first ? "Check the LaTeX. Edits update the drawing." : "");
      this.preview();
    }
  }

  close(): void {
    // (an answer to Add to note can still arrive after this: the block is in the note, so the ink still goes)
    if (this.ed) window.clearTimeout(this.ed.timer);
    window.clearTimeout(this.typingTimer);
    this.ed = null;
    $("mathSheet").hidden = true;
    this.input.blur();
    this.deps.board.clearSelection();
  }

  private show(title: string, status: string, apply: string): void {
    $("mathTitle").textContent = title;
    $("mathApply").textContent = apply;
    $("mathSheet").hidden = false;
    this.status(status);
    this.sync();
  }

  private status(t: string): void {
    $("mathStatus").textContent = t;
  }

  private sync(): void {
    const has = !!this.ed?.typeset?.d && this.input.value.trim() === this.ed?.typeset?.tex;
    $<HTMLButtonElement>("mathApply").disabled = !has;
    const tex = this.input.value.trim();
    $<HTMLButtonElement>("mathCopy").disabled = !tex;
    $<HTMLButtonElement>("mathNote").disabled = !tex || !this.deps.session() || (!!this.ed && this.toNote?.ed === this.ed);
  }

  private typed(): void {
    this.sync();
    window.clearTimeout(this.typingTimer);
    const ed = this.ed;
    const tex = this.input.value.trim();
    if (!ed || !tex) return;
    this.typingTimer = window.setTimeout(() => {
      if (this.ed !== ed || tex !== this.input.value.trim()) return;
      ed.requestId = this.seq++;
      if (!this.deps.send({ type: "RENDER_MATH", requestId: ed.requestId, tex })) this.status("Not connected — the preview updates once Obsidian is back.");
    }, 350);
  }

  private insert(text: string, caret: number): void {
    const el = this.input;
    if (el.disabled) return;
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    el.value = el.value.slice(0, a) + text + el.value.slice(b);
    el.focus();
    el.setSelectionRange(a + caret, a + caret);
    this.typed();
  }

  /** The equation as a stroke, at the handwriting's place and height. */
  private stroke(): Stroke | null {
    const ed = this.ed, ts = ed?.typeset;
    if (!ed || !ts || !ts.d) return null;
    // First result from handwriting: as tall as what was written.
    ed.size ??= Math.max(8, Math.min(200, Math.round((ed.inkHeight / Math.max(0.6, ts.h)) * 10) / 10));
    return {
      id: ed.edit?.id ?? randomToken(12), t: ed.t, color: ed.color, width: 1, pen: false, kind: "math",
      text: ts.tex, d: ts.d, dim: [ts.w, ts.h], size: ed.size, pts: [Math.round(ed.x * 100) / 100, Math.round(ed.y * 100) / 100, 0],
    };
  }

  private preview(): void {
    const ed = this.ed;
    if (!ed) return;
    const s = this.stroke();
    this.deps.board.setPreview(s, s ? ed.remove.map((r) => r.id) : []);
    this.sync();
  }

  private apply(): void {
    const ed = this.ed;
    const s = this.stroke();
    if (!ed || !s || $<HTMLButtonElement>("mathApply").disabled) return;
    this.deps.board.replace(ed.remove, [s]);
    const editing = !!ed.edit;
    this.close();
    this.deps.toast(editing ? "Equation updated" : "Handwriting replaced with the equation — Undo brings it back");
  }

  private copy(): void {
    const tex = this.input.value.trim();
    if (tex) this.deps.copy(tex);
  }

  private addToNote(): void {
    const tex = this.input.value.trim(), ses = this.deps.session();
    if (!tex || !ses || !this.ed || this.toNote?.ed === this.ed) return;
    if (!this.deps.send({ type: "INSERT_MATH", sessionId: ses.sessionId, tex })) {
      this.deps.toast("Not connected to Obsidian.", true);
      return;
    }
    this.toNote = { ed: this.ed, sessionId: ses.sessionId };
    this.status("Adding to the note…");
    this.sync();
  }
}
