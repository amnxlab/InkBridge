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

## B3. Start from the iPad (0.3)
- [ ] B3-7 On the waiting screen, tap **New drawing here**. A drawing starts at the cursor in Obsidian. Try it with a drawing already open on the computer: it is refused with a message.
- [ ] B3-8 **⋯ → Finish and start the next drawing**: the first is saved and the next opens just below it.

## B4. Engineering diagrams (0.4)
- [ ] B4-1 ⋯ → **Library** opens the sidebar. In landscape the page moves over; in portrait the sidebar floats over the page. <kbd>L</kbd> (keyboard) toggles it.
- [ ] B4-2 Search "resistor", switch **IEC** / **ANSI**: the list changes. Scroll the list with a finger.
- [ ] B4-3 Tap a symbol, then tap the page with the Pencil: it lands there, numbered (R1). Tap a symbol, then tap the page with a finger: same.
- [ ] B4-4 Drag a symbol with a finger from the sidebar sideways onto the page: a faint copy follows and it lands where you let go.
- [ ] B4-5 Wire tool: drag from a pin of one part to a pin of another. Pins light up near the Pencil, the wire has right angles, and it shows in Obsidian.
- [ ] B4-6 Move a part with Select: its wires follow. **Rotate** and **Flip**: the wires stay on their pins. Undo takes each step back.
- [ ] B4-7 **Label…**: set a value ("4.7 kΩ"). The keyboard does not cover the panel. The value shows next to the part in Obsidian.
- [ ] B4-8 Templates: place the voltage divider twice. The second copy's designators move on (R3, R4 …), and Undo removes a whole copy at once.
- [ ] B4-9 Finish: the SVG in the note shows the symbols and labels in light and dark theme. *Edit drawing* brings back parts and wires that still follow when moved.

## B5. Select, sticky notes and handwriting to maths (0.4)
- [ ] B5-1 Select: tap a stroke, then circle several. The frame and its handles are easy to hit with the Pencil and with a finger. Corner handle resizes, side handle stretches ink, the round handle turns it (45° steps feel natural). Each is one undo step and shows in Obsidian.
- [ ] B5-2 Double-tap a text, a sticky note, an equation and a part: each opens its editor. With a hardware keyboard, <kbd>Shift</kbd>+tap adds and removes items.
- [ ] B5-3 The selection bar never covers the frame or the toolbar, in portrait and landscape, and only shows buttons that fit what is picked.
- [ ] B5-4 Library → **Notes**: place a note with the Pencil and with a finger, write with the on-screen keyboard (the panel stays above it), recolour it, widen it with a side handle (the text re-wraps), move it.
- [ ] B5-5 Obsidian: right after installing, a notice shows the maths model downloading and then says it is ready (no question). Circling an equation with ∑ reads it. Note the time for the first and the next equations: ______
- [ ] B5-6 **Accuracy with real handwriting** (the model has only been measured on synthetic strokes). Write each with the Pencil, circle it with ∑, and note whether the LaTeX was exact, needed a small fix, or was wrong: `x^2+y^2=r^2` ___ · `\frac{a+b}{c}` ___ · `\int_0^1 x\,dx` ___ · `\frac{dy}{dx}` ___ · `\alpha+\beta=\gamma` ___ · `\sqrt{x+1}` ___ · `x_1+x_2` ___ · a 2 × 2 matrix ___ · `V=IR` ___ · `\sum_{n=1}^{N} a_n` ___
- [ ] B5-7 Correct a misread with the keys and the keyboard; the preview follows. **Replace with equation** puts it where the ink was, about as tall; Undo brings the ink back. **Add to note** adds the `$$` block under the drawing, Obsidian renders it, and the handwriting leaves the drawing (Undo brings it back). A drawing with only that equation adds no picture at Finish.
- [ ] B5-8 Finish: the equation in the note's SVG looks right in light and dark theme.
- [ ] B5-9 While drawing, delete the drawing's line from the note in Obsidian: within about a second the iPad shows the amber "Paused" banner and the Pencil draws nothing. Undo in Obsidian: the banner goes and the Pencil draws again. Delete it again and tap Finish: the iPad says the drawing is saved but in no note.

## C. Obsidian integration (core acceptance scenario)
- [ ] C1 Open `sample_note.md`, cursor under *Sketch here*, press **Ctrl+Alt+I**.
- [ ] C2 The iPad shows "Write now → sample_note.md" with the 📌 pin.
- [ ] C3 Draw a two-bit register. Each stroke appears in the Obsidian note within about 0.5 s (live preview, dashed outline).
- [ ] C4 Finish. "Saved to Obsidian ✓" appears; `ink_<id>.json` and `.svg` are in `Attachments/InkBridge/`.
- [ ] C5 Cursor on the drawing → *InkBridge: Edit drawing*. The iPad shows the same strokes. Change them, Finish: the same block updates and no new files appear.
- [ ] C5b Hover the drawing in the note (Live Preview, then Reading view): **Edit on iPad** appears over its top-left corner, clear of Obsidian's own image buttons. Click it: the iPad opens the drawing with the same strokes. Rename the SVG in the file list, hover it again and click: Obsidian asks to rename it back; accept, and it opens on the iPad.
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
