// Pure text helpers for the Markdown side. A drawing's anchor in a note is its embed,
// e.g. ![[Attachments/InkBridge/ink_a83f2k9x1q.svg]] or ![](…/ink_a83f2k9x1q.svg).
// The drawing id in the file name is unique, so the anchor survives edits around it,
// note renames/moves, and attachment moves (Obsidian rewrites the path, not the name).
import { DRAWING_ID_RE } from "../../shared/drawing";

const ID_IN_TEXT = /(ink_[a-z0-9]{6,24})\.svg/g;

export function drawingIdsIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(ID_IN_TEXT)) if (DRAWING_ID_RE.test(m[1]) && !out.includes(m[1])) out.push(m[1]);
  return out;
}

/** The drawing id in a picture's file name (ink_<id>.svg), or null. */
export function drawingIdInName(name: string): string | null {
  const m = /(?:^|[/\\])(ink_[a-z0-9]{6,24})\.svg$/.exec(name.split(/[?#|]/)[0]);
  return m && DRAWING_ID_RE.test(m[1]) ? m[1] : null;
}

/**
 * The drawing an SVG belongs to, from the flag InkBridge writes into it: the data-inkbridge-id
 * attribute (0.4.0 and later) or the comment every InkBridge SVG starts with (all versions).
 * Only the start of the file is read; the flag is always there.
 */
export function drawingIdInSvg(svg: string): string | null {
  const head = svg.slice(0, 1024);
  const m = /<svg\b[^>]*\sdata-inkbridge-id="(ink_[a-z0-9]{6,24})"/.exec(head) ?? /<!-- InkBridge drawing (ink_[a-z0-9]{6,24}) /.exec(head);
  return m && DRAWING_ID_RE.test(m[1]) ? m[1] : null;
}

export function referencesDrawing(text: string, id: string): boolean {
  return text.includes(`${id}.svg`);
}

/** Drawing ids on the cursor line, then nearest lines first (up to `radius` lines away). */
export function drawingIdsNearLine(lines: string[], line: number, radius = 2): string[] {
  const out: string[] = [];
  for (let d = 0; d <= radius; d++) {
    for (const l of d === 0 ? [line] : [line - d, line + d]) {
      if (l < 0 || l >= lines.length) continue;
      for (const id of drawingIdsIn(lines[l])) if (!out.includes(id)) out.push(id);
    }
  }
  return out;
}

/** Remove the embed of `id`. A line that held only the embed is removed entirely. */
export function removeEmbed(text: string, id: string): { text: string; removed: boolean } {
  const esc = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const embed = new RegExp(`!\\[\\[[^\\]\\n]*${esc}\\.svg[^\\]\\n]*\\]\\]|!\\[[^\\]\\n]*\\]\\([^)\\n]*${esc}\\.svg[^)\\n]*\\)`, "g");
  let removed = false;
  const lines = text.split("\n").flatMap((line) => {
    if (!embed.test(line)) return [line];
    embed.lastIndex = 0;
    removed = true;
    const rest = line.replace(embed, "");
    return rest.trim() === "" ? [] : [rest];
  });
  return { text: lines.join("\n"), removed };
}

/**
 * Where and what to insert so the embed sits on its own line at the cursor:
 * an empty line is reused; otherwise the embed goes on a new line after the cursor's line.
 */
export function planInsertion(lineText: string, embed: string): { atLineEnd: boolean; text: string } {
  if (lineText.trim() === "") return { atLineEnd: false, text: embed + "\n" };
  return { atLineEnd: true, text: "\n" + embed + "\n" };
}

/**
 * Where a display-maths block for an equation goes: right under the drawing's embed, after any maths
 * blocks already placed there (so several equations keep their order). `after` is the line it follows,
 * or -1 for the end of the note (no embed). Dollar signs would end the block early, so they are
 * taken out of the LaTeX.
 */
export function planMathBlock(text: string, drawingId: string, tex: string): { after: number; block: string[] } {
  const body = tex.replace(/\$/g, "").replace(/\r\n?/g, "\n").trim();
  const block = ["$$", ...body.split("\n"), "$$"];
  const lines = text.split("\n");
  let at = lines.findIndex((l) => l.includes(`${drawingId}.svg`));
  if (at < 0) return { after: -1, block };
  // Skip maths blocks that already follow the drawing (blank lines between them included).
  let i = at + 1;
  for (;;) {
    let j = i;
    while (j < lines.length && lines[j].trim() === "") j++;
    if (j >= lines.length || lines[j].trim() !== "$$") break;
    let k = j + 1;
    while (k < lines.length && lines[k].trim() !== "$$") k++;
    if (k >= lines.length) break; // unclosed: leave it alone
    at = k;
    i = k + 1;
  }
  return { after: at, block };
}

/** The note with the block put in (see planMathBlock). */
export function insertMathBlock(text: string, drawingId: string, tex: string): { text: string; underDrawing: boolean } {
  const { after, block } = planMathBlock(text, drawingId, tex);
  const lines = text.split("\n");
  if (after < 0) {
    while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
    return { text: [...lines, "", ...block, ""].join("\n"), underDrawing: false };
  }
  lines.splice(after + 1, 0, "", ...block);
  return { text: lines.join("\n"), underDrawing: true };
}
