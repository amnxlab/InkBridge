# Changelog

## 0.2.4 — 2026-12-31

- README: the "How it works" diagram is one image on its own dark background, so it also shows on the Obsidian community directory listing (which does not support light/dark `<picture>` variants). No plugin changes.

## 0.2.3 — 2026-12-31

Changes from the Obsidian community directory's automated review:

- Requires Obsidian 1.13 or later.
- The settings tab uses Obsidian's declarative settings API, so InkBridge settings appear in Obsidian's settings search. Port and HTTPS changes are applied with one **Restart server** button; the drawings folder shows an inline message when the path is not allowed.
- Releases carry GitHub build provenance attestations for `main.js`, `manifest.json` and `styles.css`, and are published directly when a version tag is pushed.
- The plugin no longer lists every file in the vault: a moved drawing is found through Obsidian's link index, the way `![[…]]` embeds are resolved.
- Timers use `window.setTimeout` and friends, for popout-window compatibility.
- No `!important` and no scrollbar-hiding CSS; no control-character regular expressions; no hard-coded `.obsidian` folder name; stricter types where values come from JSON.
- The iPad page builds its font buttons and shape icon with DOM methods instead of HTML strings, and no longer reads the user agent to suggest a device name.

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
