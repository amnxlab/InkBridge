import { describe, expect, it } from "vitest";
import { randomBytes } from "crypto";
import { applyOps, emptyDrawing, newDrawingId, validateDrawing, validateStroke, type Stroke } from "../shared/drawing";
import { renderSvg, strokePath } from "../shared/render";
import { parseClientMessage } from "../shared/protocol";
import { drawingIdInName, drawingIdInSvg, drawingIdsIn, drawingIdsNearLine, planInsertion, removeEmbed } from "../src/storage/markdown";
import { isAllowedHost, isAllowedPeer } from "../src/connection/net";
import { DeviceStore } from "../src/connection/device-store";
import { mkdtempSync } from "fs";
import os from "os";
import path from "path";

const fill = (a: Uint8Array) => {
  a.set(randomBytes(a.length));
  return a;
};
const s = (id: string, t: number, color: Stroke["color"] = "auto"): Stroke => ({ id, t, color, width: 2, pen: true, pts: [0, 0, 0.5, 10, 10, 0.6, 20, 5, 0.4] });

describe("drawing model", () => {
  it("generates valid unique ids", () => {
    const ids = new Set(Array.from({ length: 500 }, () => newDrawingId(fill)));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id).toMatch(/^ink_[a-z0-9]{10}$/);
  });

  it("applies ops idempotently and keeps paint order by creation time", () => {
    const d = emptyDrawing("ink_abcdef", 100, 100, "blank", false);
    applyOps(d, [{ op: "add", strokes: [s("bbbb", 2), s("aaaa", 1)] }]);
    applyOps(d, [{ op: "add", strokes: [s("aaaa", 1)] }]); // duplicate add
    expect(d.strokes.map((x) => x.id)).toEqual(["aaaa", "bbbb"]);
    applyOps(d, [{ op: "remove", ids: ["aaaa", "zzzz"] }]);
    applyOps(d, [{ op: "add", strokes: [s("aaaa", 1)] }]); // undo of erase restores z-order
    expect(d.strokes.map((x) => x.id)).toEqual(["aaaa", "bbbb"]);
  });

  it("rejects hostile or broken input", () => {
    expect(() => validateStroke({ ...s("aaaa", 1), pts: [1, 2] })).toThrow();
    expect(() => validateStroke({ ...s("aaaa", 1), pts: [1, NaN, 0.5] })).toThrow();
    expect(() => validateStroke({ ...s("aaaa", 1), width: 1e9 })).toThrow();
    expect(() => validateStroke({ ...s("aaaa", 1), color: "url(javascript:x)" })).toThrow();
    expect(() => validateDrawing({ ...emptyDrawing("ink_abcdef", 1, 1, "blank", false), id: "ink_../../x" })).toThrow();
    expect(() => validateDrawing({ ...emptyDrawing("ink_abcdef", 1, 1, "blank", false), strokes: [s("aaaa", 1), s("aaaa", 2)] })).toThrow(/duplicate/);
    expect(() => parseClientMessage(JSON.stringify({ v: 99, type: "HEARTBEAT" }))).toThrow(/version/);
    expect(() => parseClientMessage(JSON.stringify({ v: 1, type: "AUTH", deviceId: "dev_x", token: "t" }))).toThrow();
  });
});

describe("SVG rendering", () => {
  it("renders strokes, auto ink for light and dark, and nothing executable", () => {
    const d = emptyDrawing("ink_abcdef", 1180, 800, "grid", false);
    d.strokes = [s("aaaa", 1), s("bbbb", 2, "#dc2626")];
    const svg = renderSvg(d, { exportWidth: 680 });
    expect(svg).toMatch(/^<\?xml/);
    expect(svg).toContain('class="a"');
    expect(svg).toContain("prefers-color-scheme:dark");
    expect(svg).toContain('fill="#dc2626"');
    expect(svg).not.toMatch(/<script|on\w+=|href=/i);
    expect(svg).not.toContain("pattern"); // grid not exported by default
    const w = Number(svg.match(/width="(\d+)"/)![1]);
    expect(w).toBeLessThan(40); // small sketch stays small: scale = 680/1180
  });

  it("includes the grid when asked, and a placeholder when empty", () => {
    const d = emptyDrawing("ink_abcdef", 1180, 800, "grid", true);
    expect(renderSvg(d, { exportWidth: 680, placeholder: "draw <now>" })).toContain("draw &#60;now&#62;");
    d.strokes = [s("aaaa", 1)];
    expect(renderSvg(d, { exportWidth: 680 })).toContain('<pattern id="g"');
  });

  it("flags every saved picture with its drawing id, so it stays editable after a rename", () => {
    const d = emptyDrawing("ink_abcdef", 1180, 800, "grid", false);
    expect(drawingIdInSvg(renderSvg(d, { exportWidth: 680, placeholder: "x" }))).toBe("ink_abcdef"); // placeholder
    d.strokes = [s("aaaa", 1)];
    const svg = renderSvg(d, { exportWidth: 680 });
    expect(svg).toMatch(/<svg xmlns="http:\/\/www.w3.org\/2000\/svg" data-inkbridge-id="ink_abcdef" /);
    expect(drawingIdInSvg(svg)).toBe("ink_abcdef");
    // pictures saved by 0.3 and earlier: only the comment
    expect(drawingIdInSvg('<?xml version="1.0"?>\n<!-- InkBridge drawing ink_oldold123 rev 4. Editable source: ink_oldold123.json -->\n<svg xmlns="http://www.w3.org/2000/svg">')).toBe("ink_oldold123");
    // not ours, or a malformed id
    expect(drawingIdInSvg('<svg xmlns="http://www.w3.org/2000/svg" width="10"><path d="M0 0"/></svg>')).toBeNull();
    expect(drawingIdInSvg('<svg data-inkbridge-id="ink_NOPE!">')).toBeNull();
    expect(drawingIdInSvg(" ".repeat(2000) + '<svg data-inkbridge-id="ink_abcdef">')).toBeNull(); // only the head is read
  });

  it("produces a path for a single dot", () => {
    expect(strokePath({ ...s("aaaa", 1), pts: [5, 5, 0.5] })).toMatch(/^M/);
  });
});

