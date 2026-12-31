# Manual iPad test checklist

These checks need a real iPad and an Apple Pencil. Most of them have not been run yet; see [Implementation status](IMPLEMENTATION_STATUS.md) for what the first real use showed. Note the iPad model, iPadOS version and Pencil model at the top of your run.

The automated suites already cover the software path with synthetic pen events (`npm run e2e:companion`) and inside real Obsidian with a simulated iPad (`npm run e2e:obsidian`). This list covers what only hardware can show.

Setup: install InkBridge in a **test vault first** (e.g. `.test-vault-obsidian`, or a copy of a real vault). Alternatively, use `npm run poc`, which needs no Obsidian at all.

## A. Connection and pairing
- [ ] A1 Safari opens `http://<PC-IP>:8765` and shows the pairing card (logo, "by AMNLAB").
- [ ] A2 Share → Add to Home Screen. The icon looks right and opens full-screen, with no Safari bars.
- [ ] A3 Pair from the icon: the codes match, Approve works, the dialog closes itself, and the green dot appears.
- [ ] A4 Close the app (swipe it away), reopen: it connects with **no pairing**.
- [ ] A5 Restart the iPad, reopen: still paired.
- [ ] A6 Leave it unused for 8+ days, then reopen: still paired? (Home Screen storage persistence.)
- [ ] A7 Restart Obsidian while the app is open: the app shows Offline, then reconnects by itself within about 15 s.
- [ ] A8 Revoke in Obsidian: the iPad returns to the pairing screen at once.

## B. Pencil input (the important part)
- [ ] B1 Pencil strokes appear with **no visible lag** while writing fast (letters, digits, `∑`, small subscripts).
- [ ] B2 Pressure: light vs. hard strokes show visibly different widths. If every stroke has the same width, note the pen model: Apple Pencil (USB-C) and Logitech Crayon have no pressure sensor. (On the first real iPad, every stroke recorded pressure 0.12.)
- [ ] B3 Fast scribbles stay smooth, without polygons or gaps. This checks coalesced events on iPadOS 18.2+.
- [ ] B4 **Palm rejection**: rest your palm on the screen while writing. No palm marks; the canvas does not move.
- [ ] B5 Start a stroke with your palm already down: the Pencil still draws.
- [ ] B6 No magnifier, text selection, callout, page bounce or zoom while drawing, including long-presses with the Pencil.
- [ ] B7 Pencil hover (M2+ iPads with Pencil 2 / Pro): no stray strokes from hovering.
- [ ] B8 Scribble (iPadOS handwriting-to-text) does not interfere with the canvas.
- [ ] B9 Fingers: one finger pans, two fingers pinch-zoom, and fingers never draw (hand toggle off).
- [ ] B10 Hand toggle on: a finger draws (simulated pressure).
- [ ] B11 Eraser removes whole strokes. Undo restores them; redo removes them again.
- [ ] B12 Colours (palette, custom colour, recent colours), the thickness slider and presets, the grid on/off toggle, and zoom reset.
- [ ] B13 Landscape and portrait: the toolbar fits; the canvas resizes without losing ink.
- [ ] B14 Popovers (palette, thickness, shapes) open and close with the Pencil and with a finger; they never leave a stray stroke.
- [ ] B15 Highlighter: translucent, flat, does not darken where strokes overlap in an unexpected way; readable over pen ink in Obsidian.
- [ ] B16 Shapes: line, arrow, rectangle, ellipse follow the Pencil while dragging; the result matches in the Obsidian SVG.

## B2. Handwriting → text (needs Windows with the recognizer on)
- [ ] T1 The **Aa** tool is visible. (It is hidden when the PC cannot recognise handwriting.)
- [ ] T2 Write a short word with the Pencil, pick **Aa**, circle it: the panel opens with the right word within about 2 s.
- [ ] T3 A wrong word: tap an alternative chip, or type a fix with the on-screen keyboard. The keyboard does not cover the *Replace with text* button.
- [ ] T4 Each of the four fonts previews on the canvas; the size slider changes it live.
- [ ] T5 *Replace with text*: the strokes are replaced by the text; Undo brings the strokes back in one step.
- [ ] T6 Tap the text with **Aa**: it opens for editing; the change shows in Obsidian.
- [ ] T7 The text in the Obsidian note looks the same as on the iPad, in light and dark theme.
- [ ] T8 Several lines circled at once come out as several lines.

## B3. Type, select and start from the iPad (0.3)
- [ ] B3-1 Type tool: tap the page with the Pencil, then with a finger. The keyboard appears both times and the text box sits where you tapped.
- [ ] B3-2 Type a few words, change font and size, turn on **Sticky note**, tap **Done**. The text matches what was in the box, in the note too.
- [ ] B3-3 Tap the text with the Type tool, change it, tap **Done**. Empty it and tap **Done**: it is removed. Undo brings it back.
- [ ] B3-4 With the keyboard up, the typing bar stays visible above it, and the text box follows when you pan or zoom.
- [ ] B3-5 Write in the text box with the Pencil (iPadOS Scribble). Note whether Scribble turns it into text.
- [ ] B3-6 Select tool: circle some ink, drag it, resize it from the corner dot, recolour, duplicate, delete. Each is one undo step and shows in Obsidian.
- [ ] B3-7 On the waiting screen, tap **New drawing here**. A drawing starts at the cursor in Obsidian. Try it with a drawing already open on the computer: it is refused with a message.
- [ ] B3-8 **⋯ → Finish and start the next drawing**: the first is saved and the next opens just below it.

## C. Obsidian integration (core acceptance scenario)
- [ ] C1 Open `sample_note.md`, cursor under *Sketch here*, press **Ctrl+Alt+I**.
- [ ] C2 The iPad shows "Write now → sample_note.md" with the 📌 pin.
- [ ] C3 Draw a two-bit register. Each stroke appears in the Obsidian note within about 0.5 s (live preview, dashed outline).
- [ ] C4 Finish. "Saved to Obsidian ✓" appears; `ink_<id>.json` and `.svg` are in `Attachments/InkBridge/`.
- [ ] C5 Cursor on the drawing → *InkBridge: Edit drawing*. The iPad shows the same strokes. Change them, Finish: the same block updates and no new files appear.
- [ ] C6 Close and reopen Obsidian: the drawing is still shown and still editable.
- [ ] C7 Switch notes while drawing: the iPad keeps the pinned note, and the ink goes to the original note.
- [ ] C8 Light and dark theme: *Auto* ink is readable in both.

## D. Interruptions (no ink may be lost)
- [ ] D1 Turn Wi-Fi off on the iPad mid-drawing, draw 3 more strokes, turn Wi-Fi on. All strokes reach Obsidian.
- [ ] D2 Switch to another app mid-drawing for 2 minutes, then come back. The app reconnects and nothing is lost.
- [ ] D3 Close Obsidian mid-drawing (or kill it in Task Manager), keep drawing, reopen Obsidian. "Unfinished drawing restored" appears; the iPad continues and Finish works.
- [ ] D4 Swipe the iPad app away mid-drawing, then reopen. The local ink is still there and syncs.
- [ ] D5 Put the PC to sleep mid-drawing, then wake it. The app reconnects.

## E. Performance notes to record
- Perceived pen-to-ink latency (e.g. record a slow-motion video): ______
- Strokes on the page before slowdown: ______
- Battery impact over 30 min: ______

Report failures with: the step, what happened, the iPad model and iPadOS version, and a screenshot. Include the Obsidian console filtered for "InkBridge".
