# InkBridge architecture

## Components

```
InkBridge/
├── shared/                  used by both sides
│   ├── drawing.ts           drawing format, ids, validation, stroke ops
│   ├── render.ts            perfect-freehand outlines → SVG path / Path2D; SVG exporter
│   ├── text.ts fonts.ts     humanised text layout (opentype.js), bundled font registry
│   ├── protocol.ts          typed messages + validators for untrusted input
│   ├── math/                raster.ts (strokes → 384² model input), latex.ts (token decoding, LaTeX tidy),
│   │                        outline.ts (MathJax SVG → one validated M/L/Q/C/Z path in em units)
│   └── symbols/             diagram library: symbol definitions per category, search, templates,
│                            geometry (placement matrix, ports, labels, wire router), wiring, drawing data
├── assets/fonts/            4 OFL handwriting fonts (Latin subset) + licences
├── src/                     Obsidian plugin (desktop only)
│   ├── main.ts              plugin: settings, commands, server lifecycle, insertion, follow mode
│   ├── connection/
│   │   ├── server.ts        HTTP(S) + WebSocket server, pairing, auth, heartbeat, vault hand-off
│   │   ├── device-store.ts  per-computer trusted devices (token hashes), local hand-off secret
│   │   └── net.ts           LAN addresses, peer filter, Host (DNS-rebinding) check
│   ├── sessions/
│   │   ├── manager.ts       session state machine, ordering, autosave, commit, recovery, conflicts
│   │   └── host.ts          interface between the manager and the vault (Obsidian-free)
│   ├── storage/
│   │   ├── obsidian-host.ts host implementation on the Vault API
│   │   └── markdown.ts      anchor search, embed insertion/removal (pure functions)
│   ├── rendering/live-preview.ts   blob-URL swap of embedded images during a session
│   ├── recognition/         Windows handwriting recognizer (PowerShell child process) + RECOGNIZE handler
│   ├── math/                core.ts (MathJax + ONNX Runtime Web, no messaging), worker.ts (the Web Worker),
│   │                        engine.ts (worker lifecycle, queue, timeouts), model.ts (pinned download + hashes),
│   │                        handler.ts (RECOGNIZE_MATH / RENDER_MATH)
│   ├── settings/  ui/       settings tab, pairing/status/confirm/pick modals, the “Edit on iPad” button over saved drawings
│   └── generated/           assets.ts (the companion, base64) and math-worker.ts (the worker bundle as text), built
├── companion/               iPad web app (served by the plugin)
│   ├── index.html app.css sw.js
│   └── src/ main.ts · canvas/board.ts · connection/{client,store}.ts · ui/{library,math-sheet,ink}.ts
├── scripts/                 build, icons, PoC server, installer
└── tests/                   vitest (unit + integration), e2e (browser, real Obsidian)
```

The session manager and server don't import `obsidian`. They run under Node with a folder-based host (`tests/fs-host.ts`), so the integration tests and the PoC server exercise the same code the plugin runs.

## Transport

- Pairing uses JSON over HTTP: `POST /api/pair` → `{requestId, pollSecret, code}`; then `GET /api/pair/status?id=` with the `X-InkBridge-Poll` header.
- Everything else runs over one WebSocket at `/ws`. The first message must be `AUTH {deviceId, token}`; the server answers `WELCOME {vault, note, session, defaults}`.
- Heartbeat: the client sends `HEARTBEAT` every 10 s and drops the socket after 25 s without traffic. The server pings every 5 s and terminates after 35 s of silence.
- Reconnect: exponential backoff 0.5 → 15 s with jitter. It reconnects immediately on `visibilitychange`, `pageshow` and `online`.

Messages (protocol v1; all carry `v` and `type`):

| Direction | Message | Notes |
|---|---|---|
| iPad → PC | `AUTH`, `HEARTBEAT` | |
| | `DRAWING_STARTED` / `DRAWING_LOADED` | claims the session (new / edit) |
| | `STROKE_BATCH {sessionId, seq, ops}` | one per finished stroke, erase gesture, undo or redo |
| | `DRAWING_SAVE {seq, doc}` | full snapshot (first stroke, resync, export-grid change) |
| | `DRAWING_RESUME {seq, doc}` | after reconnecting, with the iPad's full local copy |
| | `DRAWING_FINISH {seq, doc}` | commit |
| | `DRAWING_CANCEL` | |
| | `RECOGNIZE {requestId, strokes}` | numbers only: `[x, y, x, y, …]` per stroke; one at a time per device |
| PC → iPad | `WELCOME`, `AUTH_FAILED`, `HEARTBEAT`, `DEVICE_REVOKED` | |
| | `ACTIVE_NOTE_CHANGED` | follow mode |
| | `DRAWING_START` / `DRAWING_OPEN {session}` | new / edit (includes strokes) |
| | `DRAWING_ACK {seq}`, `DRAWING_RESYNC {seq}` | ordering |
| | `DRAWING_SAVED {committed, rev}` | `committed:false` = autosaved draft |
| | `DRAWING_ENDED {reason}`, `SESSION_STATE`, `SESSION_ERROR` | |
| | `RECOGNIZED {requestId, ok, lines \| reason}` | lines → words → up to 6 candidates; `reason` = unavailable, busy or failed |

