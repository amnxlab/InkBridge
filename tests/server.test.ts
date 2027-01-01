import { afterEach, describe, expect, it } from "vitest";
import { promises as fs } from "fs";
import * as path from "path";
import { InkServer, requestRelease } from "../src/connection/server";
import { pairDevice, prepareNewDrawing, sleep, startStack, stroke, TestClient, V, type Stack } from "./helpers";

const stacks: Stack[] = [];
const clients: TestClient[] = [];
async function stack(o?: Parameters<typeof startStack>[0]) {
  const s = await startStack(o);
  stacks.push(s);
  return s;
}
async function client(s: Stack, dev: { deviceId: string; token: string }) {
  const c = await TestClient.authed(s.port, dev);
  clients.push(c);
  return c;
}
afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  for (const s of stacks.splice(0)) await s.close();
});

describe("pairing", () => {
  it("refuses pairing requests while the pairing window is closed", async () => {
    const s = await stack();
    const r = await fetch(s.base + "/api/pair", { method: "POST", body: JSON.stringify({ type: "PAIR_REQUEST", v: V, deviceName: "x" }) });
    expect(r.status).toBe(403);
    expect(((await r.json()) as { reason: string }).reason).toBe("closed");
  });

  it("issues the token once, only to the requester, after approval in Obsidian", async () => {
    const s = await stack();
    s.server.openPairing();
    const r = await fetch(s.base + "/api/pair", { method: "POST", body: JSON.stringify({ type: "PAIR_REQUEST", v: V, deviceName: "iPad <b>Pro</b>" }) });
    const p = (await r.json()) as { requestId: string; pollSecret: string; code: string };
    expect(p.code).toMatch(/^\d{6}$/);
    expect(s.server.pendingPairs()[0].deviceName).toBe("iPad bPro/b"); // markup stripped
    const poll = (secret: string) => fetch(`${s.base}/api/pair/status?id=${p.requestId}`, { headers: { "X-InkBridge-Poll": secret } }).then((x) => x.json() as Promise<{ type: string; token?: string }>);
    expect((await poll(p.pollSecret)).type).toBe("PAIR_PENDING");
    expect((await poll("wrong-secret")).type).toBe("PAIR_REJECTED");
    await s.server.approvePair(p.requestId);
    const ok = await poll(p.pollSecret);
    expect(ok.type).toBe("PAIR_APPROVED");
    expect(ok.token!.length).toBeGreaterThanOrEqual(43);
    expect((await poll(p.pollSecret)).type).toBe("PAIR_REJECTED"); // handed out once
    const stored = await fs.readFile(path.join(s.root, ".inkbridge-home", "devices.json"), "utf8");
    expect(stored).not.toContain(ok.token!); // only the hash is stored
  });

  it("reports rejection", async () => {
    const s = await stack();
    s.server.openPairing();
    const p = (await (await fetch(s.base + "/api/pair", { method: "POST", body: JSON.stringify({ type: "PAIR_REQUEST", v: V, deviceName: "x" }) })).json()) as { requestId: string; pollSecret: string };
    s.server.rejectPair(p.requestId);
    const st = (await (await fetch(`${s.base}/api/pair/status?id=${p.requestId}`, { headers: { "X-InkBridge-Poll": p.pollSecret } })).json()) as { type: string; reason: string };
    expect(st).toEqual({ type: "PAIR_REJECTED", reason: "rejected" });
  });

  it("refuses cross-origin pairing requests", async () => {
    const s = await stack();
    s.server.openPairing();
    const r = await fetch(s.base + "/api/pair", { method: "POST", headers: { Origin: "https://evil.example" }, body: JSON.stringify({ type: "PAIR_REQUEST", v: V, deviceName: "x" }) });
    expect(r.status).toBe(403);
  });
});

