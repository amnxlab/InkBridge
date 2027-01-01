<p align="center">
  <img src="docs/images/banner.png" alt="InkBridge, by AMNLAB: handwriting, maths and engineering diagrams from your iPad, live in your Obsidian notes." width="100%">
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> &nbsp;·&nbsp;
  <a href="#features"><b>Features</b></a> &nbsp;·&nbsp;
  <a href="#set-up-the-ipad"><b>Set up the iPad</b></a> &nbsp;·&nbsp;
  <a href="#privacy-and-security"><b>Privacy</b></a> &nbsp;·&nbsp;
  <a href="#documentation"><b>Docs</b></a>
</p>

<h3 align="center">Write on your iPad. It appears in your Obsidian note.</h3>

<p align="center">Handwriting, LaTeX maths and circuit or network diagrams, drawn with Apple Pencil, live at your cursor, and saved in your vault as SVG you can edit again.</p>

<p align="center">
  <img src="docs/media/overview.gif" alt="Side by side: the InkBridge page on an iPad and a note in Obsidian. Right-clicking in the note starts a drawing; each stroke written on the iPad appears in the note a moment later; Finish saves it. Hovering the drawing later shows Edit on iPad, which opens the same strokes on the iPad again." width="100%">
</p>

**InkBridge turns your iPad into a writing pad for the note you are editing in Obsidian.** Write, sketch or draw a circuit with Apple Pencil, and it appears at your cursor as you go. Each drawing is saved in your vault as an SVG, with its editable strokes beside it, so you can reopen it on the iPad at any time.

There is no iPad app to install, no account and no cloud service. The iPad opens a page served by Obsidian over your own Wi-Fi or Tailscale.

## Features

- **Live, at the cursor.** Strokes appear in the note while you write. Finish, and the cursor is ready on the next line.
- **Pen tools.** Pen with pressure, highlighter, shapes, eraser, 16 colours, any thickness, an engineering grid.
- **Handwriting to text.** Circle words to turn them into neat handwritten-style text (Windows).
- **Handwriting to maths.** Circle a formula to get LaTeX, typeset in the drawing or added to the note.
- **Engineering diagrams.** 629 symbols for circuits, networks, power, control and more; wires that route themselves; 15 templates.
- **Select and sticky notes.** Move, resize, turn, recolour and edit anything; notes in six colours.
- **Edit later.** Hover any drawing in a note and click **Edit on iPad**.
- **Nothing lost.** The iPad keeps your ink if the connection drops, and pairing always needs your approval.

### Write and sketch

<p align="center">
  <img src="docs/media/tools.gif" alt="The InkBridge drawing page on an iPad: straight lines drawn with the shape tool, handwritten labels with the pen, then a red ellipse and arrow, a yellow highlight, the eraser with undo and redo, and the grid switched off and on." width="100%">
</p>

Pen ink follows pressure, and shapes (line, arrow, box, ellipse) come out straight. Each tool remembers its own colour and thickness. *Auto* ink is dark on light themes and light on dark ones. Fingers pan and zoom, and are ignored while the Pencil is writing.

### Handwriting to text

<p align="center">
  <img src="docs/media/handwriting.gif" alt="Circling the handwritten word Master with the Aa tool: a panel shows Master, a handwriting font is chosen and the ink becomes neat text; the same for PC-1. Then the PC-1 text is tapped and given another handwriting font." width="100%">
</p>

Circle words with **Aa**. The handwriting recognizer built into Windows reads them, offline. Correct a word if needed, pick one of four handwriting fonts, and apply. Undo brings your strokes back; tap the text later to change its words, font or size.

### Handwriting to maths

<p align="center">
  <img src="docs/media/maths.gif" alt="Side by side: the iPad and the note in Obsidian. Omega equals 2 pi f is handwritten and circled with the sum tool; the panel shows the LaTeX and the note gets a $$ block that Obsidian renders as an equation. The handwriting is replaced by the typeset equation. Then the integral from 0 to 1 of x dx is written, read and added the same way, and Finish saves the drawing with both equations in the note." width="100%">
</p>

Circle a formula with **∑** to get LaTeX: fractions, integrals, derivatives, roots, powers and indices, Greek letters and matrices. Check it, then **Add to note**: it moves into the note as a `$$` block and leaves the drawing (Undo brings the ink back; a drawing with nothing else in it adds no picture). Or **Replace** the ink with the typeset equation, or copy the LaTeX. Double-tap an equation to change it later.

