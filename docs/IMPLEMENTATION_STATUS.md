# Implementation status (2026-12-31, 0.3.0)

Legend: **✅ Verified** = exercised by an automated test that passed on this machine · **🟡 Implemented, not verified** · **⬜ Not done**.
"Real Obsidian" = Obsidian 1.16.2 (Windows installer), run as an isolated instance on a disposable vault. "Simulated iPad" = a Node WebSocket client, or the real companion page in headless Edge with synthetic `pointerType:"pen"` events.

> **Real iPad, first use (2026-12-31):** the author paired a real iPad over Tailscale and drew with a Pencil: 27 pen strokes plus 8 lines from the line tool, synced live and saved with Finish (rev 1). That drawing is the one in the README. Every pen stroke recorded the same pressure (0.12), so pressure sensitivity on real hardware is **not** confirmed: the stylus may have no pressure sensor (Apple Pencil USB-C, Logitech Crayon) or Safari may report a constant value. Palm rejection, latency, Home Screen persistence and interruptions are still unverified until [MANUAL_IPAD_TESTS.md](MANUAL_IPAD_TESTS.md) is done.

## Test results (final run)

| Suite | Command | Result |
|---|---|---|
| Unit + integration (real server and session manager, temp vault, fake iPad, real Windows recognizer) | `npm test` | **65 / 65 passed** |
| Type check | `npm run typecheck` | clean |
| Companion in headless Edge ↔ PoC server | `npm run e2e:companion` | **51 / 51 passed** |
| Real Obsidian end to end (0.3.0 build) | `npm run e2e:obsidian` | **39 / 39 passed** |

## 0.3.0: type, select, sticky notes, start from the iPad

| Item | Status |
|---|---|
| Type tool: tap (Pencil or finger) opens a text box with keyboard focus; fonts, size, Sticky note; Done / Escape | ✅ e2e (tap, typed text, font + size + note saved, finger tap, Escape adds nothing) · 🟡 on the iPad (keyboard, Scribble) |
| Edit a text by tapping it; emptying it removes it | ✅ e2e (edit replaces, no duplicate) · 🟡 removal by emptying only in code |
| Sticky notes in the saved SVG (card behind glyph outlines) | ✅ unit test + e2e SVG check |
| Select: lasso / tap pick, move, corner resize, duplicate, recolour, delete, Cmd+A | ✅ e2e for each · 🟡 on the iPad |
| Move/resize maths (anchor, width and text size scale within limits) | ✅ unit tests |
| New drawing here (iPad → DRAWING_REQUEST → insert at the cursor); refused while ink is open | ✅ real Obsidian e2e + companion e2e |
| Finish and start the next drawing | ✅ companion e2e |
| Right-click menu item and ribbon button in Obsidian | ✅ real Obsidian e2e |
| Toolbar fit with the two new tools, all 10 iPad sizes | ✅ e2e |

## 0.2.0: tools and handwriting → text

| Item | Status |
|---|---|
| 16-colour palette, custom colour, 4 recent colours, per-tool colour and thickness | ✅ e2e (palette pick, recent row, slider) · 🟡 on the iPad |
| Thickness slider 0.5–24 + presets + preview | ✅ e2e (stroke width saved) |
| Highlighter (translucent, flat, exported with `fill-opacity`) | ✅ e2e + SVG unit test |
| Shapes: line, arrow, rectangle, ellipse | ✅ arrow driven in e2e; geometry unit-tested |
| Lasso → recognition → text panel → Apply (one undo step) | ✅ e2e with the **real Windows recognizer** reading a synthetic "hi" · 🟡 real handwriting on the iPad |
| Alternatives, font choice, size, edit existing text | ✅ alternatives + font + undo in e2e · 🟡 editing by tap only in code |
| Humanised layout (per-letter seeded variation), 4 OFL fonts, SVG glyph outlines | ✅ unit tests (deterministic, differs from plain layout, all fonts load, escaped fallback) |
| RECOGNIZE protocol: validation, limits, busy/failed/unavailable, refused before AUTH | ✅ integration tests |
| Draft copied in with the plugin folder from another vault is ignored | ✅ integration test |
| Toolbar fits without scrolling on every iPad size (744–1366 px, portrait and landscape) | ✅ e2e checks all 10 sizes; nothing cut off, Aa shown, note name readable · 🟡 on the device |
| Recognition on macOS | ⬜ Windows only; the tool is hidden elsewhere |

Last run details: `docs/e2e-last-run.json`, `docs/e2e-obsidian-last-run.json`. Screenshots: `docs/screenshots/`.

## Fixed after the first build

- **Trust store lost updates between Obsidian processes** (security). Updating a device's
  *last seen* time wrote the device list from memory without re-reading the file, so a second
  Obsidian process could drop a device paired elsewhere or **bring back a revoked one**. Every
  change is now read-modify-write; two unit tests reproduce both cases and fail on the old code.
  The Obsidian e2e now also runs with its own home folder, so it never touches the real trust store.

## Phase 0: technical validation