describe("authentication and input validation", () => {
  it("welcomes a paired device and rejects bad or unknown credentials", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const good = await client(s, dev);
    expect(good.closed).toBeNull();

    const bad = await TestClient.connect(s.port);
    bad.send({ type: "AUTH", deviceId: dev.deviceId, token: "A".repeat(43) });
    expect((await bad.next("AUTH_FAILED")).reason).toBe("bad_token");
    expect(await bad.waitClosed()).toBe(4001);

    const unknown = await TestClient.connect(s.port);
    unknown.send({ type: "AUTH", deviceId: "dev_aaaaaaaaaaaaaaaa", token: dev.token });
    expect((await unknown.next("AUTH_FAILED")).reason).toBe("revoked");
  });

  it("closes connections that never authenticate", async () => {
    const s = await stack({ authTimeoutMs: 200 });
    const c = await TestClient.connect(s.port);
    expect((await c.next("AUTH_FAILED")).reason).toBe("timeout");
    await c.waitClosed();
  });

  it("requires AUTH before anything else", async () => {
    const s = await stack();
    const c = await TestClient.connect(s.port);
    c.send({ type: "DRAWING_CANCEL", sessionId: "ses_aaaaaaaaaaaa" });
    expect((await c.next("AUTH_FAILED")).reason).toBe("protocol");
  });

  it("rejects malformed payloads without crashing", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    c.sendRaw("{not json");
    expect((await c.next("SESSION_ERROR")).code).toBe("bad_message");
    c.send({ type: "STROKE_BATCH", sessionId: "ses_aaaaaaaaaaaa", seq: 1, ops: [{ op: "add", strokes: [{ id: "../../etc", t: 1, color: "auto", width: 2, pts: [1, 2, 0.5] }] }] });
    expect((await c.next("SESSION_ERROR")).message).toMatch(/stroke id/);
    c.send({ type: "STROKE_BATCH", sessionId: "ses_aaaaaaaaaaaa", seq: 1, ops: [{ op: "add", strokes: [{ id: "abcd", t: 1, color: "red;}<script>", width: 2, pts: [1, 2, 0.5] }] }] });
    expect((await c.next("SESSION_ERROR")).message).toMatch(/color/);
    c.send({ type: "DRAWING_SAVE", sessionId: "ses_aaaaaaaaaaaa", seq: 1, doc: { format: "inkbridge", v: 1, id: "../x", rev: 0 } });
    expect((await c.next("SESSION_ERROR")).message).toMatch(/drawing id|strokes/);
    c.send({ type: "HEARTBEAT", t: 5 });
    expect((await c.next("HEARTBEAT")).t).toBe(5);
  });

  it("blocks DNS-rebinding Host headers and foreign WebSocket origins", async () => {
    const s = await stack();
    const http = await import("http");
    const status = await new Promise<number>((res) => {
      http.get({ host: "127.0.0.1", port: s.port, path: "/", headers: { Host: "attacker.example:8765" } }, (r) => res(r.statusCode!)).end();
    });
    expect(status).toBe(403);
    await expect(TestClient.connect(s.port, "https://evil.example")).rejects.toThrow();
    expect((await fetch(s.base + "/")).status).toBe(200);
  });
});

