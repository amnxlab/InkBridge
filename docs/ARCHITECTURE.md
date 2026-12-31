# InkBridge architecture

## Components

```
InkBridge/
├── shared/                  used by both sides
│   ├── drawing.ts           drawing format, ids, validation, stroke ops
│   ├── render.ts            perfect-freehand outlines → SVG path / Path2D; SVG exporter
│   ├── text.ts fonts.ts     humanised text layout (opentype.js), bundled font registry
│   └── protocol.ts          typed messages + validators for untrusted input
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
│   ├── settings/  ui/       settings tab, pairing/status/confirm/pick modals
│   └── generated/assets.ts  the companion, inlined at build time
├── companion/               iPad web app (served by the plugin)
│   ├── index.html app.css sw.js
│   └── src/ main.ts · canvas/board.ts · connection/{client,store}.ts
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
- Unknown kinds are rejected by validation.
- SVG export: the viewBox is cropped to the ink with a 12-unit margin. Scale = `exportWidth / width`, so a full-width drawing is 680 px wide in the note, and a small sketch stays small.
- *Auto* ink uses a CSS class with a `prefers-color-scheme` rule inside the SVG. In Obsidian it follows the theme (verified by pixel sampling in both themes).

## Multiple vaults

- The trust store is per computer, so one pairing works everywhere.
- The port is shared. The vault where you run Start writing or Pair asks the current owner to release it, through a loopback-only endpoint with a per-computer secret. The owner refuses while it has unsaved ink.
- At startup, a vault never steals the port.

## Build

`scripts/build.mjs` does three things:

1. Bundles the companion (esbuild, iife, Safari 15 target) and renders the PNG icons with no image tools.
2. Inlines everything as base64 in `src/generated/assets.ts`.
3. Bundles the plugin to a single CommonJS `dist/main.js` (about 1 MiB, including `ws`, `perfect-freehand`, `opentype.js` and the four fonts, which the plugin uses for the SVG and also serves to the iPad at `/fonts/`).
