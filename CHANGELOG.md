# Changelog

## 0.2.2 — 2026-12-31

- Drawing files are now updated with `Vault.process` (atomic), as the Obsidian plugin guidelines recommend.
- New README with screenshots, diagrams and the disclosures the Obsidian directory asks for (network use, files outside the vault, the PowerShell recognizer).
- README screenshots are produced by `npm run screenshots` from real Pencil strokes.

## 0.2.1 — 2026-12-31

- The iPad toolbar fits every iPad, in portrait and landscape, without scrolling. If a window is narrower than any full-screen iPad (Split View), it scrolls from the left edge so no tool is out of reach.

## 0.2.0 — 2026-12-30

- 16-colour palette, custom colour and four recent colours.
- Thickness slider (0.5–24) with presets. Each tool remembers its own colour and thickness.
- Highlighter, and shapes: line, arrow, box, ellipse.
- Handwriting to text (Windows): circle handwriting and replace it with neat hand-lettered text in one of four fonts. Uses the recognizer built into Windows, offline.
- A drawing that was still open when the plugin folder was copied to another vault is not restored there.

## 0.1.0 — 2026-12-30

- First version: pairing, live drawing at the cursor, Edit drawing, autosave and recovery, conflict-safe saves, follow and pinned modes, light and dark ink.
