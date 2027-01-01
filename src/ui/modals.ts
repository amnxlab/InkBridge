import { App, Modal, Notice, Setting, SuggestModal } from "obsidian";
import type InkBridgePlugin from "../main";

/** Opens the pairing window and lists incoming requests with their codes. */
export class PairingModal extends Modal {
  private timer = 0;
  private done: string | null = null;
  private unsub: (() => void) | null = null;

  constructor(app: App, private plugin: InkBridgePlugin) {
    super(app);
  }

  override async onOpen(): Promise<void> {
    this.titleEl.setText("Pair a new device");
    const ok = await this.plugin.ensureServer(true);
    if (!ok) {
      this.contentEl.createEl("p", { text: "The InkBridge server is not running. " + (this.plugin.serverError ?? "Enable it in Settings → InkBridge.") });
      return;
    }
    this.plugin.server!.openPairing(5 * 60_000);
    this.unsub = this.plugin.onChange(() => this.render());
    this.timer = window.setInterval(() => this.render(), 1000);
    this.render();
  }

  override onClose(): void {
    window.clearInterval(this.timer);
    this.unsub?.();
    this.plugin.server?.closePairing();
    this.contentEl.empty();
  }

  private render(): void {
    const server = this.plugin.server;
    if (!server) return;
    const el = this.contentEl;
    el.empty();
    el.addClass("inkbridge-pair");
    if (this.done) {
      el.createEl("h3", { text: `✓ ${this.done} is paired` });
      el.createEl("p", { text: "It will reconnect by itself from now on — in every vault on this computer." });
      return;
    }
    const urls = this.plugin.addresses();
    el.createEl("p", { text: "On the iPad, open this address in Safari:" });
    const list = el.createDiv({ cls: "inkbridge-urls" });
    for (const u of urls) list.createEl("code", { text: u.url, cls: u.kind === "lan" ? "lan" : "" }).setAttr("title", u.iface);
    if (urls.length === 0) list.createEl("p", { text: "No network address found — is this computer on Wi-Fi/LAN?" });
    el.createEl("p", {
      cls: "inkbridge-hint",
      text: "Tip: in Safari tap Share → Add to Home Screen first, open InkBridge from that icon, then tap Pair. The Home Screen app keeps its own storage.",
    });
    const left = Math.max(0, Math.round((server.pairingEndsAt - Date.now()) / 1000));
    el.createEl("p", { cls: "inkbridge-muted", text: server.pairingOpen ? `Waiting for requests… (window closes in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")})` : "Pairing window closed. Reopen this dialog to pair." });
    for (const p of server.pendingPairs()) {
      new Setting(el)
        .setName(`${p.deviceName}`)
        .setDesc(`Code ${p.code.slice(0, 3)} ${p.code.slice(3)} — from ${p.remote.replace("::ffff:", "")}. Approve only if the iPad shows the same code.`)
        .addButton((b) =>
          b.setButtonText("Approve").setCta().onClick(async () => {
            if (await server.approvePair(p.requestId)) {
              new Notice(`InkBridge: ${p.deviceName} paired.`);
              this.done = p.deviceName;
              this.render();
              window.setTimeout(() => this.close(), 1500); // one less dialog to dismiss
            }
          }),
        )
        .addButton((b) => b.setButtonText("Reject").onClick(() => server.rejectPair(p.requestId)));
    }
  }
}

/** Connection status: server, devices, current drawing. */
export class StatusModal extends Modal {
  private unsub: (() => void) | null = null;