Maths (0.4): iPad → PC `RECOGNIZE_MATH {requestId, strokes}` (numbers only, same limits as `RECOGNIZE`), `RENDER_MATH {requestId, tex}` (typed LaTeX, ≤ 1000 characters) and `INSERT_MATH {sessionId, tex}`; PC → iPad `MATH {requestId, ok, tex, d, w, h | reason, message}` (reason = setup, declined, busy, failed or invalid) and `MATH_INSERTED {ok, message}`. `WELCOME.features.math` shows the ∑ tool. Like `RECOGNIZE`, these are not session messages; the equation only becomes part of the drawing when the iPad sends the `math` stroke in a `STROKE_BATCH`.

`WELCOME.features.recognize` tells the iPad whether to show the handwriting → text tool. Recognition is not part of a drawing session: the session manager ignores it, and the result only becomes ink when the iPad sends the text stroke in an ordinary `STROKE_BATCH`.

`PAIR_REQUEST/APPROVED/REJECTED` are the HTTP bodies. `DEVICE_CONNECTED/DISCONNECTED` and `DRAWING_PREVIEW` are plugin-internal events (status bar, live preview); they never go over the wire.

## Ordering and duplicates

Each stroke op gets the next per-session `seq` on the iPad and goes into an outbox until it is acknowledged.

- `seq == last + 1` → applied, then `ACK`.
- `seq <= last` → a duplicate: re-`ACK`, not applied again.
- `seq > last + 1` → a gap: `RESYNC`, and the iPad sends a full snapshot.

Ops are idempotent (add by id, remove by id), and strokes are painted in creation-time order, so undoing an erase restores the original z-order.

On reconnect the iPad always sends `DRAWING_RESUME` with its full copy:

- iPad `seq` ≥ Obsidian `seq` → Obsidian adopts the iPad's copy.
- iPad behind (it lost local data) → Obsidian resends its copy and the iPad adopts it.
- Obsidian doesn't know the session at all → the ink is **saved as a recovered drawing**, never dropped (see below).

## Session states

`idle → ready` (Start writing / Edit) `→ drawing` (the iPad claims it) `⇄ disconnected` (owner gone) `→ saving → completed` (Finish) `→ idle`.
On a write failure: `saving → error`. The session and draft are kept, and Finish can be retried.
After a crash: on startup a draft is found, giving `recovering`, and then `drawing` once the iPad resumes.
One session at a time. Start writing while an empty new session exists moves it; with ink, it refuses.
One device owns the session. Another device can take over only when the owner is disconnected.

## Persistence

| What | Where | When |
|---|---|---|
| Embed in the note (the anchor) | the note, via the editor | once, at Start writing (and removed on cancel) |
| Placeholder SVG | drawings folder | at Start writing, *before* the embed, so it never renders as missing |
| Draft (pending) | `.obsidian/plugins/inkbridge/drafts/session.json`, tagged with a hash of the vault's folder | every autosave interval (default 5 s) when changed, and on unload. A draft tagged for another vault (the plugin folder was copied mid-drawing) is discarded, never restored into this vault. |
| SVG refresh (pending) | `ink_<id>.svg` | with the draft, so the note shows progress even without the live preview |
| Committed source + render | `ink_<id>.json` (`rev` + 1), then `ink_<id>.svg` | on Finish |
| iPad local copy | `localStorage` (`inkbridge.session`) | at most every 400 ms, and on hide |

The JSON is written first: it is the source of truth, and the SVG can always be regenerated from it.

The note is never rewritten while drawing. Live preview swaps the embedded `<img>`'s `src` for a blob URL of the latest render, every ~150 ms after a stroke. A `MutationObserver` re-applies it when Obsidian re-renders the embed, and the image goes back to the vault file when the session ends.

### Anchor

The anchor is the embed `![[…/ink_<id>.svg]]`, written with Obsidian's own link format. The random id is unique, so:

- editing text around it moves it naturally;
- renaming or moving the note doesn't matter (the session tracks the note through `vault.on('rename')`);
- moving the SVG keeps the file name (Obsidian rewrites the path), and the JSON is found by name anywhere in the vault.