describe("markdown anchors", () => {
  const note = "# T\n\ntext\n![[Attachments/InkBridge/ink_a83f2k9x1q.svg]]\nmore\n![x](att/ink_bbbbbbbbbb.svg)\n";
  it("finds drawing ids, nearest first", () => {
    expect(drawingIdsIn(note)).toEqual(["ink_a83f2k9x1q", "ink_bbbbbbbbbb"]);
    expect(drawingIdsNearLine(note.split("\n"), 4)).toEqual(["ink_a83f2k9x1q", "ink_bbbbbbbbbb"]);
    expect(drawingIdsNearLine(note.split("\n"), 5)[0]).toBe("ink_bbbbbbbbbb");
  });
  it("removes only the right embed", () => {
    const r = removeEmbed(note, "ink_a83f2k9x1q");
    expect(r.removed).toBe(true);
    expect(r.text).toBe("# T\n\ntext\nmore\n![x](att/ink_bbbbbbbbbb.svg)\n");
    expect(removeEmbed(r.text, "ink_bbbbbbbbbb").text).toBe("# T\n\ntext\nmore\n");
    expect(removeEmbed("a ![[ink_cccccccccc.svg]] b", "ink_cccccccccc").text).toBe("a  b");
  });
  it("reads the drawing id from a picture's file name or path", () => {
    expect(drawingIdInName("Attachments/InkBridge/ink_a83f2k9x1q.svg")).toBe("ink_a83f2k9x1q");
    expect(drawingIdInName("ink_a83f2k9x1q.svg|300")).toBe("ink_a83f2k9x1q");
    expect(drawingIdInName("C:\\vault\\InkBridge\\ink_a83f2k9x1q.svg?1735600000")).toBe("ink_a83f2k9x1q");
    expect(drawingIdInName("my circuit.svg")).toBeNull();
    expect(drawingIdInName("notink_a83f2k9x1q.svg")).toBeNull();
    expect(drawingIdInName("ink_a83f2k9x1q.png")).toBeNull();
  });
  it("plans insertion on its own line", () => {
    expect(planInsertion("", "![[x.svg]]")).toEqual({ atLineEnd: false, text: "![[x.svg]]\n" });
    expect(planInsertion("some text", "![[x.svg]]")).toEqual({ atLineEnd: true, text: "\n![[x.svg]]\n" });
  });
});

describe("network guards", () => {
  it("allows only local-network peers", () => {
    for (const ok of ["127.0.0.1", "::1", "192.168.1.20", "10.0.0.12", "172.20.1.1", "100.64.0.10", "::ffff:192.168.1.5", "fe80::1", "fd12::1"]) expect(isAllowedPeer(ok)).toBe(true);
    for (const bad of ["8.8.8.8", "::ffff:1.2.3.4", "2001:4860::1", undefined]) expect(isAllowedPeer(bad)).toBe(false);
  });
  it("allows only IP, localhost, .local or the configured TLS name as Host", () => {
    expect(isAllowedHost("192.168.1.50:8765", "")).toBe(true);
    expect(isAllowedHost("[fe80::1]:8765", "")).toBe(true);
    expect(isAllowedHost("pc.local:8765", "")).toBe(true);
    expect(isAllowedHost("evil.com:8765", "")).toBe(false);
    expect(isAllowedHost("ink.example.com:8765", "ink.example.com")).toBe(true);
    expect(isAllowedHost(undefined, "")).toBe(false);
  });
});

describe("device store shared by two Obsidian processes", () => {
  const twoStores = async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "inkbridge-store-"));
    const a = new DeviceStore(dir), b = new DeviceStore(dir);
    await a.load(); await b.load();
    return { a, b };
  };

  it("a lastSeen update never drops a device paired by the other process", async () => {
    const { a, b } = await twoStores();
    const mine = await a.add("Mine");
    const theirs = await b.add("Theirs"); // a's in-memory copy does not know this one
    await a.touch(mine.device.id);
    expect((await a.verify(theirs.device.id, theirs.token)).ok).toBe(true);
    expect((await b.verify(mine.device.id, mine.token)).ok).toBe(true);
  });

  it("a lastSeen update never brings back a device revoked by the other process", async () => {
    const { a, b } = await twoStores();
    const dev = await a.add("Tablet");
    await b.load();
    expect(await b.revoke(dev.device.id)).toBe(true);
    await a.touch(dev.device.id); // a still has it in memory, with lastSeen 0
    expect((await b.verify(dev.device.id, dev.token)).ok).toBe(false);
    expect((await a.verify(dev.device.id, dev.token)).ok).toBe(false);
  });
});
