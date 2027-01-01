# Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Safari: "cannot connect to the server" | Server off, wrong IP, firewall, or the PC is on a *Public* network profile | Obsidian status bar shows `✎ InkBridge off`? Then *Connection status → Start*. Check the address in the pairing dialog. Allow Obsidian in Windows Firewall (Private); see SETUP.md §3. Test from the PC: `http://localhost:8765` should load the app. |
| `localhost:8765` loads on the PC, but the iPad still cannot connect | The iPad's Wi-Fi is a different network or VLAN from the PC (guest Wi-Fi, an IoT VLAN, client isolation), so the router never passes the traffic | Either allow the iPad's network to reach the PC on TCP 8765 in your router, or use **Tailscale**: install it on the iPad, sign in to the same tailnet, and open the `100.x.x.x` address from the pairing dialog. If your tailnet policy is default-deny (an `acls` list is present), add a rule letting the iPad reach the PC on that one port, e.g. `{"action": "accept", "src": ["tag:tablet"], "dst": ["<pc-tailscale-ip>/32:8765"]}`. Bluetooth is not an alternative: no iPad browser supports Web Bluetooth. |
| Worked yesterday, not today | The PC's IP changed | Make a DHCP reservation. For now, open the new address and add it to the Home Screen again. |
| "Pairing is closed" on the iPad | The pairing window isn't open | Run *InkBridge: Pair new device* in Obsidian, then tap Pair. |
| The iPad asks to pair again | The Home Screen app's storage was cleared, or you paired in a Safari tab and then opened the icon (separate storage), or the device was revoked | Pair from the Home Screen icon. Local unsaved ink stays on the iPad and syncs after pairing. |
| Red "Offline" banner | Wi-Fi drop, PC asleep, Obsidian closed | Keep drawing: the ink is stored on the iPad and syncs when the connection returns. Reconnect is automatic, and immediate when you switch back to the app. |
| `Port 8765 is already in use` | Another app uses the port, or InkBridge in another vault has a drawing in progress | Finish the other vault's drawing, or change *Settings → InkBridge → Port*, then re-add the Home Screen icon. |
| Ctrl+Alt+I does nothing | Hotkey not bound, or it conflicts | *Settings → Hotkeys* → search "InkBridge: Start writing" → set it. On some keyboard layouts Ctrl+Alt acts as AltGr; pick another key. The command palette always works. |
| "A drawing is in progress in X" | One session at a time | Finish or cancel it: on the iPad, or *Connection status → Finish here / Cancel*. If nothing has been drawn yet, Start writing simply moves the empty drawing to the new cursor position. |
| iPad banner "Paused — this drawing was taken out of the note" | The drawing's embed line was deleted from the note (or the note was deleted) while drawing | Undo in the note to keep drawing. Or tap Finish: the drawing is kept as an unplaced drawing (*Insert unplaced drawing here* puts it back), or discarded if it is empty. |
| "Failed to move … to the system trash" | The vault is on a network drive (a mapped NAS share), where Windows has no Recycle Bin, and a drawing with ink was cancelled or removed | Nothing is lost: the file stays in the drawings folder. To make deleting work there, set *Settings → Files and links → Deleted files* to *Move to Obsidian trash (.trash folder)*. Since 0.4.2, empty drawings no longer cause this. |
| "the drawing's place in the note is gone" | The embed line was deleted while drawing | The drawing is saved. Put the cursor where it belongs → *InkBridge: Insert unplaced drawing here*. |
| "changed elsewhere … saved as ink_xxx" | Conflict: the drawing was committed from somewhere else while you edited | Both versions are kept. Insert the copy with *Insert unplaced drawing here*, or delete whichever you don't want. |
| Drawing shows the dashed "draw on your iPad" box | The session started but nothing was drawn and it wasn't finished, or Obsidian closed mid-drawing | Open the iPad app (the session resumes), or *Connection status → Cancel*. |
| After a crash: "unfinished drawing restored" | Recovery from the autosave draft (`.obsidian/plugins/inkbridge/drafts/session.json`) | Open the iPad app to continue, or *Finish here*. |
| Ink is invisible in a note | A fixed colour that matches the background, or the SVG was viewed outside Obsidian | Use *Auto* ink: it follows the light/dark theme. Outside Obsidian it follows the OS colour scheme. |
| Strokes feel laggy | Weak Wi-Fi does not affect drawing: strokes render locally, and only finished strokes are sent | If the *iPad itself* lags, close other Safari tabs, use the fine or medium pen, and check Low Power Mode. Report the iPad model and iPadOS version. |
| Palm draws / finger draws | The hand toggle is set to "fingers draw" | Tap the ✋ button: fingers pan/zoom and only the Pencil draws. |

## Where things are

| Item | Location |
|---|---|
| Plugin files | `<vault>\.obsidian\plugins\inkbridge\{main.js, manifest.json, styles.css, data.json}` |
| Per-vault settings + unplaced list | `…\inkbridge\data.json` |
| Crash-recovery draft | `…\inkbridge\drafts\session.json` (only while a drawing is open) |
| Paired devices (all vaults) | `%USERPROFILE%\.inkbridge\devices.json` (token hashes only) |
| Drawings | the folder from *Settings → InkBridge → Drawings folder* (default `InkBridge`) |

Logs: in Obsidian, open Developer Tools (Ctrl+Shift+I) → Console, and filter for `InkBridge`.