On commit, InkBridge checks that some note still embeds the id. It reads open editors first (unsaved text), then the metadata cache, then a full scan. If no note does, the drawing is saved and listed as **unplaced**; it is never placed somewhere else. This was chosen over an HTML-comment marker because it adds nothing to the note and still renders without the plugin.

### Conflicts and recovery

- On commit, if the JSON on disk has a different `rev` than the session started from, our version is saved as a **new id** (unplaced) and theirs is untouched.
- Orphaned ink from the iPad, when Obsidian has no session for it:
  - no committed JSON yet → finished in place (its placeholder embed is usually still in the note);
  - a committed JSON exists with different strokes → saved as a copy;
  - identical → ignored.

## Drawing format (v1)

```jsonc
{ "format": "inkbridge", "v": 1, "id": "ink_mywn4wqqjz", "rev": 2,
  "created": 1798690000000, "modified": 1798690123000,
  "width": 1180, "height": 778,            // iPad canvas size when created (CSS px)
  "bg": "grid", "exportGrid": false,
  "strokes": [ { "id": "k3j…", "t": 1798690001000, "color": "auto" | "#2563eb",
                 "width": 2.5, "pen": true, "pts": [x, y, p, x, y, p, …] } ] }
```

- Coordinates are world units (CSS px at 100 %), and pressure runs 0–1.
- `pen:false` means the pressure is simulated (finger/mouse).
- `kind` (optional, added in 0.2.0; older drawings have none and stay valid):
  - none: pen ink;
  - `"hl"`: highlighter, flat outline, drawn at 35 % opacity;
  - `"shape"`: a polyline (line, arrow, rectangle, ellipse) drawn as a stroked path of `width`;
  - `"text"`: `pts = [x, baselineY, 0]` plus `text`, `font` (`kalam`, `caveat`, `patrick-hand`, `indie-flower`) and `size`. Rendered by laying out glyphs from the bundled font with a per-letter variation seeded from the stroke id, so the same drawing always renders the same way, on the iPad and in the SVG.
  - `"symbol"` (0.4): `pts = [cx, cy, 0]` plus `sym` (`"<category>.<slug>"`, stable forever), and optional `rot` (90/180/270), `flip`, `scale` (0.25–8), `label` and `value` (40 characters, one line). The symbol's outline comes from the library by id; a symbol unknown to the running version is drawn as a box with its id, so newer drawings never break older plugins.
  - `"text"` with `note: true` is a sticky note: optional `fill` (`orange`, `pink`, `purple`, `blue`, `green`; none = yellow) and `nw` (card width, 60–4000; the text wraps to it). Older notes without `nw` size the card to the text.
  - `"math"` (0.4): `pts = [left, top, 0]` plus `text` (the LaTeX, ≤ 1000 characters), `d` (the typeset outline: absolute `M L Q C Z` commands and numbers only, checked by regex, in em units with the origin at the top left), `dim` (`[w, h]` in em) and `size` (world units per em). The SVG draws it as one `<path>` with a `matrix(size 0 0 size left top)` transform, so it needs no fonts or MathJax to display.
  - `"wire"` (0.4): an orthogonal polyline in `pts`, optional `from` / `to` (`{ id, port }`: the symbol and pin it is tied to) and `arrow` (1 end, 2 start, 3 both). Tied ends are re-routed when their symbol moves, turns or flips. Junction dots are computed, not stored.
- Unknown kinds are rejected by validation.
- SVG export: the viewBox is cropped to the ink with a 12-unit margin. Scale = `exportWidth / width`, so a full-width drawing is 680 px wide in the note, and a small sketch stays small.
- *Auto* ink uses a CSS class with a `prefers-color-scheme` rule inside the SVG. In Obsidian it follows the theme (verified by pixel sampling in both themes).

## Handwriting to maths

