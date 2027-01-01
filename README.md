<p align="center">
  <img src="docs/images/banner.png" alt="InkBridge, by AMNLAB: handwriting, maths and engineering diagrams from your iPad, live in your Obsidian notes." width="100%">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> &nbsp;·&nbsp;
  <a href="#features"><b>Features</b></a> &nbsp;·&nbsp;
  <a href="#set-up-the-ipad-once"><b>Set up the iPad</b></a> &nbsp;·&nbsp;
  <a href="#privacy-and-security"><b>Privacy</b></a> &nbsp;·&nbsp;
  <a href="#documentation"><b>Docs</b></a>
</p>

<p align="center">
  <img src="docs/media/overview.gif" alt="Side by side: the InkBridge page on an iPad and a note in Obsidian. Right-clicking in the note starts a drawing; each stroke written on the iPad appears in the note a moment later; Finish saves it. Hovering the drawing later shows Edit on iPad, which opens the same strokes on the iPad again." width="100%">
</p>

**InkBridge turns your iPad into a writing pad for the Obsidian note you are editing.** Write, sketch, or build a circuit with Apple Pencil, and it appears at your cursor while you write. Each drawing is saved in your vault as an SVG, with its editable strokes beside it, so you can reopen it on the iPad whenever you like.

There is no iPad app to install and no account or cloud. The iPad opens a page served by Obsidian over your own Wi-Fi (or Tailscale), and everything runs on your computer.

**Made for** students taking lecture notes, engineers sketching circuits and systems, researchers writing equations, and anyone whose notes need a quick drawing.

## Features

- **Live, at the cursor.** Strokes show up in the note as you write. Finish, and the cursor is below the drawing, ready for the next line.
- **Pen tools.** Pen, highlighter, shapes, eraser, 16 colours, any thickness, an engineering grid.
- **Handwriting to text.** Circle words and they become neat, hand-lettered text (Windows).
- **Handwriting to maths.** Circle an equation and get LaTeX, typeset in the drawing or added to the note.
- **Engineering diagrams.** 629 symbols in seven fields, wires that route themselves, 15 templates.
- **Select and sticky notes.** Move, resize, turn, recolour and edit anything; notes in six colours.
- **Edit any drawing later.** Hover it in the note and click **Edit on iPad**.
- **Safe by design.** The iPad keeps your ink if the connection drops; pairing needs your approval.

### Write and sketch

<p align="center">
  <img src="docs/media/tools.gif" alt="The InkBridge drawing page on an iPad: straight lines drawn with the shape tool, handwritten labels with the pen, then a red ellipse and arrow, a yellow highlight, the eraser with undo and redo, and the grid switched off and on." width="100%">
</p>

Pen ink follows pen pressure. Shapes (line, arrow, box, ellipse) come out straight. Each tool keeps its own colour and thickness, your recent colours stay in the toolbar, and *Auto* ink is dark on light themes and light on dark ones. Fingers pan and zoom, and touches are ignored while the Pencil writes.

### Handwriting to text and maths

<p align="center">
  <img src="docs/media/handwriting.gif" alt="Circling the handwritten word Master with the Aa tool: a panel shows Master, a handwriting font is chosen and the ink becomes neat text; the same for PC-1. Then x squared plus y squared equals r squared is written and circled with the sum tool: the panel shows the LaTeX, the page previews the typeset equation, it is added to the note and replaces the handwriting." width="100%">
</p>

