# Changelog

## 0.4.3 — 2026-12-31

- Fixed: deleting a drawing's embed from the note while it was open on the iPad left the iPad drawing into nothing. Obsidian now notices within about a second and **pauses the iPad**: a banner says why, the pen, tools, undo and the panels stop changing the drawing, and Obsidian refuses any ink that still arrives. **Undo** in the note (the embed is back) resumes drawing, and the iPad sends over anything that was held back. A quick cut and paste of the embed to move it does not pause.
- **Finish** while paused keeps the drawing as an unplaced drawing (*Insert unplaced drawing here*), and the iPad now says so instead of only "Saved to Obsidian". An empty new drawing is simply discarded.
- While paused, the picture file is not written back, so a picture you deleted stays deleted unless you undo.

## 0.4.2 — 2026-12-31

- **Add to note moves the equation**: once the `$$` block is in the note, the circled handwriting (or the equation being edited) leaves the drawing, so it is not in the note twice. Undo brings it back. Everything else in the drawing stays.
- A new drawing with nothing left in it at **Finish** adds no picture to the note; the `$$` blocks stay where they are. A saved drawing that is emptied while editing asks on the iPad first (**Remove drawing** / Cancel); removing it takes its embed out of the note and deletes its files through Obsidian's *Deleted files* setting.
- Fixed: on a vault on a network drive, moving, finishing or cancelling an empty drawing showed Obsidian's "Failed to move … to the system trash" and left a placeholder SVG behind (Windows has no Recycle Bin on network drives). A blank new drawing's placeholder, which holds nothing of yours, is now deleted outright; anything with ink still follows the *Deleted files* setting.
- The maths demo shows both paths: one equation moved to the note, one typeset in the drawing.

## 0.4.1 — 2026-12-31

- **README rewritten** for the release: shorter, one demo per feature, install from the Community plugins directory, and a table of the files the maths download fetches (with versions, sources and SHA-256 hashes, including the ONNX Runtime WebAssembly file).
- New demos: **handwriting to maths** with real Obsidian next to the iPad (formulas become LaTeX, `$$` blocks rendered in the note, equations typeset in the drawing), and **network diagrams** built from the Network shelf. Handwriting to text has its own shorter demo.
- The maths model now downloads with Obsidian's `requestUrl` instead of `fetch`. Progress moves once per file; turning the download off still keeps nothing of a file in flight.
- iPad: **Clear drawing**, **Cancel drawing** and **Forget this computer** ask in the app's own dialog instead of Safari's `confirm()`; Cancel and Escape keep everything.
- iPad: a part's **Value** field suggests an example that fits the part (*Gateway* for a router, *24 V* for power parts) instead of *10 kΩ* for everything.
- The iPad page's element creation, HTTP requests and local storage each go through one small helper (that code runs in Safari, where Obsidian's `createEl`, `requestUrl` and `App#saveLocalStorage` do not exist).
- Plugin description mentions network diagrams.

## 0.4.0 — 2026-12-31

Engineering diagrams, handwritten maths, a redesigned Select and sticky notes in the library, all on the iPad. The Type tool is gone.

