# Changelog

## 0.3.0 — 2026-12-31

New tools on the iPad, and more ways to start a drawing.

- **Type text** (<kbd>T</kbd>): tap anywhere and type with the iPad keyboard, right on the page. A bar above it picks one of the four handwriting fonts, the size, and **Sticky note**. Tap a text to change it; empty it to remove it. A finger tap works too, even while fingers pan and zoom. Handwriting to text moves to <kbd>R</kbd>.
- **Sticky notes**: text on a yellow card, in the saved SVG as well.
- **Select** (<kbd>V</kbd>): circle things or tap one to pick it. Drag to move, drag the corner dot to resize (ink gets thicker, text bigger). The bar that appears can recolour, duplicate (<kbd>Cmd</kbd>+<kbd>D</kbd>), delete (<kbd>Delete</kbd>), edit a text, or turn it into a sticky note. <kbd>Cmd</kbd>+<kbd>A</kbd> picks everything. Each action is one undo step.
- **New drawing here** on the iPad's waiting screen starts a drawing at the cursor of the note Obsidian shows, without touching the computer. It is refused while another drawing has ink.
- **⋯ → Finish and start the next drawing** saves and opens the next one just below.
- In Obsidian: **Start writing on the iPad** and **Edit drawing on the iPad** in the note's right-click menu, and a ribbon button.
- The toolbar still fits every iPad size with the two new tools.
- README: pressure note corrected. The stylus used so far has no pressure sensor; Apple Pencil pressure is untested.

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
