# README images

Everything here is generated, except two photos:

| Files | Made by |
|---|---|
| `src/ipad-*.png`, `src/pop-*.png`, `src/demo-final.svg` | `scripts/screenshots/companion.mjs`: the real iPad page in headless Edge, replaying real Pencil strokes from `tests/fixtures/demo-drawing.json`; handwriting to text uses the real Windows recognizer |
| `src/obsidian-*.png` | `tests/e2e/obsidian.e2e.mjs --showcase`: real Obsidian on the test vault, same strokes |
| `src/real-ipad-*.png` | Photos from a real iPad. Cropped to the app (no status bar or Safari bar), and the vault name replaced with "My Vault". |
| `*.png` in this folder | `scripts/art/render.mjs` from the HTML pages in `scripts/art/` |

Regenerate everything with `npm run screenshots` (Windows, Edge and Obsidian installed).
