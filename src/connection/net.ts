import * as os from "os";
import { isIP } from "net";

export interface LanAddress { address: string; iface: string; kind: "lan" | "tailscale" | "other" }

function v4(addr: string): number[] | null {
  const a = addr.startsWith("::ffff:") ? addr.slice(7) : addr;
  if (isIP(a) !== 4) return null;
  return a.split(".").map(Number);
}

function classify(addr: string): "loopback" | "lan" | "tailscale" | "linklocal" | "public" {
  const p = v4(addr);
  if (p) {
    const [a, b] = p;
    if (a === 127) return "loopback";
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "lan";
    if (a === 100 && b >= 64 && b <= 127) return "tailscale"; // CGNAT range used by Tailscale
    if (a === 169 && b === 254) return "linklocal";
    return "public";
  }
  const x = addr.toLowerCase();
  if (x === "::1") return "loopback";
  if (/^f[cd][0-9a-f]{2}:/.test(x)) return "lan"; // ULA fc00::/7
  if (/^fe[89ab][0-9a-f]:/.test(x)) return "linklocal";
  return "public";
}

/** Only local-network peers may talk to InkBridge. Public addresses are refused even if a port is forwarded. */
export function isAllowedPeer(remote: string | undefined): boolean {
  if (!remote) return false;
  return classify(remote) !== "public";
}

export function isLoopback(remote: string | undefined): boolean {
  return !!remote && classify(remote) === "loopback";
}

/** IPv4 addresses the iPad can use, LAN first. */
export function lanAddresses(): LanAddress[] {
  const out: LanAddress[] = [];
  for (const [iface, list] of Object.entries(os.networkInterfaces())) {
    for (const n of list ?? []) {
      if (n.internal || n.family !== "IPv4") continue;
      const c = classify(n.address);
      if (c === "loopback" || c === "linklocal") continue;
      out.push({ address: n.address, iface, kind: c === "lan" ? "lan" : c === "tailscale" ? "tailscale" : "other" });
    }
  }
  const rank = { lan: 0, tailscale: 1, other: 2 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}

/**
 * DNS-rebinding guard: the Host header must be an IP literal, localhost, a .local
 * mDNS name, or the hostname configured for TLS. A hostile web page that points its
 * own domain at this PC therefore cannot reach the API.
 */
export function isAllowedHost(hostHeader: string | undefined, extraHost: string): boolean {
  if (!hostHeader) return false;
  let host = hostHeader.trim().toLowerCase();
  if (host.startsWith("[")) host = host.slice(1, host.indexOf("]"));
  else host = host.replace(/:\d+$/, "");
  if (isIP(host)) return true;
  if (host === "localhost" || host.endsWith(".local")) return true;
  return extraHost !== "" && host === extraHost.toLowerCase();
}
