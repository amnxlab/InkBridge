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
