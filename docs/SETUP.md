# Connection setup guide

## 1. Install and enable the plugin

See the README. For example:

```powershell
.\scripts\install.ps1 -Vault "D:\Notes\MyVault" -Folder "Attachments/InkBridge" -Enable -Hotkey
```

Restart Obsidian. *Settings → InkBridge* now shows **Server enabled ✓** and an **Address for the iPad**.

If Obsidian lists the plugin but it is off: *Settings → Community plugins* → turn on community plugins if needed → enable **InkBridge**.

## 2. Give the PC a stable address

The Home Screen icon remembers one exact address (`http://IP:port`). If the PC's IP changes, the icon stops finding it.

- **Recommended:** a DHCP reservation for the PC on your router. On MikroTik: *IP → DHCP Server → Leases → (PC) → Make Static*.
- Optional: a local DNS name for the PC (router or AdGuard). Use it only together with HTTPS (see SECURITY.md); InkBridge does not depend on host-name resolution.
- `.local` (mDNS) names are accepted in the Host check. Windows does not always answer mDNS reliably, so the IP address is the dependable choice.

The pairing dialog lists every address. The LAN one (`192.168.x.x` / `10.x.x.x`) is shown first. A Tailscale address (`100.x.x.x`) also works when the iPad is on your tailnet.

## 3. Firewall

Windows asks *"Allow Obsidian to communicate on networks?"* the first time the server starts. Allow **Private networks**.

- Check the network profile: *Settings → Network & Internet → (adapter) → Network profile type* should be **Private** at home. On a **Public** profile, Windows blocks the connection unless the rule also allows Public, which is less safe.
- Existing rule: *Windows Defender Firewall → Allow an app* → Obsidian.
- Manual rule (admin PowerShell), private profile and port only:
  ```powershell
  New-NetFirewallRule -DisplayName "InkBridge (Obsidian) 8765" -Direction Inbound -Protocol TCP -LocalPort 8765 -Program "$env:LOCALAPPDATA\Programs\Obsidian\Obsidian.exe" -Profile Private -Action Allow
  ```
- macOS: allow incoming connections for Obsidian when asked (*System Settings → Network → Firewall*).

## 4. Pair the iPad (once)

1. Obsidian: **InkBridge: Pair new device**. The window stays open for 5 minutes.
2. iPad Safari: open the address shown (e.g. `http://192.168.1.50:8765`).
3. **Share → Add to Home Screen → Add.**
4. Open **InkBridge from the Home Screen**, keep or change the name, tap **Pair**.
5. Compare the 6-digit codes, then click **Approve** in Obsidian.

That is the last time you pair. The device stays trusted, **in every vault on this PC**, until you revoke it.

## 5. Daily use

Open Obsidian, then open InkBridge on the iPad. The dot turns green, and the screen shows *Next drawing goes to: <note>*. Press **Ctrl+Alt+I** in a note and write.

## Different networks, or away from home: Tailscale

If the iPad cannot reach the PC (guest Wi-Fi, a separate VLAN, or you are not at home), use [Tailscale](https://tailscale.com), a private network between your own devices:

1. Install Tailscale on the PC and on the iPad, and sign in to the same account (tailnet) on both.
2. Open the pairing dialog in Obsidian. It lists the PC's Tailscale address (`100.x.x.x`); open that one on the iPad.
3. If your tailnet uses access rules (an `acls` list in the policy file), allow the iPad to reach the PC on TCP 8765 only, for example `{"action": "accept", "src": ["tag:tablet"], "dst": ["<pc-tailscale-ip>/32:8765"]}`.

Tailscale encrypts the traffic between your devices, which plain HTTP on Wi-Fi does not. Do not forward port 8765 on your router instead.

## Changing the port

*Settings → InkBridge*: change **Port**, then select **Restart server** (under *Apply connection changes*). The address changes, so open the new address in Safari and add it to the Home Screen again (the old icon points at the old port). The pairing itself stays valid only if the new icon's storage still has it. Usually you pair once more.

## Several vaults

- Install with `install.cmd "<vault path>"` for each vault, or `install.cmd -UpdateAll` after rebuilding.
- All vaults share the pairing and the port. Whichever vault last ran *Start writing* or *Pair* owns the connection. Another open vault hands it over automatically unless it has a drawing in progress.
- The iPad shows the vault name at the top-left, so you always know where the ink goes.