| Item | Status | Evidence |
|---|---|---|
| Local server reachable over the network | ✅ (loopback/LAN address on this PC) · ✅ a real iPad paired and connected over Tailscale · 🟡 over plain Wi-Fi | Plugin listens on `0.0.0.0`; addresses listed |
| Canvas + pen input | ✅ simulated (Edge, pen events with pressure) · ✅ real iPad + Pencil draws and syncs · 🟡 pressure (constant 0.12 recorded on the device) | e2e:companion; author's drawing |
| Stroke transmission | ✅ | 7 strokes → 7 acknowledged batches; pressure values arrive |
| Reconnect | ✅ | Wi-Fi drop simulated in the page; Obsidian restart, both graceful and hard kill |
| Latency | 🟡 | Strokes render locally, before the network; only finished strokes are sent. Real latency needs the iPad. |
| Preflight findings | ✅ documented | [PREFLIGHT.md](PREFLIGHT.md) |

## Phase 1: plugin foundation

| Item | Status |
|---|---|
| Installable desktop plugin (`isDesktopOnly`), single `main.js` | ✅ installs via script; loads in real Obsidian |
| Installer for **any vault** (`install.ps1` / `install.cmd`), `-UpdateAll`, safe hotkey assignment | ✅ ran on the test vault; conflict detection tested |
| Server lifecycle: autostart, enable/disable, stop on unload | ✅ (disable → port freed; enable → back) |
| Settings tab (connection, drawing, storage) | 🟡 renders in code; not driven by tests |
| Pairing with approval + matching code | ✅ real dialog: approve → token; dialog closes itself |
| Paired-device persistence across restarts and vaults | ✅ restart (real Obsidian); second vault (integration test) |
| Revoke / disconnect | ✅ revoked device disconnected and refused |
| Commands + Command Palette | ✅ all 8 registered; Start writing / Edit / Pair exercised |
| Hotkey Ctrl+Alt+I | ✅ real key event triggers Start writing (installer binding) |
| Connection status panel, status-bar indicator | 🟡 status bar seen in screenshots; panel not driven by tests |

## Phase 2: drawing and note integration

| Item | Status |
|---|---|
| Follow mode (iPad shows the active note) | ✅ |
| Pinned mode (switching notes doesn't redirect the drawing) | ✅ |
| Embed inserted on its own line at the cursor, cursor moved below | ✅ |
| Placeholder SVG exists before the embed | ✅ |
| Live preview in the note while drawing, without rewriting the note | ✅ blob image in Live Preview; note text unchanged during drawing |
| `ink_<id>.json` (editable) + `ink_<id>.svg` (render) | ✅ |
| SVG renders in Live Preview and Reading view | ✅ |
| Light and dark themes (auto ink) | ✅ pixel-sampled: ink brightness 192 on dark, 76 on light |
| Edit drawing restores strokes; updates the same block (rev 2), no duplicates | ✅ |
| Note rename while drawing | ✅ session path follows; no unplaced drawing |
| Multiple drawings in one note; typing around blocks while drawing | ✅ |
| Displays without the plugin | 🟡 standard SVG + standard embed (by construction; not tested with the plugin disabled) |

## Phase 3: reliability

| Item | Status |
|---|---|
| Ordered batches, duplicate and gap handling (ACK / RESYNC) | ✅ |
| Reconnect with exponential backoff + heartbeat | ✅ reconnect · 🟡 half-open detection (25 s silence) not forced in tests |
| Autosave draft (pending) vs. committed revision | ✅ |
| Wi-Fi drop: offline strokes kept and synced | ✅ (page-level simulation, 2 offline strokes) |
| Crash mid-drawing → draft restored → iPad resumes → no loss | ✅ real Obsidian, hard kill |
| Ink from an unknown/lost session saved, never dropped | ✅ |
| Edit conflict preserves both versions | ✅ (integration) |
| Deleted anchor → kept as unplaced; never re-inserted elsewhere | ✅ real Obsidian |
| Failed write → error state, draft kept, retry succeeds | ✅ (integration, simulated disk failure) |
| Cancel removes the embed and files of a new drawing | ✅ (integration) |
| Port conflict reported; vault-to-vault hand-off (refused while drawing) | ✅ (integration) |
| Input validation (malformed JSON, bad ids, colours, sizes), DNS rebinding, foreign origins, auth timeout | ✅ |
| Optional HTTPS/WSS | ✅ server side with a self-signed test certificate · 🟡 from a real iPad |

## Phase 4: usability

| Item | Status |
|---|---|
| Landscape-first iPad UI, compact toolbar | ✅ 10 iPad sizes in e2e · ✅ fits on a real iPad in landscape (author's screenshot) |
| Pen, eraser, undo/redo, clear (confirm), 3 widths, 4 colours, grid, zoom/pan, Finish | ✅ pen/eraser/undo/redo/finish driven in e2e · 🟡 clear, colours, pinch zoom by hand |
| Palm rejection / finger modes | 🟡 implemented (Pencil-only default, touches ignored while the pen is down) |
| Home Screen app (manifest, icons, standalone) | 🟡 files served; install not tested on iOS |
| User guide, setup, security, troubleshooting, manual checklist | ✅ written |

## Not done / known gaps

- ⬜ **Real iPad + Apple Pencil testing**: the whole manual checklist.
- ⬜ macOS testing (code is platform-neutral; the installer is PowerShell).
- 🟡 Settings tab and status panel: written, but not exercised by automated tests.
- 🟡 Plain HTTP is not encrypted by default (documented). HTTPS needs a certificate the iPad trusts.
