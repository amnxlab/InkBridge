# Implementation status (2026-12-31, 0.4.3)

Legend: **✅ Verified** = exercised by an automated test that passed on this machine · **🟡 Implemented, not verified** · **⬜ Not done**.
"Real Obsidian" = Obsidian 1.16.2 (Windows installer), run as an isolated instance on a disposable vault. "Simulated iPad" = a Node WebSocket client, or the real companion page in headless Edge with synthetic `pointerType:"pen"` events.

> **Real iPad, first use (2026-12-31):** the author paired a real iPad over Tailscale and drew with a Pencil: 27 pen strokes plus 8 lines from the line tool, synced live and saved with Finish (rev 1). That drawing is the one in the README. Every pen stroke recorded the same pressure (0.12), so pressure sensitivity on real hardware is **not** confirmed: the stylus may have no pressure sensor (Apple Pencil USB-C, Logitech Crayon) or Safari may report a constant value. Palm rejection, latency, Home Screen persistence and interruptions are still unverified until [MANUAL_IPAD_TESTS.md](MANUAL_IPAD_TESTS.md) is done.

## Test results (final run)

| Suite | Command | Result |
|---|---|---|
| Unit + integration (real server and session manager, temp vault, fake iPad, real Windows recognizer, symbol library, maths) | `npm test` (with `INKBRIDGE_MATH_MODEL` set to a folder with the model, for the real-recognition test) | **122 / 122 passed** (121 + 1 skipped without the model folder) |
| Type check | `npm run typecheck` | clean |
| Obsidian plugin lint (eslint-plugin-obsidianmd), plugin code | | 0 errors, 2 warnings (2 older `document` uses in live-preview, which watches the main window on purpose) |
| Companion in headless Edge ↔ PoC server | `npm run e2e:companion` (with and without `INKBRIDGE_MATH_MODEL`) | **87 / 87 passed** both ways |
| Real Obsidian end to end (0.4.3 build, real model download) | `npm run e2e:obsidian` | **63 / 63 passed** |

## 0.4.0 (part 2): handwriting to maths, Select redesign, sticky notes in the library; Type tool removed