describe("drawing sessions", () => {
  it("draws, acknowledges in order, handles duplicates and gaps, and commits JSON + SVG", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "Notes/sample_note.md");
    await s.manager.startNew(doc, { name: "sample_note.md", path: "Notes/sample_note.md" });
    const start = await c.next("DRAWING_START");
    const sid = start.session.sessionId;
    expect(start.session.note?.name).toBe("sample_note.md");
    c.send({ type: "DRAWING_STARTED", sessionId: sid });
    const a = stroke(), b = stroke(40, 40);
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [a] }] });
    expect((await c.next("DRAWING_ACK")).seq).toBe(1);
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [a] }] }); // duplicate
    expect((await c.next("DRAWING_ACK")).seq).toBe(1);
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 3, ops: [{ op: "add", strokes: [b] }] }); // gap
    expect((await c.next("DRAWING_RESYNC")).seq).toBe(1);
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 2, ops: [{ op: "add", strokes: [b] }] });
    expect((await c.next("DRAWING_ACK")).seq).toBe(2);
    await sleep(30);
    expect(s.host.previews.get(doc.id)).toContain("<path"); // live preview rendered
    expect(s.manager.info!.state).toBe("drawing");

    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 2, doc: { ...s.manager.info!.doc } });
    const saved = await c.next("DRAWING_SAVED");
    expect(saved).toMatchObject({ committed: true, rev: 1, drawingId: doc.id });
    expect((await c.next("DRAWING_ENDED")).reason).toBe("finished");
    const json = JSON.parse(await fs.readFile(path.join(s.root, "InkBridge", doc.id + ".json"), "utf8"));
    expect(json.strokes).toHaveLength(2);
    expect(json.rev).toBe(1);
    const svg = await fs.readFile(path.join(s.root, "InkBridge", doc.id + ".svg"), "utf8");
    expect(svg).toContain("<svg");
    expect(svg).not.toContain("placeholder");
    expect(s.host.previews.get(doc.id)).toBeNull(); // live preview handed back to the file
    const note = await fs.readFile(path.join(s.root, "Notes/sample_note.md"), "utf8");
    expect(note.match(new RegExp(doc.id, "g"))).toHaveLength(1); // no duplicate insertion
    expect(s.manager.active).toBe(false);
  });

  it("re-opens a drawing for editing and updates the same files", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    const first = stroke(), second = stroke(50, 50);
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 1, doc: { ...doc, strokes: [first, second] } });
    expect((await c.next("DRAWING_SAVED")).rev).toBe(1);
    await c.next("DRAWING_ENDED");

    c.inbox = [];
    const loaded = await s.host.loadDrawing(doc.id);
    await s.manager.startEdit(loaded!, { name: "n.md", path: "n.md" });
    const open = await c.next("DRAWING_OPEN");
    expect(open.session.mode).toBe("edit");
    expect(open.session.doc.strokes.map((x) => x.id)).toEqual([first.id, second.id]);
    const sid2 = open.session.sessionId;
    c.send({ type: "DRAWING_LOADED", sessionId: sid2 });
    const third = stroke(90, 10);
    c.send({ type: "STROKE_BATCH", sessionId: sid2, seq: 1, ops: [{ op: "remove", ids: [first.id] }, { op: "add", strokes: [third] }] });
    await c.next("DRAWING_ACK");
    c.send({ type: "DRAWING_FINISH", sessionId: sid2, seq: 1, doc: s.manager.info!.doc });
    expect((await c.next("DRAWING_SAVED")).rev).toBe(2);
    const files = await fs.readdir(path.join(s.root, "InkBridge"));
    expect(files.sort()).toEqual([doc.id + ".json", doc.id + ".svg"]);
    const json = JSON.parse(await fs.readFile(path.join(s.root, "InkBridge", doc.id + ".json"), "utf8"));
    expect(json.strokes.map((x: { id: string }) => x.id)).toEqual([second.id, third.id]);
  });

  it("survives a Wi-Fi drop: disconnected state, then resume with the iPad's newer snapshot", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "DRAWING_STARTED", sessionId: sid });
    const a = stroke();
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [a] }] });
    await c.next("DRAWING_ACK");
    c.ws.terminate(); // Wi-Fi gone
    await sleep(100);
    expect(s.manager.info!.state).toBe("disconnected");

    // Meanwhile the iPad kept drawing offline (seq 2, 3 never reached Obsidian).
    const b = stroke(30, 30), d = stroke(60, 60);
    const c2 = await client(s, dev);
    c2.send({ type: "DRAWING_RESUME", sessionId: sid, seq: 3, doc: { ...doc, strokes: [a, b, d] } });
    expect((await c2.next("DRAWING_ACK")).seq).toBe(3);
    expect(s.manager.info!.doc.strokes).toHaveLength(3);
    expect(s.manager.info!.state).toBe("drawing");
    c2.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 3, doc: s.manager.info!.doc });
    expect((await c2.next("DRAWING_SAVED")).committed).toBe(true);
  });

  it("recovers an interrupted session after Obsidian restarts", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    const a = stroke();
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [a] }] });
    await c.next("DRAWING_ACK");
    await s.manager.flush(); // plugin unload / periodic autosave
    expect(await fs.readFile(path.join(s.root, "InkBridge", doc.id + ".svg"), "utf8")).toContain("<path"); // pending render in vault
    c.close();
    await s.close();
    stacks.pop();

    const s2 = await stack({ root: s.root });
    const restored = await s2.manager.restoreDraft(true);
    expect(restored).toMatchObject({ sessionId: sid, state: "recovering", seq: 1 });
    const c2 = await client(s2, dev);
    const b = stroke(20, 20);
    c2.send({ type: "DRAWING_RESUME", sessionId: sid, seq: 2, doc: { ...doc, strokes: [a, b] } });
    await c2.next("DRAWING_ACK");
    c2.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 2, doc: s2.manager.info!.doc });
    expect((await c2.next("DRAWING_SAVED")).committed).toBe(true);
    expect(await s2.host.loadDraft()).toBeNull();
  });

  it("ignores a draft copied in from another vault (plugin folder copied mid-drawing)", async () => {
    const s = await stack();
    const c = await client(s, await pairDevice(s));
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [stroke()] }] });
    await c.next("DRAWING_ACK");
    await s.manager.flush();
    const draft = (await s.host.loadDraft()) as { vault?: string } | null;
    expect(draft?.vault).toBe(path.resolve(s.root));
    const other = await stack(); // a different vault
    await other.host.saveDraft(draft);
    expect(await other.manager.restoreDraft(true)).toBeNull();
    expect(await other.host.loadDraft()).toBeNull();
    expect(other.host.unplaced).toHaveLength(0); // nothing of the first vault leaks into this one
    expect(await s.host.loadDraft()).not.toBeNull(); // the original vault keeps its own draft
  });

  it("saves ink from an iPad whose session Obsidian lost, without overwriting committed work", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    // Case 1: placeholder exists in a note -> finished in place.
    const doc = await prepareNewDrawing(s, "n.md");
    c.send({ type: "DRAWING_RESUME", sessionId: "ses_lostlostlost", seq: 4, doc: { ...doc, strokes: [stroke()] } });
    expect((await c.next("DRAWING_ENDED")).reason).toBe("recovered");
    expect((await s.host.loadDrawing(doc.id))!.strokes).toHaveLength(1);
    expect(s.host.unplaced).toHaveLength(0);
    // Case 2: the same drawing again with different ink -> saved as a copy, original kept.
    c.send({ type: "DRAWING_RESUME", sessionId: "ses_lostlostlost", seq: 5, doc: { ...doc, strokes: [stroke(), stroke()] } });
    await c.next("DRAWING_ENDED");
    expect((await s.host.loadDrawing(doc.id))!.strokes).toHaveLength(1);
    expect(s.host.unplaced).toHaveLength(1);
    expect((await s.host.loadDrawing(s.host.unplaced[0].id))!.strokes).toHaveLength(2);
  });

  it("keeps the drawing and asks for a new place when the anchor was deleted", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    await fs.writeFile(path.join(s.root, "n.md"), "user deleted the embed\n");
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 1, doc: { ...doc, strokes: [stroke()] } });
    await c.next("DRAWING_SAVED");
    expect(s.host.unplaced).toEqual([{ id: doc.id, reason: "anchor missing" }]);
    expect(s.host.notices.join()).toMatch(/Insert unplaced drawing/);
    expect(await s.host.loadDrawing(doc.id)).not.toBeNull();
  });

  it("preserves both versions on an edit conflict", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    const committed = { ...doc, rev: 1, strokes: [stroke()] };
    await s.host.saveDrawing(committed, s.host.renderSvg(committed));
    await s.manager.startEdit(committed, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_OPEN")).session.sessionId;
    // Another writer commits rev 2 meanwhile.
    const theirs = { ...committed, rev: 2, strokes: [stroke(), stroke()] };
    await s.host.saveDrawing(theirs, s.host.renderSvg(theirs));
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 1, doc: { ...committed, strokes: [stroke(), stroke(), stroke()] } });
    const saved = await c.next("DRAWING_SAVED");
    expect(saved.drawingId).not.toBe(doc.id);
    expect((await s.host.loadDrawing(doc.id))!.strokes).toHaveLength(2); // theirs intact
    expect((await s.host.loadDrawing(saved.drawingId))!.strokes).toHaveLength(3); // ours kept
  });

  it("reports a failed write, keeps the session and the draft, and succeeds on retry", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    s.host.failWrites = true;
    const ink = { ...doc, strokes: [stroke()] };
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 1, doc: ink });
    expect((await c.next("SESSION_ERROR")).code).toBe("save_failed");
    expect(s.manager.info!.state).toBe("error");
    expect(await s.host.loadDraft()).not.toBeNull();
    s.host.failWrites = false;
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 1, doc: ink });
    expect((await c.next("DRAWING_SAVED")).committed).toBe(true);
  });

  it("cancelling a new drawing removes its embed and files", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "DRAWING_CANCEL", sessionId: sid });
    expect((await c.next("DRAWING_ENDED")).reason).toBe("cancelled");
    expect(await fs.readFile(path.join(s.root, "n.md"), "utf8")).not.toContain(doc.id);
    expect(await s.host.findFile(doc.id + ".svg")).toBeNull();
    // nothing drawn: only InkBridge's placeholder, deleted outright (no trash, which fails on network drives)
    expect(s.host.deletes).toEqual([[doc.id, true]]);

    // with ink, a cancelled drawing goes through the user's "Deleted files" setting
    const d2 = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(d2, { name: "n.md", path: "n.md" });
    const sid2 = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "STROKE_BATCH", sessionId: sid2, seq: 1, ops: [{ op: "add", strokes: [stroke()] }] });
    await c.next("DRAWING_ACK");
    c.send({ type: "DRAWING_CANCEL", sessionId: sid2 });
    await c.next("DRAWING_ENDED");
    expect(s.host.deletes.at(-1)).toEqual([d2.id, false]);
  });

  it("an empty drawing at Finish: a new one adds no picture (the note keeps its $$ block); an edited one leaves the note only when the iPad asked", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    // Add to note put the equation under the embed, then took the ink out of the drawing
    const notePath = path.join(s.root, "n.md");
    const withEmbed = await fs.readFile(notePath, "utf8");
    const line = withEmbed.split("\n").find((l) => l.includes(doc.id))!;
    await fs.writeFile(notePath, withEmbed.replace(line, () => line + "\n\n$$\n\\omega=2\\pi f\n$$"));
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 0, doc: { ...doc, strokes: [] } });
    const ended = await c.next("DRAWING_ENDED");
    expect(ended.reason).toBe("cancelled");
    expect(ended.detail).toMatch(/no picture/);
    const note = await fs.readFile(notePath, "utf8");
    expect(note).not.toContain(doc.id);
    expect(note).toContain("$$\n\\omega=2\\pi f\n$$");
    expect(await s.host.findFile(doc.id + ".svg")).toBeNull();
    expect(s.host.deletes).toEqual([[doc.id, true]]);

    // A saved drawing emptied while editing: kept (as before) unless the iPad says removeEmpty
    const d2 = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(d2, { name: "n.md", path: "n.md" });
    const sid2 = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "DRAWING_FINISH", sessionId: sid2, seq: 1, doc: { ...d2, strokes: [stroke()] } });
    expect((await c.next("DRAWING_SAVED")).rev).toBe(1);
    await c.next("DRAWING_ENDED");
    await s.manager.startEdit((await s.host.loadDrawing(d2.id))!, { name: "n.md", path: "n.md" });
    const e1 = (await c.next("DRAWING_OPEN")).session.sessionId;
    c.send({ type: "DRAWING_FINISH", sessionId: e1, seq: 1, doc: { ...s.manager.info!.doc, strokes: [] } });
    expect((await c.next("DRAWING_SAVED")).rev).toBe(2);
    await c.next("DRAWING_ENDED");
    expect(await fs.readFile(notePath, "utf8")).toContain(d2.id);
    await s.manager.startEdit((await s.host.loadDrawing(d2.id))!, { name: "n.md", path: "n.md" });
    const e2 = (await c.next("DRAWING_OPEN")).session.sessionId;
    c.send({ type: "DRAWING_FINISH", sessionId: e2, seq: 1, doc: { ...s.manager.info!.doc, strokes: [] }, removeEmpty: true });
    const gone = await c.next("DRAWING_ENDED");
    expect(gone.reason).toBe("cancelled");
    expect(gone.detail).toMatch(/removed from the note/);
    expect(await fs.readFile(notePath, "utf8")).not.toContain(d2.id);
    expect(await s.host.findFile(d2.id + ".svg")).toBeNull();
    expect(await s.host.findFile(d2.id + ".json")).toBeNull();
    expect(s.host.deletes.at(-1)).toEqual([d2.id, false]); // saved work: through the trash setting
    expect(s.manager.active).toBe(false);
  });

  it("pauses the iPad when the drawing's embed is deleted from the note, refuses ink until it is back, and says where a finished drawing went", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "DRAWING_STARTED", sessionId: sid });
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [stroke()] }] });
    await c.next("DRAWING_ACK");
    await s.manager.checkAnchor();
    expect(c.inbox.some((m) => m.type === "DRAWING_DETACHED")).toBe(false); // still in the note: nothing said

    // the user deletes the embed line in the note
    const notePath = path.join(s.root, "n.md");
    const withEmbed = await fs.readFile(notePath, "utf8");
    await fs.writeFile(notePath, withEmbed.split("\n").filter((l) => !l.includes(doc.id)).join("\n"));
    await fs.rm(path.join(s.root, "InkBridge", doc.id + ".svg")); // and the picture
    await s.manager.checkAnchor();
    expect((await c.next("DRAWING_DETACHED")).detached).toBe(true);
    expect(s.manager.info!.detached).toBe(true);

    // ink is refused (and the iPad is told again), nothing is applied, the picture is not written back
    c.send({ type: "STROKE_BATCH", sessionId: sid, seq: 2, ops: [{ op: "add", strokes: [stroke(40, 40)] }] });
    expect((await c.next("SESSION_ERROR")).code).toBe("detached");
    expect((await c.next("DRAWING_DETACHED")).detached).toBe(true);
    c.send({ type: "DRAWING_SAVE", sessionId: sid, seq: 2, doc: { ...s.manager.info!.doc, strokes: [stroke(), stroke(40, 40)] } });
    expect((await c.next("SESSION_ERROR")).code).toBe("detached");
    expect((await c.next("DRAWING_DETACHED")).detached).toBe(true);
    expect(s.manager.info!.doc.strokes).toHaveLength(1);
    await s.manager.flush();
    expect(await s.host.findFile(doc.id + ".svg")).toBeNull();

    // undo in the note: the embed is back, the iPad resumes and its snapshot is taken
    await fs.writeFile(notePath, withEmbed);
    await s.manager.checkAnchor();
    expect((await c.next("DRAWING_DETACHED")).detached).toBe(false);
    expect(await s.host.findFile(doc.id + ".svg")).not.toBeNull(); // the picture is written again
    c.send({ type: "DRAWING_SAVE", sessionId: sid, seq: 2, doc: { ...s.manager.info!.doc, strokes: [...s.manager.info!.doc.strokes, stroke(40, 40)] } });
    await c.next("DRAWING_ACK");
    expect(s.manager.info!.doc.strokes).toHaveLength(2);

    // taken out again and finished anyway: saved, listed as unplaced, and the iPad is told it is in no note
    await fs.writeFile(notePath, withEmbed.split("\n").filter((l) => !l.includes(doc.id)).join("\n"));
    await s.manager.checkAnchor();
    await c.next("DRAWING_DETACHED");
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 2, doc: s.manager.info!.doc });
    const ended = await c.next("DRAWING_ENDED");
    expect(ended.reason).toBe("finished");
    expect(ended.detail).toMatch(/not in a note/);
    expect(s.host.unplaced.map((u) => u.id)).toContain(doc.id);
  });

  it("follows a note rename and handles several drawings in one note", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    const d1 = await prepareNewDrawing(s, "a.md");
    await s.manager.startNew(d1, { name: "a.md", path: "a.md" });
    const sid = (await c.next("DRAWING_START")).session.sessionId;
    await fs.rename(path.join(s.root, "a.md"), path.join(s.root, "b.md"));
    s.manager.noteRenamed("a.md", "b.md", "b.md");
    expect((await c.next("SESSION_STATE")).note?.path).toBe("b.md");
    c.send({ type: "DRAWING_FINISH", sessionId: sid, seq: 1, doc: { ...d1, strokes: [stroke()] } });
    await c.next("DRAWING_ENDED");
    expect(s.host.unplaced).toHaveLength(0);

    const d2 = await prepareNewDrawing(s, "b.md");
    await s.manager.startNew(d2, { name: "b.md", path: "b.md" });
    const sid2 = (await c.next("DRAWING_START")).session.sessionId;
    c.send({ type: "DRAWING_FINISH", sessionId: sid2, seq: 1, doc: { ...d2, strokes: [stroke(), stroke()] } });
    await c.next("DRAWING_ENDED");
    const note = await fs.readFile(path.join(s.root, "b.md"), "utf8");
    expect(note).toContain(d1.id);
    expect(note).toContain(d2.id);
    expect((await s.host.loadDrawing(d1.id))!.strokes).toHaveLength(1);
    expect((await s.host.loadDrawing(d2.id))!.strokes).toHaveLength(2);
  });

  it("refuses ops from a second device while the owner is connected", async () => {
    const s = await stack();
    const c1 = await client(s, await pairDevice(s, "one"));
    const c2 = await client(s, await pairDevice(s, "two"));
    const doc = await prepareNewDrawing(s, "n.md");
    await s.manager.startNew(doc, { name: "n.md", path: "n.md" });
    const sid = (await c1.next("DRAWING_START")).session.sessionId;
    c1.send({ type: "DRAWING_STARTED", sessionId: sid });
    await c1.next("SESSION_STATE");
    c2.send({ type: "STROKE_BATCH", sessionId: sid, seq: 1, ops: [{ op: "add", strokes: [stroke()] }] });
    expect((await c2.next("SESSION_ERROR")).code).toBe("not_owner");
  });
});

