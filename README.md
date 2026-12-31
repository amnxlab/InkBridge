<p align="center">
  <img src="docs/images/banner.png" alt="InkBridge, by AMNLAB: write on your iPad with Apple Pencil, and it appears in your Obsidian note, live." width="100%">
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/github/manifest-json/v/amnxlab/InkBridge?label=version&color=f7d57e">
  <img alt="Obsidian 1.13+ desktop" src="https://img.shields.io/badge/Obsidian-1.13%2B%20desktop-7c3aed">
  <img alt="Tested on Windows 11" src="https://img.shields.io/badge/tested%20on-Windows%2011-2563eb">
  <img alt="MIT license" src="https://img.shields.io/github/license/amnxlab/InkBridge?color=2fbf71">
</p>

<p align="center">
  <b>Put the cursor in a note, press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>, and write on your iPad.</b><br>
  The drawing appears at the cursor while you write, and you can edit it later.
</p>

<p align="center">
  <img src="docs/images/hero.png" alt="Left: a diagram handwritten with a Pencil on an iPad. Right: the same drawing inside an Obsidian note, between two paragraphs of text." width="100%">
</p>
<p align="center"><sub>Left: written with a Pencil on a real iPad. Right: the same strokes in an Obsidian note.</sub></p>

## Why InkBridge?

Typing is great for prose, but slow for diagrams, formulas and quick sketches. The usual workaround is to draw in another app, export, move the file and embed it, and by then you have lost your train of thought.

InkBridge turns your iPad into a wireless writing pad for the note you are editing. There is nothing to export and nothing to sync: no QR codes, no cloud and no account, and the vault never goes to the iPad.

## Features

