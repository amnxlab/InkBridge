// Phase 0 proof of concept: the real InkBridge server + session manager, without Obsidian,
// writing into a disposable vault folder. Use it to test the iPad on its own:
//   npm run poc            (then open the printed address on the iPad)
// Keys: p = open pairing, a = approve pending, n = new drawing, e = edit last, f = finish,
//       c = cancel, s = status, q = quit.   Flags: --auto-approve --auto-start --port N --vault DIR
import * as path from "path";
import * as os from "os";
import { promises as fs } from "fs";
import { DeviceStore } from "../src/connection/device-store";
import { InkServer, type Asset } from "../src/connection/server";
import { lanAddresses } from "../src/connection/net";
import { SessionManager } from "../src/sessions/manager";
import { emptyDrawing } from "../shared/drawing";
import { PROTOCOL_VERSION } from "../shared/protocol";
import { WindowsInkRecognizer } from "../src/recognition/windows-ink";
import { makeRecognizeHandler } from "../src/recognition/handler";
import { FsHost } from "../tests/fs-host";
import { insertMathBlock } from "../src/storage/markdown";
import { makeMathHandler } from "../src/math/handler";
import { loadRecognizer, makeTypesetter } from "../src/math/core";

// The plugin calls window.setTimeout & co. (Obsidian always has a window); this dev server runs in plain Node.
(globalThis as unknown as { window?: typeof globalThis }).window ??= globalThis;

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
const flag = (k: string) => process.argv.includes(k);