describe("device and server lifecycle", () => {
  it("revoking a device disconnects it and blocks reconnection", async () => {
    const s = await stack();
    const dev = await pairDevice(s);
    const c = await client(s, dev);
    await s.store.revoke(dev.deviceId);
    s.server.disconnectDevice(dev.deviceId, true);
    await c.next("DEVICE_REVOKED");
    expect(await c.waitClosed()).toBe(4003);
    const again = await TestClient.connect(s.port);
    again.send({ type: "AUTH", ...dev });
    expect((await again.next("AUTH_FAILED")).reason).toBe("revoked");
  });

  it("a device paired in one vault is trusted by another vault on the same PC", async () => {
    const a = await stack();
    const dev = await pairDevice(a);
    const b = await stack({ storeDir: path.join(a.root, ".inkbridge-home") });
    const c = await client(b, dev);
    expect(c.closed).toBeNull();
  });

  it("reports a port conflict", async () => {
    const a = await stack();
    const b = new InkServer({ port: a.port, host: "127.0.0.1", assets: {}, store: a.store, hooks: {} as never });
    await expect(b.start()).rejects.toMatchObject({ code: "EADDRINUSE" });
  });

  it("hands the port to another vault only when no drawing is in progress", async () => {
    let busy = true;
    const a = await stack({ canRelease: () => !busy });
    const secret = await a.store.localSecret();
    expect(await requestRelease(a.port, "x".repeat(43), false)).toBe("none"); // wrong secret -> 403
    expect(await requestRelease(a.port, secret, false)).toBe("refused");
    busy = false;
    expect(await requestRelease(a.port, secret, false)).toBe("released");
    await sleep(200);
    expect(a.server.running).toBe(false);
    expect(a.releasedCount.n).toBe(1);
    const b = await stack({ port: a.port, storeDir: path.join(a.root, ".inkbridge-home") });
    expect(b.port).toBe(a.port);
  });

  it("stopping the server closes every connection", async () => {
    const s = await stack();
    const c = await client(s, await pairDevice(s));
    await s.server.stop();
    await c.waitClosed();
    expect(s.server.running).toBe(false);
  });
});