- **Live.** Each stroke shows up in the note a moment after you lift the pen.
- **At the cursor.** The drawing is inserted where you were typing, and the cursor moves below it so you can keep typing.
- **Start from either side.** Press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>, right-click in the note, use the ribbon, or tap **New drawing here** on the iPad. **Finish and start the next drawing** keeps you writing.
- **Tools.** Pen, highlighter, shapes (line, arrow, box, ellipse) and eraser, with 16 colours plus a custom colour and any thickness. Undo and redo.
- **Type text.** Tap anywhere and type with the iPad keyboard, in one of four handwriting fonts. Put it on a **sticky note** with one tap.
- **Select.** Circle or tap anything to move it, resize it, recolour it, duplicate it or delete it.
- **Handwriting to neat text** (Windows). Circle words you wrote and they become tidy, still hand-written-looking text. More on this [below](#handwriting-to-text).
- **Editable later.** Put the cursor on a drawing and run *Edit drawing*: your strokes come back on the iPad.
- **Light and dark.** *Auto* ink is dark on light themes and light on dark themes.
- **Nothing gets lost.** If Wi-Fi drops or Obsidian closes, the iPad keeps your ink and sends it when the connection is back.
- **Private.** Everything stays on your own network. See [Privacy and security](#privacy-and-security).

## How it works

<p align="center"><img src="docs/images/how-it-works.png" alt="The iPad connects over your Wi-Fi or Tailscale to Obsidian on your computer. The InkBridge plugin runs a small local server, and each drawing lands in your note as an SVG plus an editable JSON file." width="100%"></p>

The plugin runs a small web server inside Obsidian. Your iPad opens it in Safari, so there is no app to install, only a Home Screen icon. Pair the iPad once; after that it reconnects by itself.

## Requirements

| | |
|---|---|
| **Computer** | Obsidian desktop 1.13 or later. Tested on Windows 11; macOS and Linux should work but are untested. |
| **iPad** | Safari on a recent iPadOS, on the same network as the computer (or connected through [Tailscale](docs/SETUP.md)). |
| **Pen** | Apple Pencil is the intended pen. You can also draw with a finger. |
| **Handwriting to text** | Windows only (it uses the recognizer built into Windows). |

## Install

**From the Community plugins directory:** InkBridge is not listed there yet. Once it is: *Settings → Community plugins → Browse*, search for **InkBridge**, then select **Install** and **Enable**.

**Manually:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/amnxlab/InkBridge/releases/latest).
2. Create the folder `<your vault>/.obsidian/plugins/inkbridge/` and put the three files in it.
3. In Obsidian: *Settings → Community plugins*, then turn on **InkBridge**.
4. Optional: *Settings → Hotkeys*, search for "InkBridge: Start writing" and set <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>. InkBridge does not set a hotkey for you.

The `inkbridge` folder holds everything (the plugin, the iPad page and the fonts), so you can copy it into another vault's `.obsidian/plugins/` folder. Your iPad stays paired: pairing belongs to the computer, not the vault.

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
| `-Vault <path>` | Copies the plugin into `<vault>\.obsidian\plugins\inkbridge\`. Never touches notes. |
| `-Folder <path>` | Vault folder for drawings (default `InkBridge`). |
| `-Enable` | Turns the plugin on in that vault. |
| `-Hotkey` | Binds <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd> to *Start writing*, only if that key combination is free. |
| `-UpdateAll` | Updates every vault that already has InkBridge. |

</details>

## Set up the iPad (once)

<p align="center"><img src="docs/images/pairing.png" alt="Left: the Pair a new device dialog in Obsidian with the address to open and a 6-digit code. Right: the pairing card on the iPad." width="92%"></p>

1. In Obsidian, open the Command palette and run **InkBridge: Pair new device**. The dialog shows an address such as `http://192.168.1.50:8765`.
2. On the iPad, open that address in **Safari**, then tap **Share → Add to Home Screen**.
3. Open **InkBridge from the Home Screen**, name the iPad and tap **Pair**.
4. Check that the 6-digit code matches the one in Obsidian, then select **Approve**.

> [!TIP]
> Pair from the Home Screen icon, not from a Safari tab: the Home Screen app keeps its own storage. Give your computer a fixed address on your router (a DHCP reservation) so the icon keeps working. If the iPad and the computer are on different networks, see [Setup](docs/SETUP.md).

## Write

<p align="center"><img src="docs/images/ipad-ready.png" alt="The InkBridge page on a real iPad: connected, and showing which note the next drawing goes to." width="72%"></p>

1. Open Obsidian, then open InkBridge on the iPad. It connects by itself and shows which note you are in.
2. Put the cursor where the drawing belongs and press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>I</kbd>. You can also right-click and choose **Start writing on the iPad**, click the pen in the ribbon, or tap **New drawing here** on the iPad.
3. Write. Your strokes appear in the note as you go.
4. Tap **Finish** on the iPad and keep typing. For several drawings in a row, use **⋯ → Finish and start the next drawing**: the next one goes just below.

<p align="center"><img src="docs/images/live-preview.png" alt="Obsidian while a drawing is in progress: the strokes drawn so far are already in the note, inside a dashed outline." width="92%"></p>

To change a drawing later, right-click it and choose **Edit drawing on the iPad**, or put the cursor on it and run **InkBridge: Edit drawing**.

## iPad tools

<p align="center"><img src="docs/images/tools.png" alt="Three toolbar menus: a 16-colour palette with a custom colour, a thickness slider with presets and a preview, and a shape picker with line, arrow, box and ellipse." width="100%"></p>

| Tool | Key | |
|---|:---:|---|
| Select | <kbd>V</kbd> | Circle things, or tap one, to pick them. Drag to move; drag the corner dot to resize. The bar that appears can recolour, duplicate (<kbd>Cmd</kbd>+<kbd>D</kbd>) or delete (<kbd>Delete</kbd>). <kbd>Cmd</kbd>+<kbd>A</kbd> picks everything. |
| Pen | <kbd>P</kbd> | Ink that follows pen pressure, when the pen reports it. |
| Highlighter | <kbd>H</kbd> | Wide, see-through ink that sits under your writing. |
| Shapes | <kbd>S</kbd> | Line, arrow, box and ellipse: drag from one corner to the other. Tap the tool again to switch shape. |
| Eraser | <kbd>E</kbd> | Removes whole strokes, shapes or text. |
| Type | <kbd>T</kbd> | Tap where the text goes and type. Pick a font and size, or **Sticky note**, in the bar above. Tap a text to change it; empty it to remove it. Works with a finger tap too. |
| Aa | <kbd>R</kbd> | Handwriting to text (see below). |

- **Colours:** *Auto* plus 16 colours and a custom colour. Your four most recent colours stay in the toolbar.
- **Thickness:** a slider from 0.5 to 24 with presets. Each tool remembers its own colour and thickness.
- **Also:** undo/redo, an engineering grid, zoom, and a hand button that lets fingers draw. By default fingers pan and zoom, and touches are ignored while the Pencil writes.
- The toolbar fits every iPad, in portrait and landscape.

## Handwriting to text

<p align="center"><img src="docs/images/handwriting-to-text.png" alt="Before: the labels Master, slave, PC-1 and PC-2 handwritten. After: the same labels as neat hand-lettered text; the boxes and arrow stay as drawn." width="100%"></p>

Pick **Aa** and circle words you wrote. A panel shows what was read:

<p align="center"><img src="docs/images/text-panel.png" alt="The handwriting-to-text panel: the recognised word, a word chip with other readings, four font choices, a size slider, and Replace with text." width="62%"></p>

- Fix the text if needed, or tap a word to pick another reading.
- Choose a font: Kalam, Caveat, Patrick Hand or Indie Flower.
- Set the size. It starts at the height of your handwriting.
- **Replace with text** swaps your strokes for the text. One undo brings them back.

Each letter varies slightly in size, tilt and spacing, so the result looks written rather than typed. The note shows it the same way on every device, and the text stays editable: tap it with **Aa**.

Recognition runs offline on your computer, with the handwriting recognizer built into Windows. It reads the languages Windows supports for handwriting on your computer; it has been tested in English. The **Aa** tool only appears when the computer can recognise handwriting, and you can turn it off in *Settings → InkBridge*.

## What lands in your vault

<p align="center"><img src="docs/images/themes.png" alt="The same note in Obsidian's dark and light themes; the drawing's ink adapts to each." width="100%"></p>

When you start a drawing, InkBridge adds **one line** to your note, at the cursor. It is an ordinary Obsidian image embed, so it looks like this in the note's source (each drawing gets its own random name):

```markdown
![[InkBridge/ink_mywn4wqqjz.svg]]
```

The drawing itself is saved as two files in the `InkBridge` folder of your vault (you can choose another folder in *Settings → InkBridge*):

| File | What it is |
|---|---|
| `ink_mywn4wqqjz.svg` | The picture the note shows. A normal SVG image, so it still displays if the plugin is turned off or the vault is opened elsewhere. |
| `ink_mywn4wqqjz.json` | The editable drawing: strokes, colours and text. InkBridge uses it when you open the drawing again. |

Your note is changed only that once, when the drawing starts. After that, InkBridge only updates these two files. Because the name is unique, InkBridge still finds the drawing after you rename or move the note.

## Commands

| Command | What it does |
|---|---|
| Start writing | Inserts a drawing at the cursor and opens it on the iPad |
| Edit drawing | Reopens the drawing on the cursor line |
| Connection status | Server address, devices, the current drawing |
| Pair new device | Opens a 5-minute pairing window |
| Disconnect device | Disconnects or revokes a device |
| Finish current drawing | Saves from Obsidian, for example if the iPad is gone |
| Cancel current drawing | Discards the current drawing (asks first if it has ink) |
| Insert unplaced drawing here | Places a drawing whose embed was deleted, or a recovered copy |

All commands start with "InkBridge:" in the Command palette. The status bar shows the state (`✎ iPad connected`, `✎ Drawing → note.md`); click it for the status panel.

## Privacy and security

**Network use.** InkBridge runs a server inside Obsidian on port 8765 so your iPad can reach it. It answers only devices on your local network or Tailscale: requests from public internet addresses are refused. It contacts no remote service, has no telemetry, and needs no account.

**Files outside your vault.** Paired devices are stored in `~/.inkbridge/devices.json` (Windows: `%USERPROFILE%\.inkbridge`), so one pairing works in every vault. The file holds device names and hashes of their keys, never the keys themselves. `~/.inkbridge/local.key` lets two open vaults hand the connection to each other.

**Programs it starts.** Handwriting to text starts Windows PowerShell to use the recognizer built into Windows. The script is fixed inside the plugin, and the iPad sends only stroke coordinates (numbers). It runs only when you use the **Aa** tool, and you can turn it off.

**What protects your vault.**
- Pairing needs your approval in Obsidian, with a matching code.
- Every connection must authenticate first, and all input is checked.
- The iPad never sees your notes: only the current note's name and the drawing being edited.

> [!IMPORTANT]
> By default the connection is plain HTTP: authenticated, but **not encrypted**. Use InkBridge on networks you trust (such as your home Wi-Fi or Tailscale), or set up the optional HTTPS mode. Never forward port 8765 on your router. Details: [Security](docs/SECURITY.md).

## Status

InkBridge is new (version 0.3). Automated tests cover the plugin inside real Obsidian, the iPad page in a browser with simulated pen input, and the real Windows recognizer. On a real iPad, pairing, drawing with a Pencil, live sync and Finish have worked.

Still open:
- The full [manual iPad checklist](docs/MANUAL_IPAD_TESTS.md) (palm rejection, latency, long-term Home Screen use).
- Pressure on real hardware: the pen used so far (a third-party Pencil-compatible stylus) has no pressure sensor, so ink had an even width, as expected. Pressure with an Apple Pencil is untested.
- The 0.3 tools (Select, Type, sticky notes, New drawing from the iPad) are tested in a browser, not yet on an iPad.
- macOS and Linux are untested, and handwriting to text needs Windows.

Details: [Implementation status](docs/IMPLEMENTATION_STATUS.md).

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
npm run screenshots      # README screenshots and images (docs/images)
```

</details>

## Credits and license

InkBridge is made by [AMNLAB](https://github.com/amnxlab) and released under the [MIT license](LICENSE).

Bundled fonts, all under the [SIL Open Font License 1.1](assets/fonts/): Kalam (Indian Type Foundry), Caveat (The Caveat Project Authors), Patrick Hand (Patrick Wagesreiter) and Indie Flower (Kimberly Geswein). Built with [perfect-freehand](https://github.com/steveruizok/perfect-freehand), [opentype.js](https://github.com/opentypejs/opentype.js) and [ws](https://github.com/websockets/ws), all MIT licensed.

Obsidian is a trademark of Dynalist Inc. iPad and Apple Pencil are trademarks of Apple Inc. InkBridge is an independent project and is not affiliated with either company.
