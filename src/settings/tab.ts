import { App, Notice, PluginSettingTab, type SettingDefinitionItem } from "obsidian";
import type InkBridgePlugin from "../main";
import { MODEL_BYTES, MODEL_HOSTS } from "../math/model";
import { PairingModal } from "../ui/modals";
import { safeFolder, type InkBridgeSettings } from "./settings";

type Key = Extract<keyof InkBridgeSettings, string>;

/** Declarative settings tab (Obsidian 1.13+): rendered, searched and saved by Obsidian. */
export class InkBridgeSettingTab extends PluginSettingTab {
  private reloadingDevices = false;
  private devicesShown = "";

  constructor(app: App, private plugin: InkBridgePlugin) {
    super(app, plugin);
  }

  override getSettingDefinitions(): SettingDefinitionItem<Key>[] {
    const p = this.plugin;
    const s = p.settings;
    const windows = process.platform === "win32";

    const running = p.server?.running === true;
    const address = running
      ? p.addresses().map((a) => a.url).join("\n") || "Running, but no network address was found."
      : p.serverError ?? "The server is stopped.";
    const plainHttp = running && p.server?.secure !== true ? "\nPlain HTTP: paired and authenticated, but not encrypted. Use only on a network you trust." : "";

    const devices = p.store.list();
    this.devicesShown = this.devicesKey();
    const connected = new Set((p.server?.clients() ?? []).map((c) => c.deviceId));
    this.refreshDevices();

    return [
      {
        type: "group",
        heading: "Connection",
        cls: "inkbridge-settings",
        items: [
          {
            name: "Server enabled",
            desc: "Lets your paired iPad connect over the local network. Turn off to stop the server and refuse all connections.",
            render: (setting) => {
              setting.addToggle((t) =>
                t.setValue(s.serverEnabled).onChange(async (v) => {
                  s.serverEnabled = v;
                  await p.saveSettings();
                  if (v) await p.ensureServer(true);
                  else await p.stopServer();
                  this.update();
                }),
              );
            },
          },
          {
            name: "Start server with Obsidian",
            desc: "Off: the server starts the first time you use Start writing or Pair.",
            control: { type: "toggle", key: "autoStart" },
          },
          {
            name: "Port",
            desc: "Default 8765. Select Restart server below to use a new port, then open the new address on the iPad and add it to the Home Screen again.",
            control: {
              type: "number",
              key: "port",
              min: 1024,
              max: 65535,
              step: 1,
              validate: (v) => (Number.isInteger(v) ? undefined : "Use a whole number from 1024 to 65535."),
            },
          },
          {
            name: "Address for the iPad",
            desc: address + plainHttp,
            aliases: ["pair", "url", "ip"],
            render: (setting) => {
              setting.addButton((b) => b.setButtonText("Pair new device…").setCta().onClick(() => new PairingModal(this.app, p).open()));
            },
          },
        ],
      },
      {
        type: "list",
        heading: "Paired devices",
        emptyState: "No paired devices.",
        items: devices.map((d) => ({
          id: d.id,
          name: `${connected.has(d.id) ? "🟢" : "⚪"} ${d.name}`,
          desc: `Paired ${new Date(d.created).toLocaleDateString()}${d.lastSeen ? " · last seen " + new Date(d.lastSeen).toLocaleString() : ""} · shared by all vaults on this computer`,
          searchable: false,
          render: (setting) => {
            setting.addButton((b) =>
              b.setButtonText("Revoke").setDestructive().onClick(async () => {
                await p.revokeDevice(d.id);
                this.update();
              }),
            );
          },
        })),
      },
      {
        type: "group",
        heading: "HTTPS (optional)",
        cls: "inkbridge-tls",
        items: [
          {
            name: "About HTTPS",
            desc: "Encrypts the connection. Needs a certificate the iPad trusts, issued for a name that resolves to this computer (see docs/SECURITY.md). Leave these empty for plain HTTP.",
          },
          {
            name: "Certificate file (PEM)",
            render: (setting) => {
              setting.addText((t) => t.setPlaceholder("C:\\certs\\fullchain.pem").setValue(s.tlsCert).onChange(async (v) => { s.tlsCert = v.trim(); await p.saveSettings(); }));
            },
          },
          {
            name: "Private key file (PEM)",
            render: (setting) => {
              setting.addText((t) => t.setPlaceholder("C:\\certs\\privkey.pem").setValue(s.tlsKey).onChange(async (v) => { s.tlsKey = v.trim(); await p.saveSettings(); }));
            },
          },
          {
            name: "Certificate host name",
            desc: "The name the certificate is issued for, e.g. ink.example.lan. Shown as the address and accepted in Host headers.",
            render: (setting) => {
              setting.addText((t) => t.setValue(s.tlsHostname).onChange(async (v) => { s.tlsHostname = v.trim().toLowerCase(); await p.saveSettings(); }));
            },
          },
          {
            name: "Apply connection changes",
            desc: "Restarts the server with the port and HTTPS settings above. A connected iPad reconnects by itself.",
            render: (setting) => {
              setting.addButton((b) => b.setButtonText("Restart server").onClick(async () => { await p.restartServer(); this.update(); }));
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Drawing",
        items: [
          {
            name: "Default pen width",
            render: (setting) => {
              setting.addDropdown((d) =>
                d.addOptions({ "1.5": "Fine", "2.5": "Medium", "4.5": "Bold" }).setValue(String(s.penWidth)).onChange(async (v) => { s.penWidth = Number(v); await p.saveSettings(); }),
              );
            },
          },
          {
            name: "Default pen color",
            desc: "“Auto” is dark on light themes and light on dark themes.",
            control: { type: "dropdown", key: "penColor", options: { auto: "Auto", "#2563eb": "Blue", "#dc2626": "Red", "#16a34a": "Green" } },
          },
          {
            name: "Default background",
            desc: "Applies to an iPad that has not chosen its own yet.",
            control: { type: "dropdown", key: "background", options: { grid: "Engineering grid", blank: "Blank" } },
          },
          {
            name: "Include grid in saved SVG",
            desc: "Default for new drawings; the iPad menu can change it per drawing. Off = transparent background.",
            control: { type: "toggle", key: "exportGrid" },
          },
          {
            name: "SVG export width",
            desc: "The full iPad canvas width maps to this many pixels in the note; small sketches stay small.",
            control: { type: "number", key: "exportWidth", min: 200, max: 3000, step: 1 },
          },
          {
            name: "Edit button on drawings",
            desc: "Hovering a drawing in a note shows “Edit on iPad”, which opens it on the iPad with its original strokes. Right-click → Edit drawing on the iPad always works too.",
            control: { type: "toggle", key: "editButton" },
          },
          {
            name: "Autosave interval (seconds)",
            desc: "How often an unfinished drawing is saved as a draft and its SVG refreshed.",
            render: (setting) => {
              setting.addSlider((sl) =>
                sl.setLimits(2, 60, 1).setValue(s.autosaveSeconds).onChange(async (v) => {
                  s.autosaveSeconds = v;
                  p.manager.setAutosaveInterval(v * 1000);
                  await p.saveSettings();
                }),
              );
            },
          },
          {
            name: "Handwriting to text",
            desc: windows
              ? "Shows the Aa tool on the iPad: circle handwriting and it is redrawn as neat handwritten text. Uses the recognizer built into Windows, offline, on this computer. Reconnect the iPad after changing this."
              : "Needs Obsidian on Windows (it uses the recognizer built into Windows). Not available on this computer.",
            control: { type: "toggle", key: "recognition", disabled: !windows },
          },
          {
            name: "Handwriting to maths (LaTeX)",
            desc: this.mathDesc(),
            render: (setting) => {
              const m = p.mathModel;
              setting.addToggle((t) => t.setValue(p.settings.mathRecognition).onChange(async (on) => {
                p.settings.mathRecognition = on;
                await p.saveSettings();
                if (on) void p.downloadMath();
                else m.cancel();
                this.update();
              }));
              if (m.state === "ready") {
                setting.addButton((b) => b.setButtonText("Remove model").setDestructive().onClick(async () => {
                  await m.remove();
                  new Notice("InkBridge: maths model removed.");
                  this.update();
                }));
              } else if (m.state === "downloading") {
                setting.addButton((b) => b.setButtonText("Cancel download").onClick(() => m.cancel()));
              } else {
                setting.addButton((b) => b.setButtonText(`Download now (${Math.round(MODEL_BYTES / 1_000_000)} MB)`).setDisabled(!p.settings.mathRecognition).onClick(() => {
                  void p.downloadMath();
                }));
              }
              // Redraw when the model's state changes (not on every progress tick).
              const shown = m.state;
              const off = m.on(() => {
                if (m.state === shown) return;
                off();
                window.setTimeout(() => this.update(), 0);
              });
            },
          },
        ],
      },
      {
        type: "group",
        heading: "Storage",
        items: [
          {
            name: "Drawings folder",
            desc: "Vault folder for ink_<id>.json (editable source) and ink_<id>.svg (what the note shows). Existing drawings stay where they are.",
            control: {
              type: "text",
              key: "folder",
              placeholder: "InkBridge",
              validate: (v) => (safeFolder(v, this.app.vault.configDir) ? undefined : "Use a folder inside the vault, for example InkBridge or Attachments/Ink."),
            },
          },
          {
            name: "Resume unfinished drawings on startup",
            desc: "If Obsidian closed mid-drawing: on = continue the session; off = save it as an unplaced drawing.",
            control: { type: "toggle", key: "restoreDrafts" },
          },
          {
            name: `${s.unplaced.length} unplaced drawing(s)`,
            desc: "Use “InkBridge: Insert unplaced drawing here” in a note.",
            visible: s.unplaced.length > 0,
            searchable: false,
            render: (setting) => {
              setting.addButton((b) =>
                b.setButtonText("Clear list").onClick(async () => {
                  s.unplaced = [];
                  await p.saveSettings();
                  new Notice("List cleared (files are kept).");
                  this.update();
                }),
              );
            },
          },
        ],
      },
    ];
  }

  private mathDesc(): string {
    const m = this.plugin.mathModel;
    const what = "The ∑ tool on the iPad: circle a handwritten equation and get LaTeX you can edit, place in the drawing or add to the note. Typing LaTeX always works. Reading handwriting needs a recognition model (pix2text-mfr, MIT) that runs offline on this computer.";
    const where = `It is downloaded automatically, once, right after InkBridge is installed (${Math.round(MODEL_BYTES / 1_000_000)} MB from ${MODEL_HOSTS.join(" and ")}, pinned versions, SHA-256 checked) and kept in ${m.dir}. Turn this off to stop or skip the download.`;
    const state =
      m.state === "ready" ? "Installed." :
      m.state === "downloading" ? `Downloading… ${Math.round(m.progress * 100)}%` :
      m.state === "broken" ? "Some files are missing: download again to repair." :
      !this.plugin.settings.mathRecognition ? "Off." :
      `Not installed yet${m.error ? ` (last attempt: ${m.error})` : ""}.`;
    return `${what} ${where} ${state}`;
  }

  private devicesKey(): string {
    const p = this.plugin;
    const connected = new Set((p.server?.clients() ?? []).map((c) => c.deviceId));
    return p.store.list().map((d) => d.id + (connected.has(d.id) ? "+" : "")).join();
  }

  /** Paired devices live in a file shared by every vault: reread it, and redraw only if the list changed. */
  private refreshDevices(): void {
    if (this.reloadingDevices) return;
    this.reloadingDevices = true;
    void this.plugin.store
      .load()
      .then(() => { if (this.devicesKey() !== this.devicesShown) this.update(); })
      .catch(() => undefined)
      .finally(() => { this.reloadingDevices = false; });
  }
}