  constructor(app: App, private plugin: InkBridgePlugin) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("InkBridge");
    this.unsub = this.plugin.onChange(() => this.render());
    void this.plugin.store.load().then(() => this.render());
    this.render();
  }

  override onClose(): void {
    this.unsub?.();
    this.contentEl.empty();
  }

  private render(): void {
    const el = this.contentEl;
    const p = this.plugin;
    el.empty();
    el.addClass("inkbridge-status");

    new Setting(el).setName("Server").setHeading();
    const running = p.server?.running;
    new Setting(el)
      .setName(running ? "Running" : "Stopped")
      .setDesc(running ? p.addresses().map((a) => a.url).join("  ·  ") + (p.server!.secure ? "  (HTTPS)" : "  (HTTP, not encrypted)") : p.serverError ?? "The iPad cannot connect while the server is stopped.")
      .addButton((b) =>
        running
          ? b.setButtonText("Stop").onClick(async () => { await p.stopServer(); this.render(); })
          : b.setButtonText("Start").setCta().onClick(async () => { await p.ensureServer(true); this.render(); }),
      );

    new Setting(el).setName("Devices").setHeading();
    const connected = new Set((p.server?.clients() ?? []).map((c) => c.deviceId));
    const devices = p.store.list();
    if (devices.length === 0) el.createEl("p", { cls: "inkbridge-muted", text: "No paired devices yet." });
    for (const d of devices) {
      const on = connected.has(d.id);
      new Setting(el)
        .setName(`${on ? "🟢" : "⚪"} ${d.name}`)
        .setDesc(on ? "Connected" : d.lastSeen ? `Last seen ${new Date(d.lastSeen).toLocaleString()}` : "Never connected")
        .addButton((b) => b.setButtonText("Disconnect").setDisabled(!on).onClick(() => p.server?.disconnectDevice(d.id, false)))
        .addButton((b) => b.setButtonText("Revoke").setDestructive().onClick(async () => { await p.revokeDevice(d.id); this.render(); }));
    }
    new Setting(el).addButton((b) => b.setButtonText("Pair new device…").onClick(() => { this.close(); new PairingModal(this.app, p).open(); }));

    new Setting(el).setName("Drawing").setHeading();
    const s = p.manager.info;
    if (!s) el.createEl("p", { cls: "inkbridge-muted", text: "No drawing in progress." });
    else {
      new Setting(el)
        .setName(`${s.mode === "edit" ? "Editing" : "New drawing"} · ${s.state}`)
        .setDesc(`${s.drawingId} → ${s.note?.path ?? "(note closed)"} · ${s.doc.strokes.length} strokes`)
        .addButton((b) => b.setButtonText("Finish here").setCta().onClick(() => void p.manager.finishFromObsidian()))
        .addButton((b) => b.setButtonText("Cancel").setDestructive().onClick(() => void p.confirmCancel()));
    }
    if (p.settings.unplaced.length) el.createEl("p", { text: `${p.settings.unplaced.length} unplaced drawing(s): run “InkBridge: Insert unplaced drawing here”.` });
  }
}

export class ConfirmModal extends Modal {
  constructor(app: App, private message: string, private yes: string, private onYes: () => void, private opts: { cancel?: string; destructive?: boolean } = {}) {
    super(app);
  }
  override onOpen(): void {
    this.contentEl.createEl("p", { text: this.message });
    new Setting(this.contentEl)
      .addButton((b) => {
        b.setButtonText(this.yes).onClick(() => { this.close(); this.onYes(); });
        if (this.opts.destructive === false) b.setCta();
        else b.setDestructive();
      })
      .addButton((b) => b.setButtonText(this.opts.cancel ?? "Keep").onClick(() => this.close()));
  }
  override onClose(): void {
    this.contentEl.empty();
  }
}

export class PickModal<T> extends SuggestModal<T> {
  constructor(app: App, private items: T[], private label: (t: T) => string, private pick: (t: T) => void, placeholder: string) {
    super(app);
    this.setPlaceholder(placeholder);
  }
  getSuggestions(q: string): T[] {
    const s = q.toLowerCase();
    return this.items.filter((i) => this.label(i).toLowerCase().includes(s));
  }
  renderSuggestion(item: T, el: HTMLElement): void {
    el.setText(this.label(item));
  }
  onChooseSuggestion(item: T): void {
    this.pick(item);
  }
}