Recognition runs on your computer with a model that InkBridge downloads once (134 MB) the first time it starts. Typing LaTeX works without it. See [Privacy and security](#privacy-and-security) for what is downloaded.

### Circuits and diagrams

<p align="center">
  <img src="docs/media/circuit.gif" alt="Building an RC low-pass filter: the library sidebar opens, a voltage source, resistor, capacitor and two grounds are found by search and placed on the grid, the Wire tool joins them pin to pin with right-angled wires, and the parts get the values 10 kΩ, 100 nF and 5 V." width="100%">
</p>

Open the library (**⋯ → Library**, or <kbd>L</kbd>), search or browse a shelf, then tap a symbol and tap the page. Parts snap to the grid and number themselves (R1, C1, U1 …). The **Wire** tool joins pins with right-angled wires that stay attached when parts move, turn or flip. Select a part to set its label and value.

<p align="center">
  <img src="docs/media/networks.gif" alt="A network diagram from the Network shelf: cloud, firewall, router, switch, wireless access point, desktop, laptop and NAS are placed, linked port to port with the Wire tool, and given the values Internet, Gateway and 192.168.1.50. Moving the access point re-routes its link." width="100%">
</p>

Network diagrams work the same way: routers, switches, firewalls, access points, servers, storage and clients, linked port to port.

<p align="center">
  <img src="docs/media/templates.gif" alt="The Templates shelf: one tap each places a complete buck converter, a direct-on-line motor starter, a microcontroller architecture, a small office network, a half adder and a feedback control loop." width="100%">
</p>

**Templates** place a complete circuit or diagram in one tap, with every part still editable.

<details>
<summary><b>Symbol library and templates</b></summary>

| Field | Symbols | Includes |
|---|---:|---|
| Analog electronics | 121 | Passives, diodes and transistors, amplifiers, sources and grounds, meters, filters |
| Digital electronics | 91 | Logic gates (IEC and ANSI), flip-flops, multiplexers, counters, arithmetic, memory |
| Microprocessors and embedded | 90 | Processors, programmable logic, boards and modules, sensors, interfaces, actuators |
| Electrical engineering | 83 | Transformers, motors, relays and contactors, protection, PLC and ladder, distribution |
| Power electronics | 42 | Power semiconductors, converters, drives, bridges, storage |
| Networking and telecom | 100 | Network and end devices, servers, infrastructure, wireless and WAN, optical |
| System engineering | 102 | Block diagrams, control systems, signal-flow graphs, timing diagrams, flowcharts, state machines |

**Templates:** inverting amplifier, RC low-pass filter, voltage divider, LED with series resistor, buck converter, bridge rectifier with smoothing, direct-on-line motor starter, start/stop seal-in ladder, half adder, microcontroller architecture, small office network, digital communication system, closed-loop control system, flowchart, state machine.

Where IEC and ANSI/IEEE drawings differ (resistors, logic gates, switches and others), both are included, and an **All / IEC / ANSI** switch shows one set. The symbols follow the conventions of IEC 60617 and IEEE 315 / ANSI Y32.2; they were drawn for InkBridge, not copied from those standards or other symbol sets.

</details>

### Select and sticky notes

<p align="center">
  <img src="docs/media/select.gif" alt="A yellow sticky note from the library: text is typed, it is recoloured pink and widened by its side handle. Then the word Master is circled with Select, moved, resized from a corner, turned with the round handle and recoloured blue. Finally the note is double-tapped and edited." width="100%">
</p>

Tap or circle anything to select it. Drag to move it, a corner to resize, a side to stretch ink or widen a note, and the round handle to turn it. The selection bar offers colour, turn, mirror, bring to front, duplicate and delete. Double-tap to edit text, notes, equations and part labels. Sticky notes are on the library's **Notes** shelf.

### Edit any drawing later

Hover a drawing in a note (Live Preview or Reading view) and click **Edit on iPad**. Its strokes, parts and text open on the iPad exactly as you left them. A renamed picture is still recognised, and InkBridge offers to restore its name.

## How it works

<p align="center"><img src="docs/images/how-it-works.png" alt="The iPad connects over your Wi-Fi or Tailscale to Obsidian on your computer. The InkBridge plugin runs a small local server, and each drawing lands in your note as an SVG plus an editable JSON file." width="100%"></p>

The plugin runs a small web server inside Obsidian. The iPad opens it in Safari and can be added to the Home Screen like an app. You pair it once; after that it reconnects by itself.

## Install

In Obsidian, open **Settings → Community plugins → Browse**, search for **InkBridge**, then select **Install** and **Enable**.

The first time it starts, InkBridge downloads its maths model (134 MB, once). You can turn this off in its settings.

| Requirement | |
|---|---|
| **Computer** | Obsidian desktop 1.13 or later. Tested on Windows 11; macOS and Linux are untested. |
| **iPad** | Safari on a recent iPadOS, on the same network as the computer, or connected through [Tailscale](docs/SETUP.md). |
| **Pen** | Apple Pencil, or any stylus; a finger works too. |
| **Handwriting to text** | Windows, which provides the recognizer. |

<details>
<summary><b>Manual install or build from source</b></summary>

**Manual install:** download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/amnxlab/InkBridge/releases/latest), put them in `<your vault>/.obsidian/plugins/inkbridge/`, then enable **InkBridge** in *Settings → Community plugins*.

