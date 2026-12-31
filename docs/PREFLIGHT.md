# Preflight: technical feasibility (2026-12-30)

For each assumption the plan depended on, this records what was checked, how, and what it means for the design. "Verified here" means it was exercised on this machine. "Sources" means documentation or bug-tracker evidence; that is not hardware testing.

| # | Question | Finding | How established | Design consequence |
|---|---|---|---|---|
| 1 | Obsidian Plugin API and desktop-only capabilities | Node and Electron APIs exist only on desktop; set `isDesktopOnly: true` when the plugin uses them. Obsidian 1.16 typings expose `Plugin.settings`, `fileManager.trashFile`, `vault.process`, `generateMarkdownLink`, `workspace.iterateAllLeaves`. | Obsidian docs; `obsidian@1.16.0` typings; ran in Obsidian 1.16.2 (installer) | `manifest.json` sets `isDesktopOnly: true`. Vault APIs are used for vault files. |
| 2 | Can a plugin run a local server? | Yes. Plugins run in the desktop renderer with Node `http`/`https`/`net`. Several community plugins do this. | **Verified here**: the server listened on `0.0.0.0:18766` inside Obsidian 1.16.2 and served the companion | `http`/`https` with the bundled `ws` library. The server is closed on unload (verified). |
| 3 | Active editor and insertion APIs | `MarkdownView.editor.getCursor / getLine / replaceRange / setCursor`, `editorCallback` commands | **Verified here** (e2e: embed lands on the line under the cursor; cursor moves below it) | Insertion goes through the editor, so it joins Obsidian's undo history. |
| 4 | Safari/iPadOS Pointer Events, pressure, Pencil | Apple Pencil arrives as `pointerType: "pen"` with `pressure` and `tiltX/Y`. `getCoalescedEvents()` arrived in Safari/iOS 18.2 (earlier versions lack it), and its events may carry a wrong `pointerId` there. Barrel roll / `twist` is not exposed. | Sources: Flutter engine commit for iOS 18.2, WebKit bug 210454, Apple forums. **Not verified on hardware.** | Uses coalesced events when present and matches only the parent event's `pointerId`. Falls back to plain `pointermove`. |
| 5 | Palm rejection and finger behaviour | The browser has no PencilKit-grade palm rejection. Reports exist of Pencil and touch blocking each other. | Sources (Apple forums) | Pencil-only mode by default: touches never draw (they pan or zoom), and touches are ignored while the pen is down. A toggle lets fingers draw. **Needs iPad validation.** |
| 6 | Web app from a local IP | Works: the plugin serves it over plain HTTP from `http://<LAN-IP>:8765`. | **Verified here** with headless Edge over LAN-style HTTP | No external hosting. The address must stay stable (DHCP reservation). |
| 7 | Secure-context restrictions | Without HTTPS: no Service Worker (no offline shell), no `navigator.storage.persist()`, no `crypto.randomUUID` / `crypto.subtle`. Available anyway: `crypto.getRandomValues`, WebSocket, localStorage, Pointer Events. | MDN secure-context lists; code only uses the available APIs | IDs come from `getRandomValues`. The Service Worker and `persist()` are used only when served over HTTPS (optional mode). |
| 8 | Home Screen install and persistence | Add to Home Screen works for any page. A Home Screen web app has **storage separate from Safari's**. Whether Safari's 7-day script-storage cap applies to Home Screen apps is reported inconsistently. | Sources: WebKit bug 181849, WebKit storage-policy post, Apple forums | Pair from the Home Screen icon (stated in the UI and docs). If credentials are ever lost, re-pairing is one tap plus one approval, and local ink is kept. **Long-term persistence needs real-device observation.** |
| 9 | Firewall and local network | Windows Firewall needs an inbound rule for `Obsidian.exe`; Windows prompts the first time Obsidian listens. macOS asks once. On iPadOS 14+ the local-network prompt applies to apps, not Safari pages. | This PC already has inbound-allow rules for `obsidian.exe` (Private + Public) | Documented in SETUP / SECURITY. The plugin also refuses non-private peer addresses itself. |
| 10 | Libraries | `perfect-freehand` 1.2.3 (MIT, pressure-sensitive outlines, also used by tldraw); `ws` 8.23 (de-facto Node WebSocket server). Both maintained. | npm metadata (updated 2026) | The same `perfect-freehand` code renders the canvas and the SVG, so the export looks exactly like what was drawn. |

## Known limitations

- **No native PencilKit behaviour.** No pressure-curve calibration, no Pencil double-tap or squeeze (not exposed to the web), and only browser-level palm rejection.
- **Background connection.** iPadOS suspends Safari and Home Screen apps in the background. "Persistent" here means *remembered pairing + automatic reconnect when opened*. The app reconnects on `visibilitychange`, `pageshow` and `online`.
- **Encryption.** Plain HTTP + WebSocket is authenticated but **not encrypted**. HTTPS needs a certificate the iPad trusts; it is supported but needs setup (see SECURITY.md).
- **Offline launch.** Over plain HTTP the Home Screen app cannot open while Obsidian/the PC is off (no Service Worker). Ink already on the iPad is kept and syncs later.

## Sources

- Obsidian: <https://docs.obsidian.md/Plugins/Getting+started/Mobile+development>, `isDesktopOnly`
- getCoalescedEvents: <https://developer.mozilla.org/docs/Web/API/PointerEvent/getCoalescedEvents>, <https://caniuse.com/mdn-api_pointerevent_getcoalescedevents>, Flutter iOS 18.2 workaround: <https://dart.googlesource.com/external/github.com/flutter/engine/+/23447c4674b0837ada66d29099147e05a695cec4>, <https://bugs.webkit.org/show_bug.cgi?id=210454>
- Pencil in Safari: <https://developer.apple.com/forums/thread/689375>, <https://developer.apple.com/forums/thread/776468>
- Home Screen storage: <https://bugs.webkit.org/show_bug.cgi?id=181849>, <https://webkit.org/?p=14403>, <https://developer.apple.com/forums/thread/710157>