- **Library** (⋯ → **Library**, or <kbd>L</kbd>): a sidebar with 629 symbols in seven categories: analog electronics, digital electronics, microprocessors & embedded, electrical engineering, power electronics, networking & telecom, and system engineering (block diagrams, control systems, signal-flow graphs, timing diagrams, flowcharts, state machines). Search, a shelf per category, **Recent**, **Notes**, **Templates**, and an **All / IEC / ANSI** switch where the two standards draw a part differently.
- **Place parts** by tapping a symbol and then the page, or by dragging it out of the sidebar. Parts snap to an 8-unit grid and get the next free designator (R1, C1, U1 …).
- **Wire tool** (<kbd>W</kbd>): drag from pin to pin. Wires route themselves at right angles, snap to pins and onto other wires, get junction dots, and can have arrowheads (tap the tool again). They stay attached: move, rotate or flip a part and its wires re-route.
- **15 templates**: complete circuits and diagrams (op-amp amplifier, filters, buck converter, bridge rectifier, motor starter, ladder seal-in, half adder, MCU architecture, office network, communication chain, control loop, flowchart, state machine). Every part stays editable; designators in use move on to the next free number.
- **Handwriting to maths** (∑, <kbd>M</kbd>): circle an equation and get LaTeX: fractions, integrals, derivatives, roots, powers and indices, Greek letters, matrices. The panel previews the typeset equation, has keys for common pieces, and explains LaTeX that cannot be typeset. **Replace with equation** puts it in the drawing at the handwriting's height (one undo brings the ink back); **Add to note** adds a `$$` block under the drawing; **Copy LaTeX** copies it. Double-tap an equation with Select, or tap it with ∑, to change it.
- Equations are typeset with MathJax inside Obsidian and saved as outlines (numbers only) in the SVG, so they look the same everywhere without fonts; the JSON keeps the LaTeX.
- Reading handwriting uses the pix2text-mfr 1.5 model (MIT) with ONNX Runtime Web, offline, in a Web Worker. The model comes with the plugin: it downloads by itself, once, right after InkBridge is installed (about 134 MB, from huggingface.co and cdn.jsdelivr.net, pinned versions, SHA-256 checked, kept in the plugin folder), with a progress notice. `install.ps1` downloads it too. *Settings → InkBridge → Handwriting to maths* turns it off, downloads it again or removes it. Typing LaTeX works without it. Measured on synthetic handwriting (7 of 8 formulas exact); not yet with real Apple Pencil handwriting.
- **Select, redesigned:** a frame with corner handles (resize), side handles (stretch ink; widen a sticky note), and a round handle to turn things (ink turns freely and snaps to 45° near it, <kbd>Shift</kbd> for 15°; parts turn in quarter turns; text stays upright). A label shows the angle or size while dragging, the cursor shows what a handle does, and the hovered item is outlined. <kbd>Shift</kbd>+tap adds or removes an item. Double-tap (or <kbd>Enter</kbd>) edits text, notes, equations and part labels. The bar shows only what fits the selection and says what is picked ("Sticky note", "Equation", "3 items"): colour, note colours, rotate (<kbd>R</kbd>), flip (<kbd>X</kbd>), label, bring to front, duplicate, delete.
- **Sticky notes** live on the library's **Notes** shelf, in six colours. Put one down, write, then move it, widen it (the text wraps), recolour it from the bar, and double-tap to edit.
- **Removed: the Type tool** (<kbd>T</kbd>) and its typing bar. Handwriting to text (Aa) stays the way to turn writing into text. Text and sticky notes from older drawings still show and still edit (double-tap with Select). Saved settings that had the Type tool open on Select.
- Saved SVGs draw symbols with real, escaped `<text>` labels; the JSON keeps every part, label and connection. Drawings from earlier versions are unchanged. A drawing with a symbol this version does not know shows it as a box with its id instead of failing.
- The symbols and templates were drawn for InkBridge (MIT). No third-party symbol set is included.
- **Edit on iPad** on every saved drawing: hover a drawing in a note (Live Preview or Reading view) and click the button over its corner; it opens on the iPad with its original strokes, parts and text. If the drawing's JSON file is missing, the button says *Source missing* instead. *Settings → InkBridge → Edit button on drawings* turns it off; right-click → *Edit drawing on the iPad* still works.
- Saved SVGs are flagged with their drawing id (`data-inkbridge-id`, next to the comment every InkBridge SVG already had). A picture that was renamed is still recognised: the button offers to give it its name back (links are updated) and then opens it.
- Fixed: with something selected, the ⋯ menu opened under the selection bar, so tapping **Library** pressed **Bring to front**.
- Fixed: the **Edit on iPad** button covered Obsidian's own image buttons (Zoom in, source) at the picture's top right, and Obsidian's button style greyed it out. It now sits at the top left, in the accent colour (red when the source is missing).
- Fixed: very old saved settings without per-tool styles gave the pen no colour or width, so it drew nothing. Long words in sticky notes and text now wrap instead of running out of the card.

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