**From source (Windows):**

```powershell
git clone https://github.com/amnxlab/InkBridge.git
cd InkBridge
npm install
npm run build
.\scripts\install.ps1 -Vault "D:\Notes\MyVault" -Enable -Hotkey
```

| Flag | Effect |
|---|---|
| `-Vault <path>` | Copies the plugin into the vault and downloads the maths model. Never touches notes. |
| `-Folder <path>` | Vault folder for drawings (default `InkBridge`). |
| `-Enable` | Turns the plugin on in that vault. |
| `-Hotkey` | Binds <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd> to *Start writing*, if that combination is free. |
| `-NoMath` | Skips the maths model download. |
| `-UpdateAll` | Updates every vault that already has InkBridge. |

</details>

## Set up the iPad

<p align="center"><img src="docs/images/pairing.png" alt="Left: the Pair a new device dialog in Obsidian with the address to open and a 6-digit code. Right: the pairing card on the iPad." width="92%"></p>

1. In Obsidian, run **InkBridge: Pair new device** from the Command palette. The dialog shows an address such as `http://192.168.1.50:8765`.
2. On the iPad, open that address in **Safari** and tap **Share → Add to Home Screen**.
3. Open **InkBridge** from the Home Screen, name the iPad and tap **Pair**.
4. If the 6-digit code matches the one in Obsidian, select **Approve**.

> [!TIP]
> Pair from the Home Screen icon, not a Safari tab, because the Home Screen app keeps its own storage. A fixed address for your computer (a DHCP reservation on your router) keeps the icon working. For other networks, see [Setup](docs/SETUP.md).

## Use

1. Open InkBridge on the iPad. It connects and shows the note you are in.
2. Put the cursor where the drawing belongs, then start a drawing: press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd> (once you have set it, see below), right-click → **Start writing on the iPad**, click the pen icon in the ribbon, run the command **InkBridge: Start writing**, or tap **New drawing here** on the iPad.
3. Write, then tap **Finish** and keep typing. **⋯ → Finish and start the next drawing** adds the next one just below.

> [!TIP]
> **Set the hotkey once:** *Settings → Hotkeys*, search for **InkBridge: Start writing**, select **+** and press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>. InkBridge doesn't set a hotkey by itself, so that it never takes over one you already use; `install.ps1 -Hotkey` sets it for you when it is free. On a Mac, pick another combination: <kbd>Cmd</kbd>+<kbd>Option</kbd>+<kbd>I</kbd> opens Obsidian's developer tools.

The status bar shows the connection (`✎ iPad connected`, `✎ Drawing → note.md`); click it for details.

<details>
<summary><b>Commands</b></summary>

| Command | What it does |
|---|---|
| Start writing | Inserts a drawing at the cursor and opens it on the iPad (suggested hotkey <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>) |
| Edit drawing | Reopens the drawing on the cursor line |
| Connection status | Server address, devices, the current drawing |
| Pair new device | Opens a 5-minute pairing window |
| Disconnect device | Disconnects or removes a paired device |
| Finish / Cancel current drawing | Saves or discards from Obsidian, for example if the iPad is unavailable |
| Insert unplaced drawing here | Places a drawing whose embed was deleted, or a recovered copy |