- **Aa** reads circled words with the handwriting recognizer built into Windows, offline. Fix a word if needed, pick one of four handwriting fonts, and your strokes become text that still looks written. One undo brings the strokes back.
- **∑** reads circled formulas as LaTeX: fractions, integrals, derivatives, roots, powers and indices, Greek letters, matrices. Check it (keys help with common pieces, and the preview follows), then **Replace** the ink with the typeset equation, **Add to note** as a `$$` block, or copy it. Double-tap an equation to change it later.
- The maths model runs offline on your computer. It downloads by itself, once, right after you install InkBridge (134 MB; see [Privacy](#privacy-and-security)). Typing LaTeX works without it.

<details>
<summary><b>More about handwriting to maths</b></summary>

- The model is [pix2text-mfr 1.5](https://huggingface.co/breezedeus/pix2text-mfr-1.5) (MIT), run with ONNX Runtime Web in a Web Worker inside Obsidian.
- The download is four files, from **huggingface.co** (the model) and **cdn.jsdelivr.net** (the ONNX Runtime WebAssembly file of the exact version bundled in the plugin). Each is pinned to an exact version and checked against its SHA-256 hash, then saved in `.obsidian/plugins/inkbridge/math/`. A notice shows the progress. `scripts/install.ps1` downloads the same files during an install.
- Don't want it? Turn off *Settings → InkBridge → Handwriting to maths*: the download stops and never starts again. The same row downloads it again or removes it.
- Equations are saved in the SVG as outlines, so they look the same everywhere without fonts; the JSON keeps the LaTeX.
- Accuracy: 7 of 8 common formulas were read exactly in tests with synthetic handwriting; a lone letter can come back in the wrong case. It has **not yet been measured with real Apple Pencil handwriting**. Reading takes about 2 seconds.

</details>

### Engineering diagrams

<p align="center">
  <img src="docs/media/circuit.gif" alt="Building an RC low-pass filter: the library sidebar opens, a voltage source, resistor, capacitor and two grounds are found by search and placed on the grid, the Wire tool joins them pin to pin with right-angled wires, and the parts get the values 10 kΩ, 100 nF and 5 V." width="100%">
</p>

Open the library (⋯ → **Library**, or <kbd>L</kbd>), search or browse a shelf, then tap a symbol and tap the page (or drag it in). Parts snap to the grid and number themselves (R1, C1, U1 …). The **Wire** tool joins pins with right-angled wires that stay attached when parts move, turn or flip. Select a part to set its label and value.

<p align="center">
  <img src="docs/media/templates.gif" alt="The Templates shelf: one tap each places a complete buck converter, a direct-on-line motor starter, a microcontroller architecture, a small office network, a half adder and a feedback control loop." width="100%">
</p>

**Templates** drop in a whole circuit or diagram, with every part still editable.

| Field | Symbols | Includes |
|---|---:|---|
| Analog electronics | 121 | Passives, diodes and transistors, amplifiers, sources and grounds, meters, filters |
| Digital electronics | 91 | Logic gates (IEC and ANSI), flip-flops, multiplexers, counters, arithmetic, memory |
| Microprocessors and embedded | 90 | Processors, programmable logic, boards and modules, sensors, interfaces, actuators |
| Electrical engineering | 83 | Transformers, motors, relays and contactors, protection, PLC and ladder, distribution |
| Power electronics | 42 | Power semiconductors, converters, drives, bridges, storage |
| Networking and telecom | 100 | Network and end devices, servers, infrastructure, wireless and WAN, optical |
| System engineering | 102 | Block diagrams, control systems, signal-flow graphs, timing diagrams, flowcharts, state machines |

<details>
<summary><b>Templates and standards</b></summary>

**Templates:** inverting amplifier, RC low-pass filter, voltage divider, LED with series resistor, buck converter, bridge rectifier with smoothing, direct-on-line motor starter, start/stop seal-in ladder, half adder, microcontroller architecture, small office network, digital communication system, closed-loop control system, flowchart, state machine.

**Standards.** Where IEC and ANSI/IEEE drawings differ (resistors, logic gates, switches and others), both are in the library, and an **All / IEC / ANSI** switch shows one set. The symbols follow the common conventions of IEC 60617 and IEEE 315 / ANSI Y32.2. They were drawn for InkBridge and are not copied from those standards or from other symbol sets.

</details>

### Select and sticky notes

<p align="center">
  <img src="docs/media/select.gif" alt="A yellow sticky note from the library: text is typed, it is recoloured pink and widened by its side handle. Then the word Master is circled with Select, moved, resized from a corner, turned with the round handle and recoloured blue. Finally the note is double-tapped and edited." width="100%">
</p>

Tap or circle anything to pick it (<kbd>Shift</kbd>+tap adds or removes one). Drag to move it, a corner to resize, a side to stretch ink or widen a note, and the round handle to turn it. The bar shows only what fits the selection: colour, note colours, turn, mirror, bring to front, duplicate, delete. Double-tap edits text, notes, equations and part labels.

### Back to any drawing

Hover a drawing in your note and click **Edit on iPad** (Live Preview or Reading view): its strokes, parts and text open on the iPad exactly as you left them. If you renamed the picture, InkBridge still recognises it and offers to give it its name back.

## How it works

<p align="center"><img src="docs/images/how-it-works.png" alt="The iPad connects over your Wi-Fi or Tailscale to Obsidian on your computer. The InkBridge plugin runs a small local server, and each drawing lands in your note as an SVG plus an editable JSON file." width="100%"></p>

The plugin runs a small web server inside Obsidian. The iPad opens it in Safari, so there is nothing to install there except a Home Screen icon. Pair the iPad once; after that it reconnects by itself.

## Install

**From the Community plugins directory:** InkBridge is not listed there yet. Once it is: *Settings → Community plugins → Browse*, search for **InkBridge**, then select **Install** and **Enable**.

**Manually:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/amnxlab/InkBridge/releases/latest).
2. Create the folder `<your vault>/.obsidian/plugins/inkbridge/` and put the three files in it.
3. In Obsidian: *Settings → Community plugins*, then turn on **InkBridge**.
4. Optional: *Settings → Hotkeys*, search for "InkBridge: Start writing" and set <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>. InkBridge does not set a hotkey for you.

Right after it starts for the first time, InkBridge downloads its maths model (134 MB, once). You can turn that off in its settings.

| Requirement | |
|---|---|
| **Computer** | Obsidian desktop 1.13 or later. Tested on Windows 11; macOS and Linux should work but are untested. |
| **iPad** | Safari on a recent iPadOS, on the same network as the computer (or connected through [Tailscale](docs/SETUP.md)). |
| **Pen** | Apple Pencil is the intended pen; a finger works too. |
| **Handwriting to text** | Windows (it uses the recognizer built into Windows). |

<details>
<summary><b>Build from source</b></summary>

```powershell
git clone https://github.com/amnxlab/InkBridge.git
cd InkBridge
npm install
npm run build                      # dist\main.js, manifest.json, styles.css
.\scripts\install.ps1 -Vault "D:\Notes\MyVault" -Enable -Hotkey
```

| Flag | Effect |
|---|---|
| `-Vault <path>` | Copies the plugin into `<vault>\.obsidian\plugins\inkbridge\` and downloads the maths model. Never touches notes. |
| `-Folder <path>` | Vault folder for drawings (default `InkBridge`). |
| `-Enable` | Turns the plugin on in that vault. |
| `-Hotkey` | Binds <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd> to *Start writing*, only if that key combination is free. |
| `-NoMath` | Skips the maths model download. |
| `-UpdateAll` | Updates every vault that already has InkBridge. |

</details>

## Set up the iPad (once)

<p align="center"><img src="docs/images/pairing.png" alt="Left: the Pair a new device dialog in Obsidian with the address to open and a 6-digit code. Right: the pairing card on the iPad." width="92%"></p>

1. In Obsidian, open the Command palette and run **InkBridge: Pair new device**. The dialog shows an address such as `http://192.168.1.50:8765`.
2. On the iPad, open that address in **Safari**, then tap **Share → Add to Home Screen**.
3. Open **InkBridge from the Home Screen**, name the iPad and tap **Pair**.
4. Check that the 6-digit code matches the one in Obsidian, then select **Approve**.

> [!TIP]
> Pair from the Home Screen icon, not a Safari tab: the Home Screen app keeps its own storage. Give your computer a fixed address on your router (a DHCP reservation) so the icon keeps working. Different networks? See [Setup](docs/SETUP.md).

## Use

1. Open Obsidian, then InkBridge on the iPad. It connects by itself and shows which note you are in.
2. Put the cursor where the drawing belongs and press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>, right-click and choose **Start writing on the iPad**, click the pen in the ribbon, or tap **New drawing here** on the iPad.
3. Write. Tap **Finish** on the iPad and keep typing. **⋯ → Finish and start the next drawing** puts the next one just below.

| Command | What it does |
|---|---|
| Start writing | Inserts a drawing at the cursor and opens it on the iPad |
| Edit drawing | Reopens the drawing on the cursor line (or hover it and click **Edit on iPad**) |
| Connection status | Server address, devices, the current drawing |
| Pair new device | Opens a 5-minute pairing window |
| Disconnect device | Disconnects or revokes a device |
| Finish / Cancel current drawing | Saves or discards from Obsidian, for example if the iPad is gone |
| Insert unplaced drawing here | Places a drawing whose embed was deleted, or a recovered copy |

All commands start with "InkBridge:" in the Command palette. The status bar shows the state (`✎ iPad connected`, `✎ Drawing → note.md`); click it for details.

<details>
<summary><b>iPad tools and keys</b></summary>

| Tool | Key | |
|---|:---:|---|
| Select | <kbd>V</kbd> | Tap or circle things to pick them |
| Pen | <kbd>P</kbd> | Ink that follows pen pressure, when the pen reports it |
| Highlighter | <kbd>H</kbd> | Wide, see-through ink under your writing |
| Shapes | <kbd>S</kbd> | Line, arrow, box, ellipse; tap the tool again to switch |
| Eraser | <kbd>E</kbd> | Removes whole strokes, shapes or text |
| Wire | <kbd>W</kbd> | Pin to pin, right-angled; tap again for arrowheads |
| Aa | <kbd>R</kbd> | Handwriting to text |
| ∑ | <kbd>M</kbd> | Handwriting to maths |
| Library | <kbd>L</kbd> | Sticky notes, symbols and templates |

Also: undo/redo, thickness from 0.5 to 24 with presets, a custom colour, zoom, and a hand button that lets fingers draw. The toolbar fits every iPad in portrait and landscape.

</details>

## What lands in your vault

<p align="center"><img src="docs/images/themes.png" alt="The same note in Obsidian's dark and light themes; the drawing's ink adapts to each." width="100%"></p>

Starting a drawing adds **one line** to your note, an ordinary image embed:

```markdown
![[InkBridge/ink_mywn4wqqjz.svg]]
```

The drawing is two files in the `InkBridge` folder (change it in *Settings → InkBridge*):

| File | What it is |
|---|---|
| `ink_mywn4wqqjz.svg` | The picture the note shows. A normal SVG, so it still displays without the plugin or in another app. It carries the drawing's id, so InkBridge recognises it even if you rename it. |
| `ink_mywn4wqqjz.json` | The editable drawing: strokes, colours, text, parts and wires. Keep it next to the SVG: without it the picture still shows, but can't be edited. |

Your note is changed only that once. After that, InkBridge only updates these two files, and it still finds the drawing after you rename or move the note. If Wi-Fi drops or Obsidian closes mid-drawing, the iPad keeps the ink and Obsidian restores it.

## Privacy and security

**Network use.** InkBridge runs a server inside Obsidian on port 8765 so your iPad can reach it. It answers only devices on your local network or Tailscale; requests from public internet addresses are refused. There is no telemetry and no account. It contacts a remote service in one case only: the one-time download of the maths model (134 MB) from huggingface.co and cdn.jsdelivr.net, which starts by itself right after install and can be turned off in Settings. Nothing is uploaded, and your handwriting stays on your computer.

**Code it downloads.** That download includes the WebAssembly part of ONNX Runtime Web 1.31.1, because it is too large to ship in the plugin (its JavaScript part is bundled). The file is pinned to that version and its SHA-256 hash, and runs in a Web Worker that only reads equations. Nothing else is downloaded, and nothing updates itself.

**Files outside your vault.** Paired devices are stored in `~/.inkbridge/devices.json` (Windows: `%USERPROFILE%\.inkbridge`), so one pairing works in every vault. It holds device names and hashes of their keys, never the keys. `~/.inkbridge/local.key` lets two open vaults hand the connection to each other.

**Programs it starts.** Handwriting to text starts Windows PowerShell to use the recognizer built into Windows. The script is fixed inside the plugin, and the iPad sends only stroke coordinates (numbers). It runs only when you use **Aa**, and you can turn it off.

**What protects your vault.** Pairing needs your approval in Obsidian with a matching code. Every connection must authenticate, and all input is checked. The iPad never sees your notes: only the current note's name and the drawing being edited.

> [!IMPORTANT]
> By default the connection is plain HTTP: authenticated, but **not encrypted**. Use InkBridge on networks you trust (your home Wi-Fi or Tailscale), or set up the optional HTTPS mode. Never forward port 8765 on your router. Details: [Security](docs/SECURITY.md).

## Status

Version 0.4. Automated tests run the plugin inside real Obsidian, the iPad page in a browser with simulated pen input, and the real Windows recognizer. On a real iPad, pairing, drawing, live sync and Finish have worked, and the 0.3 and 0.4 tools were tried by the author.

Still open:
- The full [manual iPad checklist](docs/MANUAL_IPAD_TESTS.md) (palm rejection, latency, long-term Home Screen use).
- Pressure with an Apple Pencil: the stylus used so far has no pressure sensor.
- Handwriting to maths is measured on synthetic handwriting only.
- macOS and Linux are untested; handwriting to text needs Windows.

Details: [Implementation status](docs/IMPLEMENTATION_STATUS.md). The demos above are recorded from the real plugin; see [how they were made](docs/images/README.md).

## FAQ

<details><summary><b>Can it connect over Bluetooth instead of Wi-Fi?</b></summary>

No. Safari on iPad cannot use Bluetooth from a web page. Use your Wi-Fi, or Tailscale if the iPad and the computer are on different networks.

</details>

<details><summary><b>Does it work away from home?</b></summary>

Yes, with [Tailscale](docs/SETUP.md) (a private network between your own devices). Do not open port 8765 to the internet.

</details>

<details><summary><b>Can I use it in several vaults?</b></summary>

Yes. Install it in each vault, or copy the `.obsidian/plugins/inkbridge` folder. One pairing covers them all. If two vaults are open, the one where you press Start writing gets the iPad.

</details>

<details><summary><b>Do my drawings need the plugin to display?</b></summary>

No. They are standard SVG files, so they display wherever your notes show images. You only need the plugin to edit them.

</details>

## Documentation

[Setup and networks](docs/SETUP.md) · [Security](docs/SECURITY.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Manual iPad tests](docs/MANUAL_IPAD_TESTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Implementation status](docs/IMPLEMENTATION_STATUS.md) · [Changelog](CHANGELOG.md)

<details>
<summary><b>Development</b></summary>

```powershell
npm run typecheck
npm test                 # unit + integration tests (real server, temporary vault, simulated iPad, real Windows recognizer)
npm run poc              # the server without Obsidian, for trying the iPad page on its own
npm run e2e:companion    # the iPad page in headless Edge with simulated pen input
npm run e2e:obsidian     # an isolated real Obsidian on a test vault (your own Obsidian is not touched)
npm run demos            # the README GIFs, recorded from the real plugin (docs/media)
```

</details>

## Credits and license

InkBridge is made by [AMNLAB](https://github.com/amnxlab) and released under the [MIT license](LICENSE).

The diagram symbols and templates were drawn for InkBridge and are part of it under the same MIT license. No third-party symbol library is included.

Bundled fonts, all under the [SIL Open Font License 1.1](assets/fonts/): Kalam (Indian Type Foundry), Caveat (The Caveat Project Authors), Patrick Hand (Patrick Wagesreiter) and Indie Flower (Kimberly Geswein). Built with [perfect-freehand](https://github.com/steveruizok/perfect-freehand), [opentype.js](https://github.com/opentypejs/opentype.js) and [ws](https://github.com/websockets/ws), all MIT licensed. Maths typesetting uses [MathJax](https://www.mathjax.org/) (Apache-2.0) and maths recognition uses [ONNX Runtime Web](https://onnxruntime.ai/) (MIT), both bundled. The downloaded recognition model is [pix2text-mfr 1.5](https://huggingface.co/breezedeus/pix2text-mfr-1.5) by Breezedeus (MIT); its LaTeX clean-up follows [LaTeX-OCR](https://github.com/lukas-blecher/LaTeX-OCR) (MIT).

Obsidian is a trademark of Dynalist Inc. iPad and Apple Pencil are trademarks of Apple Inc. InkBridge is an independent project and is not affiliated with either company.
