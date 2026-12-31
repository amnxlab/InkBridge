// Trusted (paired) devices. Kept per computer, not per vault, in ~/.inkbridge/devices.json,
// so an iPad paired once works with InkBridge in every vault on this PC.
// Only SHA-256 hashes of device tokens are stored; the token itself exists only on the iPad.
import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { promises as fs } from "fs";
import * as path from "path";
import { randomId } from "../../shared/drawing";

export interface DeviceRecord {
  id: string;
  name: string;
  tokenHash: string;
  created: number;
  lastSeen: number;
}

interface StoreFile { version: 1; devices: DeviceRecord[] }

export type VerifyResult = { ok: true; device: DeviceRecord } | { ok: false; reason: "unknown_device" | "bad_token" };

const fill = (a: Uint8Array) => {
  a.set(randomBytes(a.length));
  return a;
};

export class DeviceStore {
  private devices: DeviceRecord[] = [];
  private readonly file: string;

  constructor(readonly dir: string) {
    this.file = path.join(dir, "devices.json");
  }

  /** Re-read from disk: another vault's InkBridge may have paired or revoked a device. */
  async load(): Promise<void> {
    try {
      const raw = JSON.parse(await fs.readFile(this.file, "utf8")) as StoreFile;
      this.devices = Array.isArray(raw?.devices)
        ? raw.devices.filter((d) => typeof d?.id === "string" && typeof d?.tokenHash === "string" && /^[0-9a-f]{64}$/.test(d.tokenHash))
        : [];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      this.devices = [];
    }
  }

  private writing: Promise<unknown> = Promise.resolve();

  /**
   * Every change is read-modify-write: re-read the file, apply the change, write it back
   * (unique temp file + rename), serialized within this process. Another Obsidian process
   * may share this file, so a change must never be written from a stale in-memory copy:
   * that would drop a device paired elsewhere, or bring back one revoked elsewhere.
   * `change` returns false when nothing changed, and then nothing is written.
   */
  private mutate(change: (devices: DeviceRecord[]) => boolean): Promise<void> {
    const p = this.writing.then(async () => {
      await this.load();
      if (!change(this.devices)) return;
      const snapshot = JSON.stringify({ version: 1, devices: this.devices } satisfies StoreFile, null, 2);
      await fs.mkdir(this.dir, { recursive: true });
      const tmp = `${this.file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
      await fs.writeFile(tmp, snapshot, { mode: 0o600 });
      await fs.rename(tmp, this.file);
    });
    this.writing = p.catch(() => undefined);
    return p;
  }

  list(): DeviceRecord[] {
    return this.devices.map((d) => ({ ...d }));
  }

  async add(name: string): Promise<{ device: DeviceRecord; token: string }> {
    const token = randomBytes(32).toString("base64url"); // 256-bit bearer secret
    const device: DeviceRecord = { id: "dev_" + randomId(16, fill), name, tokenHash: hash(token), created: Date.now(), lastSeen: 0 };
    await this.mutate((devices) => (devices.push(device), true));
    return { device: { ...device }, token };
  }

  async verify(deviceId: string, token: string): Promise<VerifyResult> {
    await this.load();
    const d = this.devices.find((x) => x.id === deviceId);
    if (!d) return { ok: false, reason: "unknown_device" };
    const a = Buffer.from(hash(token), "hex");
    const b = Buffer.from(d.tokenHash, "hex");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: "bad_token" };
    return { ok: true, device: { ...d } };
  }

  async touch(deviceId: string): Promise<void> {
    // Cheap check on the in-memory copy first; lastSeen is informational, persisted at most once a minute.
    const now = Date.now();
    const cached = this.devices.find((x) => x.id === deviceId);
    if (cached && now - cached.lastSeen < 60_000) return;
    await this.mutate((devices) => {
      const d = devices.find((x) => x.id === deviceId);
      if (!d) return false; // revoked meanwhile, possibly by another process: never re-add it
      d.lastSeen = now;
      return true;
    }).catch(() => undefined);
  }

  async revoke(deviceId: string): Promise<boolean> {
    let removed = false;
    await this.mutate((devices) => {
      const i = devices.findIndex((d) => d.id === deviceId);
      if (i < 0) return false;
      devices.splice(i, 1);
      return (removed = true);
    });
    return removed;
  }

  /** Secret shared by InkBridge instances on this computer, used for vault-to-vault server hand-off. */
  async localSecret(): Promise<string> {
    const f = path.join(this.dir, "local.key");
    try {
      const s = (await fs.readFile(f, "utf8")).trim();
      if (/^[A-Za-z0-9_-]{43}$/.test(s)) return s;
    } catch {
      /* create below */
    }
    await fs.mkdir(this.dir, { recursive: true });
    const s = randomBytes(32).toString("base64url");
    await fs.writeFile(f, s, { mode: 0o600 });
    return s;
  }
}

function hash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