- **Typesetting** (always available): MathJax 3 (TeX input with the ams, newcommand and boldsymbol packages; SVG output without a font cache) runs in a Web Worker. `outline.ts` flattens the SVG into one path: transforms applied, relative and shorthand commands made absolute, arcs turned into lines, `<rect>`/`<line>` included. Bad LaTeX throws (no red error box) and comes back as `invalid` with MathJax's message.
- **Recognition** (after the download): the iPad sends the circled pen strokes. `raster.ts` draws them dark on white into a 384 × 384 square (letterboxed, ink width 8 % of the median stroke height, 2 × 2 supersampling), the pix2text-mfr encoder runs once, and the decoder runs greedily (up to 256 tokens). The byte-level tokens are decoded and tidied, then typeset as above.
- **Worker:** `scripts/build.mjs` bundles `src/math/worker.ts` (MathJax, the ONNX Runtime Web JavaScript, our code) on its own and embeds it in `main.js` as text. The plugin starts it from a Blob URL as a module worker when maths is first used and stops it after 5 minutes idle. Obsidian's window is not cross-origin isolated, so the runtime uses one thread. Requests time out (typesetting 20 s, recognition 120 s); one recognition at a time per device.
- **Model files** (`model.ts`): encoder, decoder and tokenizer from huggingface.co at a fixed commit, and `ort-wasm-simd-threaded.wasm` from jsDelivr at the exact `onnxruntime-web` version bundled. Each has a pinned size and SHA-256. They are downloaded by the plugin with Obsidian's `requestUrl` (`download.ts`; progress moves once per file, and a cancel drops the file in flight) once, right after it is installed (on the first start with *Handwriting to maths* on, the default), or when ∑ finds them missing; written as `.part`, checked, then renamed; a failure or cancel leaves nothing behind. At start-up only the sizes are checked. The plugin reads the files and hands their bytes to the worker; the worker itself fetches nothing.
- **Add to note** (`INSERT_MATH`): the plugin puts a `$$` block after the drawing's embed (after any `$$` blocks already there), through the open editor if the note is open (the embed may not be saved yet), otherwise with `Vault.process`. Without the embed it goes at the end of the note. `$` is removed from the LaTeX. When the plugin answers `MATH_INSERTED` ok, the iPad removes the circled strokes (one undo step). At Finish, a new drawing with no strokes is discarded (embed and placeholder removed); an edited one is removed only when `DRAWING_FINISH` carries `removeEmpty: true`, which the iPad sends after asking.
- **Detached guard**: while a drawing is open, the plugin re-checks (1.2 s after notes stop changing: `editor-change`, vault `modify`/`delete`/`rename`) that some note still embeds it (`SessionManager.checkAnchor`). If none does, the session is *detached*: `DRAWING_DETACHED {detached: true}` pauses the iPad (board disabled, commits/undo/redo refused, banner), `STROKE_BATCH` and `DRAWING_SAVE` are refused with `SESSION_ERROR detached`, and autosave keeps the draft but does not rewrite the SVG. When the embed is back, `detached: false` resumes the iPad, which sends a full `DRAWING_SAVE` snapshot. `DRAWING_RESUME` and `DRAWING_FINISH` stay allowed, so no ink is lost; a finish while detached is saved as unplaced and `DRAWING_ENDED` carries a detail saying so. `SessionInfo.detached` carries the state across reconnects.
- `scripts/install.ps1` downloads the same pinned files (a unit test keeps the two lists equal) into `%LOCALAPPDATA%\InkBridge\math-model` and copies them into each vault's plugin folder, so a scripted install comes complete.
- The PoC server runs the same `core.ts` in Node, so the browser end-to-end test exercises real typesetting and, with `--math-model`, real recognition.

## Select (companion)

The frame is the union of the picked items' boxes plus 8 px. Handles: four corners (uniform scale about the opposite corner; text sizes, note widths and symbol scale follow), four sides when every picked item is ink, a shape or a highlight (`stretchStrokes`, per axis), left and right for a lone sticky note (its `nw`; the edge on the other side stays put), and a round turn handle when anything picked is ink or a diagram part. Ink turns freely (snapping to 45° within 4°, Shift: 15°); parts and wires turn in quarter turns about the selection and wires re-route; text, notes and equations keep upright and move their middle along the turn. While dragging, only the picked items are re-drawn, from a cached preview; the rest of the page stays in the base layer. Each drag is one undo step.

## Multiple vaults

- The trust store is per computer, so one pairing works everywhere.
- The port is shared. The vault where you run Start writing or Pair asks the current owner to release it, through a loopback-only endpoint with a per-computer secret. The owner refuses while it has unsaved ink.
- At startup, a vault never steals the port.

## Build

`scripts/build.mjs` does four things:

1. Bundles the companion (esbuild, iife, Safari 15 target) and renders the PNG icons with no image tools.
2. Inlines everything as base64 in `src/generated/assets.ts`.
3. Bundles the maths worker (esbuild, ES module, browser) and writes it as a string to `src/generated/math-worker.ts` (about 1.7 MiB, mostly MathJax).
4. Bundles the plugin to a single CommonJS `dist/main.js` (about 3 MiB, including `ws`, `perfect-freehand`, `opentype.js`, the symbol library, the maths worker and the four fonts, which the plugin uses for the SVG and also serves to the iPad at `/fonts/`).
