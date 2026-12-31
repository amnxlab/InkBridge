import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync } from "fs";
import * as https from "https";
import * as os from "os";
import * as path from "path";
import WebSocket from "ws";
import { DeviceStore } from "../src/connection/device-store";
import { InkServer } from "../src/connection/server";
import { V } from "./helpers";

const tls = { cert: readFileSync("tests/fixtures/tls/cert.pem"), key: readFileSync("tests/fixtures/tls/key.pem") };

describe("optional HTTPS / WSS", () => {
  it("serves the companion over HTTPS and authenticates over WSS with the certificate host name", async () => {
    const store = new DeviceStore(path.join(mkdtempSync(path.join(os.tmpdir(), "ib-tls-")), "home"));
    const server = new InkServer({
      port: 0, host: "127.0.0.1", tls, hostname: "ink.test.local", store,
      assets: { "/index.html": { type: "text/html", body: "ok" } },
      hooks: {
        welcome: () => ({ v: V, type: "WELCOME", vault: "v", deviceName: "", note: null, session: null, secure: true, defaults: { penWidth: 2, penColor: "auto", background: "grid", exportGrid: false } }),
        onAuthenticated: () => undefined, onMessage: () => undefined, onClosed: () => undefined, onPairingChanged: () => undefined,
        canRelease: () => true, onReleased: () => undefined, log: () => undefined,
      },
    });
    await server.start();
    try {
      expect(server.secure).toBe(true);
      const body = await new Promise<string>((res, rej) => {
        https.get({ host: "127.0.0.1", port: server.port, path: "/", ca: tls.cert, servername: "ink.test.local", headers: { Host: `ink.test.local:${server.port}` } }, (r) => {
          let d = ""; r.on("data", (c) => (d += c)); r.on("end", () => res(d));
        }).on("error", rej);
      });
      expect(body).toBe("ok");
      const { device, token } = await store.add("t");
      const ws = new WebSocket(`wss://127.0.0.1:${server.port}/ws`, { ca: tls.cert, servername: "ink.test.local", headers: { Host: `ink.test.local:${server.port}` }, origin: `https://ink.test.local:${server.port}` } as never);
      const msg = await new Promise<{ type: string; secure: boolean }>((res, rej) => {
        ws.on("open", () => ws.send(JSON.stringify({ v: V, type: "AUTH", deviceId: device.id, token })));
        ws.on("message", (d) => res(JSON.parse(d.toString())));
        ws.on("error", rej);
      });
      expect(msg).toMatchObject({ type: "WELCOME", secure: true });
      ws.close();
      // plain http:// origin is refused on an HTTPS server
      await expect(new Promise((res, rej) => {
        const w = new WebSocket(`wss://127.0.0.1:${server.port}/ws`, { ca: tls.cert, servername: "ink.test.local", headers: { Host: `ink.test.local:${server.port}` }, origin: `http://ink.test.local:${server.port}` } as never);
        w.on("open", res); w.on("error", rej);
      })).rejects.toThrow(/403/);
    } finally {
      await server.stop();
    }
  });
});
