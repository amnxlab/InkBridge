// Engineering symbols: library integrity, search, placement geometry, wires, validation and SVG output.
import { describe, expect, it } from "vitest";
import { emptyDrawing, SYMBOL_ID_RE, validateDrawing, validateStroke, ValidationError, type Stroke } from "../shared/drawing";
import { renderSvg, strokesBounds } from "../shared/render";
import { ALL_SYMBOLS, CATEGORIES, getSymbol, groupsOf, searchSymbols, SNAP } from "../shared/symbols";
import { flipStrokes, junctions, labelSpots, rotateStrokes, route, symbolBox, worldPorts } from "../shared/symbols/geometry";
import { junctionDots, symbolLook, wireHeads } from "../shared/symbols/draw";
import { followWires, nextDesignator, rewire } from "../shared/symbols/wiring";

const PORT_RE = /^[A-Za-z0-9+\-_.'/]{1,24}$/;
const sym = (over: Partial<Stroke> = {}): Stroke => ({ id: "sym0001", t: 1, color: "auto", width: 2.5, pen: false, kind: "symbol", sym: "analog.resistor-iec", pts: [100, 100, 0], ...over });
const wire = (pts: number[], over: Partial<Stroke> = {}): Stroke => ({ id: "wire0001", t: 1, color: "auto", width: 2.5, pen: false, kind: "wire", pts, ...over });

describe("symbol library", () => {
  it("is large and covers every category", () => {
    expect(ALL_SYMBOLS.length).toBeGreaterThanOrEqual(600);
    for (const c of CATEGORIES) expect(ALL_SYMBOLS.filter((s) => s.cat === c.id).length, c.id).toBeGreaterThanOrEqual(40);
  });
  it("has unique, well-formed ids that drawings can store", () => {
    const seen = new Set<string>();
    for (const s of ALL_SYMBOLS) {
      expect(SYMBOL_ID_RE.test(s.id), s.id).toBe(true);
      expect(s.id.startsWith(s.cat + "."), s.id).toBe(true);
      expect(seen.has(s.id), `duplicate ${s.id}`).toBe(false);
      seen.add(s.id);
      expect(s.name.trim().length, s.id).toBeGreaterThan(0);
      expect(s.group.trim().length, s.id).toBeGreaterThan(0);
    }
  });
  it("keeps every symbol's centre and ports on the snap grid", () => {
    for (const s of ALL_SYMBOLS) {
      expect(s.w > 0 && s.w % 16 === 0 && s.h > 0 && s.h % 16 === 0, `${s.id} size ${s.w}x${s.h}`).toBe(true);
      const names = new Set<string>();
      for (const p of s.ports) {
        expect(PORT_RE.test(p.n), `${s.id} port name "${p.n}"`).toBe(true);
        expect(names.has(p.n), `${s.id} duplicate port ${p.n}`).toBe(false);
        names.add(p.n);
        expect(p.x >= 0 && p.x <= s.w && p.y >= 0 && p.y <= s.h, `${s.id} port ${p.n} outside`).toBe(true);
        expect((p.x - s.w / 2) % SNAP === 0 && (p.y - s.h / 2) % SNAP === 0, `${s.id} port ${p.n} off grid (${p.x},${p.y})`).toBe(true);
      }
    }
  });
  it("has path data made only of path commands and finite numbers", () => {
    const ok = /^(?:[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e-?\d+)?|[\s,])*$/;
    for (const s of ALL_SYMBOLS) {
      expect(s.d.length + (s.f?.length ?? 0), s.id).toBeGreaterThan(0);
      expect(ok.test(s.d), `${s.id} d`).toBe(true);
      if (s.f) expect(ok.test(s.f), `${s.id} f`).toBe(true);
      expect(/NaN|Infinity|undefined/.test(s.d + (s.f ?? "")), s.id).toBe(false);
      for (const t of s.text ?? []) expect(t.t.length, s.id).toBeGreaterThan(0);
    }
  });
  it("offers both IEC and ANSI drawings where the standards differ", () => {
    for (const id of ["analog.resistor-iec", "analog.resistor-ansi", "digital.and", "digital.and-iec", "electrical.circuit-breaker", "electrical.circuit-breaker-ansi"]) expect(getSymbol(id), id).toBeTruthy();
    expect(getSymbol("analog.resistor-iec")!.std).toBe("IEC");
    expect(getSymbol("digital.and")!.std).toBe("ANSI");
  });
  it("groups a category and filters by standard", () => {
    const all = groupsOf("digital").flatMap((g) => g.symbols);
    const iec = groupsOf("digital", "IEC").flatMap((g) => g.symbols);
    expect(iec.length).toBeLessThan(all.length);
    expect(iec.some((s) => s.std === "ANSI")).toBe(false);
    expect(iec.some((s) => !s.std)).toBe(true);
  });
});

describe("symbol search", () => {
  it("finds by name, tags and abbreviations, best match first", () => {
    expect(searchSymbols("resistor")[0].name).toMatch(/^Resistor/);
    expect(searchSymbols("op amp").map((s) => s.id)).toContain("analog.opamp");
    expect(searchSymbols("mosfet").length).toBeGreaterThanOrEqual(4);
    expect(searchSymbols("i2c").map((s) => s.id)).toContain("embedded.i2c-bus");
    expect(searchSymbols("router")[0].id).toBe("network.router");
    expect(searchSymbols("pid")[0].id).toBe("system.pid");
    expect(searchSymbols("flip flop").length).toBeGreaterThan(3);
  });
  it("needs every word to match, and honours category and standard", () => {
    expect(searchSymbols("resistor zzzz")).toEqual([]);
    expect(searchSymbols("")).toEqual([]);
    expect(searchSymbols("gate", { cat: "digital", std: "IEC" }).every((s) => s.cat === "digital" && s.std !== "ANSI")).toBe(true);
  });
});

describe("symbol placement", () => {
  const r = getSymbol("analog.resistor-iec")!; // 64 x 32, ports at (0,16) and (64,16)
  it("puts ports in world space and turns them with the symbol", () => {
    expect(worldPorts(sym(), r).map((p) => [p.n, p.x, p.y, p.dir])).toEqual([["1", 68, 100, "W"], ["2", 132, 100, "E"]]);
    expect(worldPorts(sym({ rot: 90 }), r).map((p) => [p.n, p.x, p.y, p.dir])).toEqual([["1", 100, 68, "N"], ["2", 100, 132, "S"]]);
    expect(worldPorts(sym({ flip: true }), r).map((p) => [p.n, p.x, p.dir])).toEqual([["1", 132, "E"], ["2", 68, "W"]]);
    expect(worldPorts(sym({ scale: 2 }), r).map((p) => p.x)).toEqual([36, 164]);
  });
  it("keeps ports on the grid when a snapped symbol is rotated", () => {
    for (const s of ALL_SYMBOLS) for (const rot of [0, 90, 180, 270] as const) {
      for (const p of worldPorts(sym({ sym: s.id, rot: rot || undefined, pts: [96, 104, 0] }), s)) expect(p.x % SNAP === 0 && p.y % SNAP === 0, `${s.id} rot ${rot}`).toBe(true);
    }
  });
  it("computes the box and keeps labels clear of pin sides", () => {
    expect(symbolBox(sym({ rot: 90 }), r)).toEqual({ x: 84, y: 68, w: 32, h: 64 });
    const spots = labelSpots(sym(), r);
    expect(spots.label[1]).toBeLessThan(84); // above the body
    const router = getSymbol("network.router")!; // ports on all four sides
    const rs = labelSpots(sym({ sym: router.id }), router);
    expect(rs.label[0]).toBeGreaterThan(132); // moved out to the right
  });
  it("rotates and flips selections, symbols included", () => {
    const [a] = rotateStrokes([sym()], 100, 100);
    expect(a.rot).toBe(90);
    const [b] = rotateStrokes([sym({ rot: 270 })], 100, 100);
    expect(b.rot).toBeUndefined();
    const [c] = flipStrokes([sym({ rot: 90, pts: [90, 100, 0] })], 100);
    expect(c.pts[0]).toBe(110);
    expect(c.rot).toBe(270);
    expect(c.flip).toBe(true);
    // flipping twice returns to the start
    const [d] = flipStrokes(flipStrokes([sym({ rot: 90 })], 100), 100);
    expect(d.rot).toBe(90);
    expect(d.flip).toBeUndefined();
  });
});

describe("wires", () => {
  it("routes orthogonally, straight when the ends line up", () => {
    expect(route([0, 0], [64, 0])).toEqual([[0, 0], [64, 0]]);
    const pts = route([0, 0], [64, 48]);
    for (let i = 1; i < pts.length; i++) expect(pts[i][0] === pts[i - 1][0] || pts[i][1] === pts[i - 1][1]).toBe(true);
    expect(pts[0]).toEqual([0, 0]);
    expect(pts[pts.length - 1]).toEqual([64, 48]);
  });
  it("leaves a port in the port's direction first", () => {
    const pts = route([0, 0], [-64, 40], "E", "W");
    expect(pts[1][0]).toBeGreaterThan(0); // stub to the right before turning back
    for (let i = 1; i < pts.length; i++) expect(pts[i][0] === pts[i - 1][0] || pts[i][1] === pts[i - 1][1]).toBe(true);
  });
  it("finds junctions: tees, three ends, and two wires at one port", () => {
    const tee = [wire([0, 0, 0, 100, 0, 0]), wire([50, 0, 0, 50, 50, 0], { id: "wire0002" })];
    expect(junctions(tee)).toEqual([[50, 0]]);
    const corner = [wire([0, 0, 0, 100, 0, 0]), wire([100, 0, 0, 100, 50, 0], { id: "wire0002" })];
    expect(junctions(corner)).toEqual([]);
    expect(junctions(corner, [{ x: 100, y: 0 }])).toEqual([[100, 0]]);
  });
  it("draws arrowheads at the chosen ends", () => {
    expect(wireHeads(wire([0, 0, 0, 50, 0, 0]))).toBe("");
    expect((wireHeads(wire([0, 0, 0, 50, 0, 0], { arrow: 1 })).match(/M/g) ?? []).length).toBe(1);
    expect((wireHeads(wire([0, 0, 0, 50, 0, 0], { arrow: 3 })).match(/M/g) ?? []).length).toBe(2);
  });
});

describe("symbol and wire validation", () => {
  it("accepts symbols and wires and drops defaults", () => {
    const s = validateStroke({ ...sym(), rot: 0, scale: 1, flip: false, label: "  R1 ", value: "10k\nΩ" });
    expect(s).toMatchObject({ kind: "symbol", sym: "analog.resistor-iec", label: "R1", value: "10k Ω" });
    expect("rot" in s || "scale" in s || "flip" in s).toBe(false);
    const w = validateStroke({ ...wire([0, 0, 0, 40, 0, 0]), from: { id: "sym0001", port: "2" }, arrow: 1 });
    expect(w).toMatchObject({ kind: "wire", from: { id: "sym0001", port: "2" }, arrow: 1 });
  });
  it("rejects bad symbol fields", () => {
    expect(() => validateStroke(sym({ sym: "Analog.<x>" }))).toThrow(ValidationError);
    expect(() => validateStroke(sym({ rot: 45 as never }))).toThrow(ValidationError);
    expect(() => validateStroke(sym({ scale: 100 }))).toThrow(ValidationError);
    expect(() => validateStroke(sym({ pts: [0, 0, 0, 1, 1, 0] }))).toThrow(ValidationError);
    expect(() => validateStroke(wire([0, 0, 0]))).toThrow(ValidationError);
    expect(() => validateStroke({ ...wire([0, 0, 0, 9, 0, 0]), from: { id: "x", port: "<b>" } })).toThrow(ValidationError);
    expect(() => validateStroke({ ...wire([0, 0, 0, 9, 0, 0]), arrow: 7 })).toThrow(ValidationError);
    expect(validateStroke(sym({ label: "x".repeat(200) })).label!.length).toBe(40);
  });
  it("accepts a symbol id this version does not know (newer library), and draws a placeholder", () => {
    const s = validateStroke(sym({ sym: "analog.future-part" }));
    const look = symbolLook(s);
    expect(look.def).toBeNull();
    expect(look.texts.map((t) => t.t)).toContain("analog.future-part");
  });
});

describe("diagram SVG", () => {
  const doc = () => {
    const d = emptyDrawing("ink_abcdef", 800, 600, "blank", false);
    d.strokes = [
      sym({ label: "R1", value: "<script>alert(1)</script>" }),
      sym({ id: "sym0002", sym: "analog.capacitor", pts: [200, 100, 0], rot: 90, label: "C1", color: "#2563eb" }),
      wire([132, 100, 0, 200, 100, 0, 200, 68, 0], { from: { id: "sym0001", port: "2" }, to: { id: "sym0002", port: "1" } }),
      wire([160, 100, 0, 160, 160, 0], { id: "wire0002", arrow: 1 }),
    ];
    return validateDrawing(d);
  };
  it("renders symbols as transformed outlines with escaped, real text", () => {
    const svg = renderSvg(doc(), { exportWidth: 800 });
    expect(svg).toContain(`<g transform="matrix(1 0 0 1 68 84)">`);
    expect(svg).toContain(">R1</text>");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&#60;script&#62;");
    expect(svg).toContain(`stroke="#2563eb"`);
    expect(svg).toContain(`dominant-baseline="central"`);
  });
  it("draws wires, arrowheads and the junction dot where a wire tees into another", () => {
    const d = doc();
    expect(junctionDots(d.strokes).map((p) => [p.x, p.y])).toEqual([[160, 100]]);
    const svg = renderSvg(d, { exportWidth: 800 });
    expect(svg).toContain(`d="M132 100L200 100L200 68"`);
    expect((svg.match(/<path class="a" d="M\d/g) ?? []).length).toBeGreaterThanOrEqual(2); // arrowhead + dots
  });
  it("includes labels in the bounds, so nothing is clipped", () => {
    const b = strokesBounds([sym({ label: "R1", value: "a long value text here" })])!;
    const body = symbolBox(sym(), getSymbol("analog.resistor-iec")!);
    expect(b.y).toBeLessThan(body.y - 8);
    expect(b.y + b.h).toBeGreaterThan(body.y + body.h + 8);
  });
  it("still renders old drawings exactly as before (no symbols, no junction layer)", () => {
    const d = emptyDrawing("ink_abcdef", 800, 600, "blank", false);
    d.strokes = [{ id: "old001", t: 1, color: "auto", width: 2, pen: true, pts: [0, 0, 0.5, 20, 20, 0.5] }];
    const svg = renderSvg(d, { exportWidth: 800 });
    expect(svg).not.toContain("<text");
    expect(svg).not.toContain("<g ");
  });
});

describe("templates", () => {
  it("every template places, validates and has tidy orthogonal wires tied to ports", async () => {
    const { TEMPLATES, instantiate } = await import("../shared/symbols/templates");
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(12);
    const cats = new Set(TEMPLATES.map((t) => t.cat));
    expect(cats.size).toBeGreaterThanOrEqual(6);
    let n = 0;
    for (const t of TEMPLATES) {
      const strokes = instantiate(t, 400, 300, { id: () => "tp" + String(n++).padStart(6, "0"), now: 0 });
      const d = emptyDrawing("ink_abcdef", 1200, 800, "blank", false);
      d.strokes = strokes;
      const v = validateDrawing(d);
      expect(v.strokes.length, t.id).toBe(strokes.length);
      for (const s of v.strokes.filter((x) => x.kind === "wire")) {
        for (let i = 3; i < s.pts.length; i += 3) expect(s.pts[i] === s.pts[i - 3] || s.pts[i + 1] === s.pts[i - 2], `${t.id} wire not orthogonal`).toBe(true);
      }
      for (const s of v.strokes.filter((x) => x.kind === "symbol")) {
        expect(getSymbol(s.sym), `${t.id} ${s.sym}`).toBeTruthy();
        expect(s.pts[0] % SNAP === 0 && s.pts[1] % SNAP === 0, `${t.id} ${s.sym} off grid`).toBe(true);
      }
      const ids = new Set(v.strokes.map((s) => s.id));
      for (const s of v.strokes) for (const r of [s.from, s.to]) if (r) expect(ids.has(r.id), t.id).toBe(true);
    }
  });
});

describe("wiring", () => {
  const sym = (id: string, x: number, y: number, extra: Partial<Stroke> = {}): Stroke => ({ id, t: 1, color: "auto", width: 2.5, pen: false, kind: "symbol", sym: "analog.resistor-iec", pts: [x, y, 0], ...extra });
  const wire = (id: string, pts: number[], from?: { id: string; port: string }, to?: { id: string; port: string }): Stroke => ({ id, t: 2, color: "auto", width: 2.5, pen: false, kind: "wire", pts, from, to });
  const ends = (w: Stroke) => [w.pts[0], w.pts[1], w.pts[w.pts.length - 3], w.pts[w.pts.length - 2]];
  const ortho = (w: Stroke) => { for (let i = 0; i + 5 < w.pts.length; i += 3) if (w.pts[i] !== w.pts[i + 3] && w.pts[i + 1] !== w.pts[i + 4]) return false; return true; };

  it("re-routes a wire to the pins it is tied to", () => {
    const a = sym("a", 100, 100), b = sym("b", 300, 200);
    const w = wire("w", [132, 100, 0, 200, 100, 0, 200, 200, 0, 268, 200, 0], { id: "a", port: "2" }, { id: "b", port: "1" });
    const moved = sym("b", 300, 260);
    const r = rewire(w, (id) => (id === "a" ? a : id === "b" ? moved : undefined));
    expect(ends(r)).toEqual([132, 100, 268, 260]);
    expect(ortho(r)).toBe(true);
    expect(r.from).toEqual(w.from);
    expect(b.pts[1]).toBe(200);
  });

  it("followWires moves only the wires attached to what changed, once each", () => {
    const a = sym("a", 100, 100), b = sym("b", 300, 100), c = sym("c", 500, 100);
    const ab = wire("ab", [132, 100, 0, 268, 100, 0], { id: "a", port: "2" }, { id: "b", port: "1" });
    const bc = wire("bc", [332, 100, 0, 468, 100, 0], { id: "b", port: "2" }, { id: "c", port: "1" });
    const loose = wire("loose", [0, 0, 0, 0, 40, 0]);
    const b2 = sym("b", 300, 164);
    const r = followWires([b2], [a, b, c, ab, bc, loose]);
    expect(r.changed.map((s) => s.id)).toEqual(["b"]);
    expect(r.followers.map((s) => s.id).sort()).toEqual(["ab", "bc"]);
    const fab = r.followers.find((s) => s.id === "ab")!, fbc = r.followers.find((s) => s.id === "bc")!;
    expect(ends(fab)).toEqual([132, 100, 268, 164]);
    expect(ends(fbc)).toEqual([332, 164, 468, 100]);
    expect(ortho(fab) && ortho(fbc)).toBe(true);
  });

  it("a wire moved together with both its parts is carried, not re-routed", () => {
    const a = sym("a", 100, 100), b = sym("b", 300, 100);
    const ab = wire("ab", [132, 100, 0, 268, 100, 0], { id: "a", port: "2" }, { id: "b", port: "1" });
    const shift = (s: Stroke) => ({ ...s, pts: s.pts.map((v, i) => (i % 3 === 1 ? v + 40 : v)) });
    const r = followWires([shift(a), shift(b), shift(ab)], [a, b, ab]);
    expect(r.followers).toHaveLength(0);
    expect(ends(r.changed.find((s) => s.id === "ab")!)).toEqual([132, 140, 268, 140]);
  });

  it("a wire whose part was deleted stays where it is and keeps the tie (Undo of the delete reconnects it)", () => {
    const a = sym("a", 100, 100);
    const w = wire("w", [132, 100, 0, 200, 100, 0], { id: "a", port: "2" }, { id: "gone", port: "1" });
    const r = rewire(w, (id) => (id === "a" ? a : undefined));
    expect(r).toBe(w);
    expect(r.to).toEqual({ id: "gone", port: "1" });
  });

  it("numbers designators after the highest one in use, per prefix", () => {
    const strokes = [sym("a", 0, 0, { label: "R1" }), sym("b", 0, 0, { label: "R7" }), sym("c", 0, 0, { label: "RV3" }), sym("d", 0, 0, { label: "C2" }), wire("w", [0, 0, 0, 8, 0, 0])];
    expect(nextDesignator("R", strokes)).toBe("R8");
    expect(nextDesignator("RV", strokes)).toBe("RV4");
    expect(nextDesignator("C", strokes)).toBe("C3");
    expect(nextDesignator("U", strokes)).toBe("U1");
  });
});

describe("search ranking", () => {
  it("an exact name wins over longer names that contain it", () => {
    expect(searchSymbols("op-amp")[0].id).toBe("analog.opamp");
    expect(searchSymbols("operational amplifier")[0].id).toBe("analog.opamp");
    expect(searchSymbols("resistor")[0].id).toMatch(/^analog\.resistor-/);
  });
});