async function main() {
  const root = path.resolve(arg("--vault") ?? ".test-vault");
  const port = Number(arg("--port") ?? 8765);
  const note = arg("--note") ?? "Notes/sample_note.md";
  await fs.mkdir(path.join(root, path.dirname(note)), { recursive: true });
  await fs.writeFile(path.join(root, note), "## D Flip-Flop Timing\n\nThe output updates on the active clock edge.\n\n", { flag: "wx" }).catch(() => undefined);

  const assets: Record<string, Asset> = {};
  const dir = path.resolve("dist/companion");
  const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webmanifest": "application/manifest+json", ".ttf": "font/ttf" };
  for (const e of await fs.readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!e.isFile()) continue;
    const full = path.join(e.parentPath, e.name);
    assets["/" + path.relative(dir, full).split(path.sep).join("/")] = { type: types[path.extname(e.name)] ?? "application/octet-stream", body: await fs.readFile(full) };
  }
  const recognizer = WindowsInkRecognizer.supported() ? new WindowsInkRecognizer((m) => console.log(m)) : null;
  const recognize = makeRecognizeHandler(() => recognizer, (m) => console.log(m));

  // Maths: typesetting always works; recognition needs the model files (--math-model <folder> with
  // encoder_model.onnx, decoder_model.onnx and tokenizer.json). Without them a request answers
  // "setup", the same as the plugin before its one-time download.
  const typeset = makeTypesetter();
  const modelDir = arg("--math-model");
  let readMath: ((strokes: number[][]) => Promise<string>) | null = null;
  if (modelDir) {
    const buf = async (f: string) => new Uint8Array(await fs.readFile(f)).buffer;
    readMath = await loadRecognizer({
      wasm: await buf(path.resolve("node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm")),
      encoder: await buf(path.join(modelDir, "encoder_model.onnx")),
      decoder: await buf(path.join(modelDir, "decoder_model.onnx")),
      tokenizer: await fs.readFile(path.join(modelDir, "tokenizer.json"), "utf8"),
    });
    console.log("maths model loaded");
  }
  const math = makeMathHandler({
    render: async (tex) => typeset(tex),
    recognize: async (strokes) => typeset(await readMath!(strokes)),
    modelState: async () => (readMath ? "ready" : "missing"),
    enabled: () => true,
    progress: () => 0,
    startDownload: () => console.log("maths: the plugin would download the model now (run with --math-model <dir>)"),
    log: (m) => console.log(m),
  });

  const host = new FsHost(root);
  const store = new DeviceStore(arg("--store") ?? path.join(os.homedir(), ".inkbridge"));
  const manager = new SessionManager(host, { autosaveMs: 5000 });
  let lastId: string | null = null;
  const log = (m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`);

  const startNew = async () => {
    const id = host.newDrawingId();
    const doc = emptyDrawing(id, 1180, 820, "grid", false);
    await host.saveSvg(id, host.renderSvg(doc, "InkBridge — draw on your iPad"));
    await fs.appendFile(path.join(root, note), `![[InkBridge/${id}.svg]]\n\n`);
    lastId = id;
    await manager.startNew(doc, { name: path.basename(note), path: note });
    log(`new drawing ${id} → ${note}`);
  };

  const server: InkServer = new InkServer({
    port, assets, store,
    hooks: {
      welcome: (c) => ({ v: PROTOCOL_VERSION, type: "WELCOME", vault: arg("--vault-name") ?? "PoC vault", deviceName: c.deviceName ?? "", note: { name: path.basename(note), path: note }, session: manager.info, secure: false, defaults: { penWidth: 2.5, penColor: "auto", background: "grid", exportGrid: false }, features: { recognize: !!recognizer, math: true } }),
      onAuthenticated: (c) => {
        log(`device connected: ${c.deviceName} from ${c.remote}`);
        if (flag("--auto-start") && !manager.active) void startNew();
      },
      onMessage: (c, m) => {
        if (m.type === "RECOGNIZE") {
          log(`RECOGNIZE ${m.strokes.length} strokes`);
          return recognize(c, m);
        }
        if (m.type === "RECOGNIZE_MATH" || m.type === "RENDER_MATH") {
          log(m.type);
          return math(c, m);
        }
        if (m.type === "INSERT_MATH") {
          const s = manager.info;
          const reply = (ok: boolean, message: string) => c.send({ v: PROTOCOL_VERSION, type: "MATH_INSERTED", ok, message });
          if (!s || s.sessionId !== m.sessionId || !s.note) return reply(false, "No open drawing to add it under.");
          const file = path.join(root, s.note.path);
          return fs.readFile(file, "utf8").then(async (text) => {
            const r = insertMathBlock(text, s.drawingId, m.tex);
            await fs.writeFile(file, r.text);
            log(`INSERT_MATH → ${s.note!.path}`);
            reply(true, r.underDrawing ? `Added under the drawing in ${s.note!.name}` : `Added at the end of ${s.note!.name}`);
          });
        }
        if (m.type === "DRAWING_REQUEST") {
          log("DRAWING_REQUEST");
          // Same rule as the plugin: refuse while ink is open, else start at the note.
          return manager.settled().then(async () => {
            if (manager.active && !manager.disposable) {
              c.send({ v: PROTOCOL_VERSION, type: "SESSION_ERROR", code: "start_failed", message: "A drawing is already open. Finish it first." });
              return;
            }
            if (manager.active) await manager.cancel();
            await startNew();
          });
        }
        if (m.type === "STROKE_BATCH") log(`STROKE_BATCH seq=${m.seq} ops=${m.ops.map((o) => o.op === "add" ? `add(${o.strokes.map((s) => s.pts.length / 3 + "pts" + (s.pen ? ",pen p=" + s.pts[2] : "")).join(",")})` : `remove(${o.ids.length})`).join(" ")}`);
        else log(`${m.type}${"seq" in m ? " seq=" + m.seq : ""}`);
        return manager.handleMessage(c, m);
      },
      onClosed: (c) => { log(`device disconnected: ${c.deviceName}`); manager.clientClosed(c); },
      onPairingChanged: () => {
        for (const p of server.pendingPairs()) {
          if (flag("--auto-approve")) void server.approvePair(p.requestId).then(() => log(`auto-approved ${p.deviceName}`));
          else log(`PAIR REQUEST from ${p.deviceName} (${p.remote}) code ${p.code} — press "a" to approve`);
        }
      },
      canRelease: () => manager.disposable,
      onReleased: () => log("released port"),
      log,
    },
  });
  manager.attach(server);
  manager.on((e) => log(`session: ${e.state}${e.session ? ` (${e.session.doc.strokes.length} strokes, seq ${e.session.seq})` : ""}`));
  const restored = await manager.restoreDraft(true); // same as the plugin on startup
  if (restored) log(`restored unfinished drawing ${restored.drawingId} (seq ${restored.seq})`);
  await server.start();
  server.openPairing(60 * 60_000);
  console.log(`\nInkBridge PoC server — vault: ${root}`);
  for (const a of lanAddresses()) console.log(`  open on the iPad:  http://${a.address}:${server.port}   (${a.iface})`);
  console.log(`  local:             http://localhost:${server.port}\n  keys: p pair · a approve · n new · e edit · f finish · c cancel · s status · q quit\n`);

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", async (d: string) => {
    for (const k of d.trim().split(/\s+/)) {
      try {
        if (k === "p") { server.openPairing(10 * 60_000); log("pairing open for 10 min"); }
        else if (k === "a") for (const p of server.pendingPairs()) { await server.approvePair(p.requestId); log(`approved ${p.deviceName}`); }
        else if (k === "n") await startNew();
        else if (k === "e" && lastId) { const doc = await host.loadDrawing(lastId); if (doc) await manager.startEdit(doc, { name: path.basename(note), path: note }); }
        else if (k === "f") await manager.finishFromObsidian();
        else if (k === "c") await manager.cancel();
        else if (k === "s") log(JSON.stringify({ clients: server.clients().map((c) => c.deviceName), session: manager.info && { ...manager.info, doc: `${manager.info.doc.strokes.length} strokes` } }));
        else if (k === "q") { await manager.flush(); await server.stop(); process.exit(0); }
      } catch (e) { log("error: " + (e as Error).message); }
    }
  });
}

main().catch((e) => { console.error(e); process.exit(1); });