| Item | Status |
|---|---|
| Typesetting LaTeX → outline path (MathJax in a worker in real Obsidian; in Node for tests): fractions, integrals, matrices, Greek; bad LaTeX → `invalid` with the reason | ✅ unit tests + real Obsidian e2e (≈ 0.1 s incl. worker start) + companion e2e |
| Outline path is numbers and `M L Q C Z` only; `math` stroke validation rejects anything else; SVG draws it as one transformed `<path>` | ✅ unit tests + saved-SVG check in e2e |
| Model download: starts by itself after install (progress notice, no question), off switch in Settings, ∑ restarts it if files are missing (only those are fetched), SHA-256 check, `.part` clean-up, cancel, remove; `install.ps1` downloads the same pinned files (cache in `%LOCALAPPDATA%\InkBridge\math-model`) | ✅ real Obsidian e2e with the **real download** · ✅ `install.ps1` run for real (134 MB, 16 s, hashes checked) · ✅ unit test: installer and plugin pin the same URLs, sizes and hashes · ✅ unit tests (fake fetch: progress, hash mismatch leaves nothing, no second download, remove) · 🟡 cancel mid-download only in code |
| Recognition (pix2text-mfr 1.5, ONNX Runtime Web, 1 thread) inside Obsidian's worker | ✅ real Obsidian e2e: `\frac{dy}{dx}` and `x^{2}+y^{2}=r^{2}` read exactly from synthetic handwriting, ≈ 2 s each |
| Accuracy on synthetic handwriting (8 formulas: powers, fractions, integral with limits, Greek, root, derivative, indices) | ✅ 7 / 8 exact in the unit test (the miss: a lone `c` read as `C`) · ⬜ **real Apple Pencil handwriting not measured** |
| ∑ tool on the iPad page: circle → LaTeX → keys insert at the caret → live preview → Replace (at the ink's height) → double-tap to edit → Update keeps place and size | ✅ companion e2e (real recognition through the PoC server, and the "setup" answer without the model) · 🟡 on the iPad |
| Add to note: `$$` block under the drawing's embed, after earlier blocks, through the open editor before it is saved | ✅ unit tests + real Obsidian e2e + companion e2e |
| Add to note moves the equation: the circled ink leaves the drawing (Undo brings it back); an empty new drawing adds no picture at Finish and the `$$` block stays; an emptied saved drawing is removed only after the iPad asks | ✅ unit test + real Obsidian e2e + companion e2e; the iPad question checked once in real Obsidian with the iPad page (probe, not in a suite) |
| Embed deleted from the note while drawing: the iPad pauses (banner, no ink, undo off), Obsidian refuses ink, the picture isn't rewritten; undo in the note resumes; Finish while paused keeps it unplaced and the iPad says so | ✅ unit test + real Obsidian e2e (real editor delete + undo) + a real-Obsidian probe with the iPad page (3/3, screenshots portrait and landscape); not tried on an iPad |
| Vault on a network drive (no Recycle Bin): an empty drawing that is moved, finished or cancelled leaves no file and raises no trash error; drawings with ink still follow *Deleted files* | ✅ unit tests (which way each file is deleted) + a real-Obsidian probe with the vault on a UNC path (reproduced the error before the fix, 3/3 after); not in a suite |
| Select frame: corner resize, side stretch (ink), note widen keeping the other edge, round handle turns (quarter turn exact), one undo per drag | ✅ unit tests (transform/stretch) + companion e2e (resize, widen, turn, undo) |
| Select: Shift+tap toggles, Cmd+A, double-tap edits text / notes / equations, bar contents by selection (note colours, turn, edit label) | ✅ companion e2e · 🟡 cursor shapes and the hover outline only checked by eye |
| Sticky notes: Notes shelf (6 colours), place, write, recolour from the bar, widen (text wraps), move, edit | ✅ companion e2e + unit tests (wrap, card size, validation) · 🟡 dragging a note tile only through the shared library code |
| Type tool removed; older text and notes still render and edit; saved settings with the Type tool open on Select | ✅ companion e2e |
| Library: IEC/ANSI switch hidden on Notes and Templates; the placing hint closes when the item is placed | ✅ by eye in e2e screenshots |

## 0.4.0 (part 1): engineering diagrams

| Item | Status |
|---|---|
| Library integrity: 629 symbols, unique ids, sizes and every port on the 8-unit grid, no duplicate port names, every category and group filled | ✅ unit tests |
| Search (every word must match, exact names first), IEC/ANSI filter | ✅ unit tests + e2e |
| Sidebar: opens from ⋯, 10 shelves (with Notes), groups, the page moves over on wide screens | ✅ e2e (1180 px) · 🟡 portrait / Split View overlay only checked by eye in code |
| Place by tap-tile-then-tap-page and by dragging a tile; grid snap; automatic designators | ✅ e2e (mouse and synthetic pen) · 🟡 on the iPad (Pencil, finger drag from the sidebar) |
| Wire tool: snap to pins, orthogonal routing, ties to both pins | ✅ e2e + router unit tests |
| Wires follow moved, rotated and flipped parts; one undo step | ✅ unit tests (followWires/rewire) + e2e (move, rotate) |
| Label… (designator + value), Rotate, Flip | ✅ e2e (label, rotate) · 🟡 Flip only in unit tests |
| 15 templates: each validates, wires orthogonal and tied, parts on the grid; renumbering against parts in use; one undo | ✅ unit tests + e2e |
| SVG export: symbols as transformed paths, labels as escaped `<text>`, junction dots, arrowheads; unknown symbol → placeholder box | ✅ unit tests + e2e (saved file) |
| Light and dark: tiles, sidebar and symbols follow the theme | ✅ e2e screenshots in both schemes (`docs/screenshots/11-diagram.png`, `12-diagram-light.png`) |

## 0.3.0: type, select, sticky notes, start from the iPad (Type tool removed in 0.4)

| Item | Status |
|---|---|
| Type tool | removed in 0.4 (its texts and notes still render and edit) |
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
| **Edit on iPad** button when hovering a saved drawing (Live Preview and Reading view) opens it on the iPad; *Source missing* when the JSON is gone; setting to turn it off | ✅ real Obsidian e2e (real mouse hover + click, both views) · 🟡 *Source missing* and the setting only in code · 🟡 on the real iPad/PC |
| Saved SVG flagged with `data-inkbridge-id`; a renamed picture is recognised by its flag (or the comment in older SVGs), renamed back after a question, then opened | ✅ unit tests (flag, old comment, not-ours) + real Obsidian e2e (rename → button → question → name back → opens; files unchanged after cancel) |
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

- ⬜ **Real iPad + Apple Pencil testing**: the whole manual checklist, including the 0.4 diagram section (B4).
- 🟡 Diagram tools on a real iPad: placing with the Pencil, dragging from the sidebar with a finger, wire snapping at iPad zoom levels.
- ⬜ macOS testing (code is platform-neutral; the installer is PowerShell).
- 🟡 Settings tab and status panel: written, but not exercised by automated tests.
- 🟡 Plain HTTP is not encrypted by default (documented). HTTPS needs a certificate the iPad trusts.