</details>

<details>
<summary><b>iPad tools and keyboard shortcuts</b></summary>

| Tool | Key | |
|---|:---:|---|
| Select | <kbd>V</kbd> | Tap or circle to select |
| Pen | <kbd>P</kbd> | Ink that follows pen pressure, when the pen reports it |
| Highlighter | <kbd>H</kbd> | Wide, transparent ink behind your writing |
| Shapes | <kbd>S</kbd> | Line, arrow, box, ellipse; tap the tool again to switch |
| Eraser | <kbd>E</kbd> | Removes whole strokes, shapes or text |
| Wire | <kbd>W</kbd> | Pin to pin, right-angled; tap again for arrowheads |
| Aa | <kbd>R</kbd> | Handwriting to text |
| ∑ | <kbd>M</kbd> | Handwriting to maths |
| Library | <kbd>L</kbd> | Symbols, templates and sticky notes |

Also: undo and redo, thickness from 0.5 to 24, a custom colour, zoom, and a hand button that lets fingers draw.

</details>

## Your files

<p align="center"><img src="docs/images/themes.png" alt="The same note in Obsidian's dark and light themes; the drawing's ink adapts to each." width="100%"></p>

Starting a drawing adds one line to your note, an ordinary image embed:

```markdown
![[InkBridge/ink_mywn4wqqjz.svg]]
```

Each drawing is two files in the `InkBridge` folder (configurable in *Settings → InkBridge*):

| File | Purpose |
|---|---|
| `ink_mywn4wqqjz.svg` | The picture shown in the note. A standard SVG, so it displays without the plugin and in other apps. |
| `ink_mywn4wqqjz.json` | The editable drawing: strokes, text, parts and wires. Keep it next to the SVG; without it the picture still shows but can't be edited. |

InkBridge changes your note only when it adds that line. After that it updates only these two files, and it still finds the drawing if you rename or move the note. If the connection drops or Obsidian closes mid-drawing, the iPad keeps the ink and Obsidian restores it.

## Privacy and security

- **Local only.** InkBridge runs a server inside Obsidian on port 8765 for your iPad. It answers only devices on your local network or Tailscale and refuses public internet addresses. No account, no telemetry, nothing uploaded.
- **One download.** The maths model is downloaded once, right after install, from huggingface.co and cdn.jsdelivr.net. Each file is pinned to an exact version and checked against its SHA-256 hash before use. You can turn it off in *Settings → InkBridge → Handwriting to maths (LaTeX)*.
- **Pairing.** A new device needs your approval in Obsidian with a matching code. Every connection authenticates, and the iPad sees only the current note's name and the drawing being edited.
- **Files outside your vault.** Paired devices are stored in `~/.inkbridge/` (Windows: `%USERPROFILE%\.inkbridge`) so one pairing works in every vault. Only hashes of device keys are kept.
- **Programs it starts.** Handwriting to text starts Windows PowerShell to use the Windows recognizer. The script is fixed in the plugin and receives only stroke coordinates. It runs only when you use **Aa**, and can be turned off.

> [!IMPORTANT]
> By default the connection is plain HTTP: authenticated, but **not encrypted**. Use InkBridge on networks you trust (home Wi-Fi or Tailscale), or set up the optional HTTPS mode. Never forward port 8765 on your router. See [Security](docs/SECURITY.md).

<details>
<summary><b>Downloaded files</b></summary>

Saved in `.obsidian/plugins/inkbridge/math/`:

| File | What it is | Source | SHA-256 |
|---|---|---|---|
| `encoder_model.onnx` (87.5 MB) | [pix2text-mfr 1.5](https://huggingface.co/breezedeus/pix2text-mfr-1.5) encoder, MIT | huggingface.co, commit `1cef9f0` | `080a3f66…37f610b` |
| `decoder_model.onnx` (32.0 MB) | pix2text-mfr 1.5 decoder, MIT | huggingface.co, commit `1cef9f0` | `917deb98…e692f2a` |
| `tokenizer.json` (0.1 MB) | pix2text-mfr 1.5 vocabulary, MIT | huggingface.co, commit `1cef9f0` | `4ffbeb21…a32758a` |
| `ort-wasm-simd-threaded.wasm` (14.8 MB) | WebAssembly runtime of [ONNX Runtime Web](https://onnxruntime.ai/) 1.31.1 (Microsoft, MIT); the JavaScript part is bundled in the plugin | cdn.jsdelivr.net, `onnxruntime-web@1.31.1` | `4b884c20…cda001d` |

The WebAssembly file is too large to ship inside the plugin. It runs in a Web Worker that only reads equations. Full hashes are in [`src/math/model.ts`](src/math/model.ts). Nothing else is downloaded, and nothing updates itself.

</details>

## Status

Version 0.4. Automated tests run the plugin inside real Obsidian, the iPad page in a browser with simulated pen input, and the real Windows recognizer. On a real iPad, pairing, drawing, live sync and Finish have been used by the author.

Not yet verified:
- The full [manual iPad checklist](docs/MANUAL_IPAD_TESTS.md), such as palm rejection and latency.
- Apple Pencil pressure: the stylus used so far has no pressure sensor.
- Handwriting to maths with real handwriting (tested with synthetic handwriting: 7 of 8 formulas read exactly).
- macOS and Linux.

Details: [Implementation status](docs/IMPLEMENTATION_STATUS.md). The demos are recorded from the real plugin; see [how they were made](docs/images/README.md).

## FAQ

<details><summary><b>Can it connect over Bluetooth?</b></summary>

No. Safari on iPad cannot use Bluetooth from a web page. Use Wi-Fi, or Tailscale when the iPad and computer are on different networks.

</details>

<details><summary><b>Does it work away from home?</b></summary>

Yes, with [Tailscale](docs/SETUP.md), a private network between your own devices. Don't open port 8765 to the internet.

</details>

<details><summary><b>Can I use it in several vaults?</b></summary>

Yes. Install it in each vault; one pairing covers them all. If two vaults are open, the one where you start a drawing gets the iPad.

</details>

<details><summary><b>Do drawings need the plugin to display?</b></summary>

No. They are standard SVG files and display wherever your notes show images. The plugin is needed only to edit them.

</details>

## Documentation

[Setup and networks](docs/SETUP.md) · [Security](docs/SECURITY.md) · [Troubleshooting](docs/TROUBLESHOOTING.md) · [Manual iPad tests](docs/MANUAL_IPAD_TESTS.md) · [Architecture](docs/ARCHITECTURE.md) · [Implementation status](docs/IMPLEMENTATION_STATUS.md) · [Changelog](CHANGELOG.md)

<details>
<summary><b>Development</b></summary>

```powershell
npm run typecheck
npm test                 # unit and integration tests
npm run poc              # the server without Obsidian, to try the iPad page on its own
npm run e2e:companion    # the iPad page in headless Edge with simulated pen input
npm run e2e:obsidian     # an isolated copy of Obsidian on a test vault
npm run demos            # records the README GIFs from the real plugin
```

</details>

## Credits and license

InkBridge is made by [AMNLAB](https://github.com/amnxlab) and released under the [MIT license](LICENSE). The diagram symbols and templates were drawn for InkBridge and are covered by the same license.

Bundled fonts, under the [SIL Open Font License 1.1](assets/fonts/): Kalam (Indian Type Foundry), Caveat (The Caveat Project Authors), Patrick Hand (Patrick Wagesreiter) and Indie Flower (Kimberly Geswein). Built with [perfect-freehand](https://github.com/steveruizok/perfect-freehand), [opentype.js](https://github.com/opentypejs/opentype.js) and [ws](https://github.com/websockets/ws) (MIT). Maths typesetting uses [MathJax](https://www.mathjax.org/) (Apache-2.0) and recognition uses [ONNX Runtime Web](https://onnxruntime.ai/) (MIT), both bundled. The downloaded model is [pix2text-mfr 1.5](https://huggingface.co/breezedeus/pix2text-mfr-1.5) by Breezedeus (MIT); its LaTeX clean-up follows [LaTeX-OCR](https://github.com/lukas-blecher/LaTeX-OCR) (MIT).

Obsidian is a trademark of Dynalist Inc. iPad and Apple Pencil are trademarks of Apple Inc. InkBridge is an independent project, not affiliated with either company.
