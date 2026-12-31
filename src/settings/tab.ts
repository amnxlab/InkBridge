import { App, Notice, PluginSettingTab, Setting } from "obsidian";
import type InkBridgePlugin from "../main";
import { PairingModal } from "../ui/modals";
import { safeFolder } from "./settings";

export class InkBridgeSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: InkBridgePlugin) {
    super(app, plugin);
  }

  override display(): void {
    const { containerEl: el } = this;
    const p = this.plugin;
    const s = p.settings;
    el.empty();
    el.addClass("inkbridge-settings");

    // ---------- Connection ----------
    new Setting(el).setName("Connection").setHeading();
    new Setting(el)
      .setName("Server enabled")
      .setDesc("Lets your paired iPad connect over the local network. Turn off to stop the server and refuse all connections.")
      .addToggle((t) =>
        t.setValue(s.serverEnabled).onChange(async (v) => {
          s.serverEnabled = v;
          await p.saveSettings();
          if (v) await p.ensureServer(true);
          else await p.stopServer();
          this.display();
        }),
      );
    new Setting(el)
      .setName("Start server with Obsidian")
      .setDesc("Off: the server starts the first time you use Start writing or Pair.")
      .addToggle((t) => t.setValue(s.autoStart).onChange(async (v) => { s.autoStart = v; await p.saveSettings(); }));
    new Setting(el)
      .setName("Port")
      .setDesc("Default 8765. After changing it, re-open the new address on the iPad (and add it to the Home Screen again).")
      .addText((t) =>
        t.setValue(String(s.port)).onChange(async (v) => {
          const n = Number(v);
          if (!Number.isInteger(n) || n < 1024 || n > 65535) return;
          s.port = n;
          await p.saveSettings();
        }),
      )
      .addButton((b) => b.setButtonText("Apply").onClick(async () => { await p.restartServer(); this.display(); }));

    const status = p.server?.running
      ? p.addresses().map((a) => a.url).join("\n") || "running, but no network address found"
      : p.serverError ?? "stopped";
    new Setting(el)
      .setName("Address for the iPad")
      .setDesc(status + (p.server?.running && !p.server.secure ? "\nPlain HTTP: paired and authenticated, but not encrypted. Use only on a network you trust." : ""))
      .addButton((b) => b.setButtonText("Pair new device…").setCta().onClick(() => new PairingModal(this.app, p).open()));

    void p.store.load().then(() => {
      const list = el.querySelector(".inkbridge-devices");
      if (!list) return;
      list.empty();
      const connected = new Set((p.server?.clients() ?? []).map((c) => c.deviceId));
      if (p.store.list().length === 0) list.createEl("div", { cls: "setting-item-description", text: "No paired devices." });
      for (const d of p.store.list()) {
        new Setting(list as HTMLElement)
          .setName(`${connected.has(d.id) ? "🟢" : "⚪"} ${d.name}`)
          .setDesc(`Paired ${new Date(d.created).toLocaleDateString()}${d.lastSeen ? " · last seen " + new Date(d.lastSeen).toLocaleString() : ""} · shared by all vaults on this computer`)
          .addButton((b) => b.setButtonText("Revoke").setWarning().onClick(async () => { await p.revokeDevice(d.id); this.display(); }));
      }
    });
    new Setting(el).setName("Paired devices").setDesc("Revoking forgets the device everywhere on this computer and disconnects it.");
    el.createDiv({ cls: "inkbridge-devices" });

    const tls = new Setting(el).setName("HTTPS (optional)").setDesc("Encrypts the connection. Needs a certificate the iPad trusts, issued for a name that resolves to this PC (see docs/SECURITY.md). Leave empty for plain HTTP.");
    tls.settingEl.addClass("inkbridge-tls");
    new Setting(el).setName("Certificate file (PEM)").addText((t) => t.setPlaceholder("C:\\certs\\fullchain.pem").setValue(s.tlsCert).onChange(async (v) => { s.tlsCert = v.trim(); await p.saveSettings(); }));
    new Setting(el).setName("Private key file (PEM)").addText((t) => t.setPlaceholder("C:\\certs\\privkey.pem").setValue(s.tlsKey).onChange(async (v) => { s.tlsKey = v.trim(); await p.saveSettings(); }));
    new Setting(el)
      .setName("Certificate host name")
      .setDesc("The name the certificate is issued for, e.g. ink.example.lan. Shown as the address and accepted in Host headers.")
      .addText((t) => t.setValue(s.tlsHostname).onChange(async (v) => { s.tlsHostname = v.trim().toLowerCase(); await p.saveSettings(); }))
      .addButton((b) => b.setButtonText("Apply").onClick(async () => { await p.restartServer(); this.display(); }));

    // ---------- Drawing ----------
    new Setting(el).setName("Drawing").setHeading();
    new Setting(el).setName("Default pen width").addDropdown((d) =>
      d.addOptions({ "1.5": "Fine", "2.5": "Medium", "4.5": "Bold" }).setValue(String(s.penWidth)).onChange(async (v) => { s.penWidth = Number(v); await p.saveSettings(); }),
    );
    new Setting(el).setName("Default pen color").setDesc("“Auto” is dark on light themes and light on dark themes.").addDropdown((d) =>
      d.addOptions({ auto: "Auto", "#2563eb": "Blue", "#dc2626": "Red", "#16a34a": "Green" }).setValue(s.penColor).onChange(async (v) => { s.penColor = v as typeof s.penColor; await p.saveSettings(); }),
    );
    new Setting(el).setName("Default background").setDesc("Applies to an iPad that has not chosen its own yet.").addDropdown((d) =>
      d.addOptions({ grid: "Engineering grid", blank: "Blank" }).setValue(s.background).onChange(async (v) => { s.background = v as typeof s.background; await p.saveSettings(); }),
    );
    new Setting(el).setName("Include grid in saved SVG").setDesc("Default for new drawings; the iPad menu can change it per drawing. Off = transparent background.").addToggle((t) =>
      t.setValue(s.exportGrid).onChange(async (v) => { s.exportGrid = v; await p.saveSettings(); }),
    );
    new Setting(el).setName("SVG export width").setDesc("The full iPad canvas width maps to this many pixels in the note; small sketches stay small.").addText((t) =>
      t.setValue(String(s.exportWidth)).onChange(async (v) => {
        const n = Number(v);
        if (n >= 200 && n <= 3000) { s.exportWidth = n; await p.saveSettings(); }
      }),
    );
    new Setting(el).setName("Autosave interval (seconds)").setDesc("How often an unfinished drawing is saved as a draft and its SVG refreshed.").addSlider((sl) =>
      sl.setLimits(2, 60, 1).setValue(s.autosaveSeconds).setDynamicTooltip().onChange(async (v) => {
        s.autosaveSeconds = v;
        p.manager.setAutosaveInterval(v * 1000);
        await p.saveSettings();
      }),
    );
    new Setting(el)
      .setName("Handwriting to text")
      .setDesc(
        process.platform === "win32"
          ? "Shows the Aa tool on the iPad: circle handwriting and it is redrawn as neat handwritten text. Uses the recognizer built into Windows, offline, on this computer. Reconnect the iPad after changing this."
          : "Needs Obsidian on Windows (it uses the recognizer built into Windows). Not available on this computer.",
      )
      .addToggle((t) => t.setValue(s.recognition).setDisabled(process.platform !== "win32").onChange(async (v) => { s.recognition = v; await p.saveSettings(); }));

    // ---------- Storage ----------
    new Setting(el).setName("Storage").setHeading();
    new Setting(el)
      .setName("Drawings folder")
      .setDesc("Vault folder for ink_<id>.json (editable source) and ink_<id>.svg (what the note shows). Existing drawings stay where they are.")
      .addText((t) =>
        t.setValue(s.folder).onChange(async (v) => {
          const f = safeFolder(v, this.app.vault.configDir);
          t.inputEl.toggleClass("inkbridge-invalid", f === null);
          if (f) { s.folder = f; await p.saveSettings(); }
        }),
      );
    new Setting(el)
      .setName("Resume unfinished drawings on startup")
      .setDesc("If Obsidian closed mid-drawing: on = continue the session; off = save it as an unplaced drawing.")
      .addToggle((t) => t.setValue(s.restoreDrafts).onChange(async (v) => { s.restoreDrafts = v; await p.saveSettings(); }));
    if (s.unplaced.length)
      new Setting(el)
        .setName(`${s.unplaced.length} unplaced drawing(s)`)
        .setDesc("Use “InkBridge: Insert unplaced drawing here” in a note.")
        .addButton((b) => b.setButtonText("Clear list").onClick(async () => { s.unplaced = []; await p.saveSettings(); new Notice("List cleared (files are kept)."); this.display(); }));
  }
}
