# README images and demos

Every image and animation in the README is made from the real plugin. Nothing is a mock-up.

## Animated demos (`docs/media/*.gif`)

Made with `npm run demos` (`scripts/demos/`).

| GIF | Recorded from |
|---|---|
| `overview.gif`, `maths.gif` | **Real Obsidian** (an isolated copy with its own profile and a throwaway vault) running the built plugin, plus the real iPad page in headless Edge, paired through the real pairing dialog. Both windows are captured every frame and put side by side. |
| `tools.gif`, `handwriting.gif`, `circuit.gif`, `networks.gif`, `templates.gif`, `select.gif` | The real iPad page in headless Edge, at iPad size (1180 × 820), connected to the plugin's own server code (the PoC host, `scripts/poc-server.ts`). Handwriting to text uses the real Windows recognizer. |

Handwriting to maths in `maths.gif` is read by the real pix2text-mfr model inside Obsidian, and the `$$` blocks are rendered by Obsidian itself.

How they are recorded:

- **Input is simulated.** Pen and mouse input is sent to the page as pointer events (pen with pressure), the way Safari delivers Apple Pencil input, so the app reacts as it does to a real pen. A blue dot shows where the pointer is.
- **Where the ink comes from.** The diagram with the words *Master*, *slave*, *PC-1* and *PC-2* replays **real Apple Pencil strokes** (`tests/fixtures/demo-drawing.json`). The formulas in `maths.gif` come from a synthetic stroke font (`tests/fixtures/handwriting.ts`), which is why it looks printed.
- **Timing.** Frames are taken on the recording's own clock: pen strokes and taps run at a person's pace, and everything the app does (saving, recognition, animations) runs in real time. Nothing the app does is sped up. Set-up steps before a recording starts (opening a drawing, pairing) are not shown.
- **Captions** are drawn in a bar under the app by `scripts/demos/gif.py`, not on top of it.
- The recordings use a throwaway vault named *Engineering notes* with a note called *Lab notebook*. No personal data is in them; the one address shown (`192.168.1.50`, in `networks.gif`) is the documentation example used throughout these docs.

## Still images (`docs/images/`)

| Files | Made by |
|---|---|
| `banner.png`, `social-preview.png`, `how-it-works.png`, `themes.png`, `pairing.png` | `scripts/art/render.mjs` from the HTML pages in `scripts/art/`, using the inputs below |
| `src/demo-final.svg` (and the `demo-on-*.svg` copies) | `scripts/screenshots/companion.mjs`: a drawing saved by the real iPad page from the real Pencil strokes |
| `src/obsidian-*.png` | `tests/e2e/obsidian.e2e.mjs --showcase`: real Obsidian on the test vault, same strokes |
| `src/real-ipad-drawing.png` | A photo from a real iPad, cropped to the app (no status bar or Safari bar), with the vault name replaced by "My Vault" |
| `pairing.png` inputs | `docs/screenshots/obsidian-01-pairing.png` and `01-pairing.png`, from the end-to-end tests; addresses are replaced with the documentation examples `192.168.1.50` and `100.64.0.10` |

Regenerate the still images with `npm run screenshots` (Windows, Edge and Obsidian installed).
