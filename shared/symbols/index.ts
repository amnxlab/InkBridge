// The symbol registry: every library in one list, lookup by id, and search.
import { ANALOG } from "./analog";
import { DIGITAL } from "./digital";
import { ELECTRICAL } from "./electrical";
import { EMBEDDED } from "./embedded";
import { NETWORK } from "./network";
import { POWER } from "./power";
import { SYSTEM } from "./system";
import { CATEGORIES, type CategoryId, type Std, type SymbolDef } from "./types";

export * from "./types";

export const ALL_SYMBOLS: readonly SymbolDef[] = [...ANALOG, ...DIGITAL, ...EMBEDDED, ...ELECTRICAL, ...POWER, ...NETWORK, ...SYSTEM];

const BY_ID = new Map<string, SymbolDef>(ALL_SYMBOLS.map((s) => [s.id, s]));

export function getSymbol(id: string | undefined): SymbolDef | undefined {
  return id ? BY_ID.get(id) : undefined;
}

export interface Group { name: string; symbols: SymbolDef[] }

/** The groups of one category, in library order. `std` hides symbols drawn for the other standard. */
export function groupsOf(cat: CategoryId, std?: Std): Group[] {
  const out: Group[] = [];
  const at = new Map<string, Group>();
  for (const s of ALL_SYMBOLS) {
    if (s.cat !== cat || !fitsStd(s, std)) continue;
    let g = at.get(s.group);
    if (!g) { g = { name: s.group, symbols: [] }; at.set(s.group, g); out.push(g); }
    g.symbols.push(s);
  }
  return out;
}

export const fitsStd = (s: SymbolDef, std?: Std) => !std || !s.std || s.std === std;

const fold = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/²/g, "2");

/**
 * Symbols matching every word of `query`, best first: whole-name hits, then name words,
 * then tags, group and category. An empty query gives nothing.
 */
export function searchSymbols(query: string, opts: { cat?: CategoryId; std?: Std; limit?: number } = {}): SymbolDef[] {
  const words = fold(query).split(/[\s,]+/).filter(Boolean);
  if (!words.length) return [];
  const scored: { s: SymbolDef; score: number; i: number }[] = [];
  ALL_SYMBOLS.forEach((s, i) => {
    if (opts.cat && s.cat !== opts.cat) return;
    if (!fitsStd(s, opts.std)) return;
    const name = fold(s.name), slug = s.id.slice(s.id.indexOf(".") + 1);
    const rest = fold(`${s.tags ?? ""} ${s.group} ${CATEGORIES.find((c) => c.id === s.cat)?.name ?? ""} ${s.std ?? ""} ${s.prefix ?? ""}`);
    let score = 0;
    for (const w of words) {
      if (name.split(/[^a-z0-9]+/).some((t) => t === w)) score += 6;
      else if (name.includes(w)) score += 4;
      else if (slug.includes(w)) score += 3;
      else if (rest.split(/[^a-z0-9+-]+/).some((t) => t === w)) score += 2;
      else if (rest.includes(w)) score += 1;
      else return;
    }
    if (name === words.join(" ")) score += 10;
    scored.push({ s, score, i });
  });
  scored.sort((a, b) => b.score - a.score || a.i - b.i);
  return scored.slice(0, opts.limit ?? 60).map((x) => x.s);
}
