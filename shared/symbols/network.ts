// Networking and telecommunications: network devices, end devices, servers, infrastructure and
// wireless, and signal-chain blocks for communication systems. Every device is a generic outline
// icon (no vendor logos); its outline touches its frame where the ports are, so links meet it cleanly.
import { A, arrowLine, C, E, head, L, Lib, P, R, RR, sine } from "./dsl";
import type { Port } from "./types";

const lib = new Lib("network");
const NET = "Network devices", END = "End devices", SRV = "Servers & services", INF = "Infrastructure", WL = "Wireless & WAN", TEL = "Telecom signal chain", OPT = "Optical";

/** Radio waves: arcs above (x, y). */
const waves = (x: number, y: number, r0 = 6, n = 3, step = 6) => Array.from({ length: n }, (_, i) => A(x, y, r0 + i * step, -140, -40)).join("");
/** A lock pictogram centred on (x, y). */
const lock = (x: number, y: number) => RR(x - 7, y - 2, 14, 11, 2) + A(x, y - 2, 5, 180, 360);

// ---------- network devices ----------
lib.icon({ id: "router", name: "Router", group: NET, prefix: "R", tags: "gateway layer 3 routing",
  d: C(32, 32, 32) + arrowLine(10, 10, 24, 24) + arrowLine(54, 54, 40, 40) + arrowLine(40, 24, 54, 10) + arrowLine(24, 40, 10, 54) });
lib.icon({ id: "switch", name: "Switch", group: NET, prefix: "SW", tags: "ethernet layer 2 lan switch", w: 64, h: 32,
  d: R(0, 0, 64, 32) + arrowLine(12, 10, 52, 10) + arrowLine(52, 22, 12, 22) });
lib.icon({ id: "switch-l3", name: "Multilayer switch (L3)", group: NET, prefix: "SW", tags: "layer 3 core distribution switch", w: 64, h: 32,
  d: R(0, 0, 64, 32) + arrowLine(12, 10, 52, 10) + arrowLine(52, 22, 12, 22) + L(32, 4, 32, 28), text: [{ x: 58, y: 29, t: "L3", s: 7, a: "end" }] });
lib.icon({ id: "hub", name: "Hub", group: NET, prefix: "HUB", tags: "repeater hub", w: 64, h: 32,
  d: R(0, 0, 64, 32), fill: [12, 24, 36, 48].map((x) => C(x + 2, 24, 2)).join(""), text: [{ x: 32, y: 15, t: "HUB", s: 9 }] });
lib.icon({ id: "firewall", name: "Firewall", group: NET, prefix: "FW", tags: "security filter brick wall", w: 64, h: 48,
  d: R(0, 0, 64, 48) + L(0, 16, 64, 16) + L(0, 32, 64, 32) + L(21, 0, 21, 16) + L(43, 0, 43, 16) + L(11, 16, 11, 32) + L(32, 16, 32, 32) + L(53, 16, 53, 32) + L(21, 32, 21, 48) + L(43, 32, 43, 48) });
lib.icon({ id: "load-balancer", name: "Load balancer", group: NET, prefix: "LB", tags: "reverse proxy balancer adc", w: 64, h: 32,
  d: R(0, 0, 64, 32) + arrowLine(10, 16, 52, 7) + arrowLine(10, 16, 54, 16) + arrowLine(10, 16, 52, 25) });
lib.icon({ id: "modem", name: "Modem", group: NET, prefix: "M", tags: "dsl cable modem ont", w: 64, h: 32,
  d: RR(0, 0, 64, 32, 4), fill: [40, 47, 54].map((x) => C(x, 23, 2)).join(""), text: [{ x: 22, y: 19, t: "MODEM", s: 8 }] });
lib.icon({ id: "wireless-router", name: "Wireless router", group: NET, prefix: "R", tags: "wifi router home gateway", w: 64, h: 48,
  d: RR(0, 32, 64, 16, 3) + L(14, 32, 14, 18) + L(50, 32, 50, 18) + waves(32, 32, 7, 3, 7), ports: [{ n: "W", x: 0, y: 40 }, { n: "E", x: 64, y: 40 }, { n: "S", x: 32, y: 48 }] });
lib.icon({ id: "access-point", name: "Wireless access point", group: NET, prefix: "AP", tags: "wifi wlan ap hotspot", w: 64, h: 48,
  d: RR(0, 32, 64, 16, 8) + waves(32, 30, 7, 3, 7), ports: [{ n: "W", x: 0, y: 40 }, { n: "E", x: 64, y: 40 }, { n: "S", x: 32, y: 48 }] });
lib.icon({ id: "vpn-gateway", name: "VPN gateway", group: NET, prefix: "VPN", tags: "tunnel ipsec wireguard encrypted", w: 64, h: 48,
  d: R(0, 0, 64, 48) + lock(32, 24), text: [{ x: 32, y: 44, t: "VPN", s: 8 }] });
lib.icon({ id: "ids", name: "Intrusion detection (IDS/IPS)", group: NET, prefix: "IDS", tags: "security monitor sensor", w: 64, h: 48,
  d: R(0, 0, 64, 48) + E(32, 20, 16, 9) + C(32, 20, 4), text: [{ x: 32, y: 42, t: "IDS", s: 8 }] });
lib.icon({ id: "network-bridge", name: "Bridge", group: NET, prefix: "BR", tags: "layer 2 bridge", w: 64, h: 32,
  d: R(0, 0, 64, 32) + A(32, 28, 18, 180, 360) + L(14, 28, 50, 28) });
lib.icon({ id: "media-converter", name: "Media converter", group: NET, prefix: "MC", tags: "copper fiber converter sfp", w: 64, h: 32,
  d: R(0, 0, 64, 32) + L(32, 0, 32, 32) + arrowLine(10, 16, 26, 16) + arrowLine(38, 16, 54, 16), ports: "lr" });

// ---------- end devices ----------
lib.icon({ id: "pc", name: "Desktop computer", group: END, prefix: "PC", tags: "workstation computer host client",
  d: R(0, 0, 64, 48) + R(4, 4, 56, 36) + P([28, 48, 26, 58, 38, 58, 36, 48]) + R(16, 58, 32, 6), ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 64, y: 24 }, { n: "S", x: 32, y: 64 }, { n: "W", x: 0, y: 24 }] });
lib.icon({ id: "laptop", name: "Laptop", group: END, prefix: "PC", tags: "notebook client", w: 64, h: 48,
  d: RR(8, 0, 48, 36, 3) + R(12, 4, 40, 28) + P([8, 36, 56, 36, 64, 48, 0, 48], true), ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 56, y: 24 }, { n: "S", x: 32, y: 48 }, { n: "W", x: 8, y: 24 }] });
lib.icon({ id: "smartphone", name: "Smartphone", group: END, prefix: "PH", tags: "mobile phone cell", w: 32, h: 64,
  d: RR(0, 0, 32, 64, 5) + R(3, 8, 26, 44) + C(16, 58, 2.5) });
lib.icon({ id: "tablet", name: "Tablet", group: END, prefix: "TB", tags: "ipad slate", w: 48, h: 64,
  d: RR(0, 0, 48, 64, 5) + R(4, 6, 40, 50) + C(24, 60, 2) });
lib.icon({ id: "terminal", name: "Terminal / thin client", group: END, prefix: "T", tags: "console display thin client", w: 64, h: 48,
  d: R(0, 0, 64, 40) + R(4, 4, 56, 32) + P([8, 40, 0, 48, 64, 48, 56, 40]) + L(10, 12, 16, 16) + L(16, 16, 10, 20) + L(20, 20, 30, 20), ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 64, y: 24 }, { n: "S", x: 32, y: 48 }, { n: "W", x: 0, y: 24 }] });
lib.icon({ id: "printer", name: "Printer", group: END, prefix: "PR", tags: "print", w: 64, h: 48,
  d: R(16, 0, 32, 12) + RR(0, 12, 64, 24, 3) + R(14, 30, 36, 18) + L(20, 38, 44, 38) + L(20, 43, 40, 43), fill: C(54, 20, 2) });
lib.icon({ id: "ip-camera", name: "IP camera", group: END, prefix: "CAM", tags: "cctv security camera", w: 64, h: 48,
  d: P([0, 8, 48, 8, 48, 32, 0, 32], true) + P([48, 14, 64, 8, 64, 32, 48, 26]) + L(24, 32, 24, 48) + L(12, 48, 36, 48), ports: [{ n: "W", x: 0, y: 24 }, { n: "E", x: 64, y: 24 }, { n: "S", x: 24, y: 48 }] });
lib.icon({ id: "ip-phone", name: "IP phone", group: END, prefix: "PH", tags: "voip telephone desk phone", w: 64, h: 48,
  d: RR(0, 16, 64, 32, 4) + RR(4, 0, 56, 14, 7) + R(10, 22, 18, 10) + [36, 44, 52].map((x) => R(x - 3, 22, 6, 5) + R(x - 3, 32, 6, 5)).join(""), ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 64, y: 32 }, { n: "S", x: 32, y: 48 }, { n: "W", x: 0, y: 32 }] });
lib.icon({ id: "iot-device", name: "IoT device", group: END, prefix: "IOT", tags: "sensor node smart device embedded", w: 48, h: 48,
  d: RR(0, 16, 48, 32, 5) + R(16, 24, 16, 16) + [27, 32, 37].map((y) => L(12, y, 16, y) + L(32, y, 36, y)).join("") + waves(24, 14, 4, 2, 5), ports: [{ n: "N", x: 24, y: 16 }, { n: "E", x: 48, y: 32 }, { n: "S", x: 24, y: 48 }, { n: "W", x: 0, y: 32 }] });
lib.icon({ id: "smart-tv", name: "Smart TV / display", group: END, prefix: "TV", tags: "television screen monitor", w: 64, h: 48,
  d: R(0, 0, 64, 40) + R(3, 3, 58, 34) + L(24, 48, 40, 48) + L(32, 40, 32, 48), ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 64, y: 24 }, { n: "S", x: 32, y: 48 }, { n: "W", x: 0, y: 24 }] });
lib.icon({ id: "user", name: "User", group: END, prefix: "U", tags: "person actor human client", w: 48, h: 64,
  d: C(24, 14, 12) + "M0 64C0 40 10 32 24 32C38 32 48 40 48 64Z", ports: [{ n: "N", x: 24, y: 0 }, { n: "E", x: 48, y: 56 }, { n: "S", x: 24, y: 64 }, { n: "W", x: 0, y: 56 }] });
lib.icon({ id: "users", name: "User group", group: END, prefix: "U", tags: "people team group actors", w: 64, h: 64,
  d: C(20, 18, 10) + C(44, 18, 10) + "M0 64C0 44 8 34 20 34C28 34 32 38 32 42C32 38 36 34 44 34C56 34 64 44 64 64Z",
  ports: [{ n: "W", x: 0, y: 56 }, { n: "E", x: 64, y: 56 }, { n: "S", x: 32, y: 64 }] });

// ---------- servers and services ----------
const tower = (extra = "") => RR(0, 0, 48, 64, 3) + L(8, 10, 40, 10) + L(8, 18, 40, 18) + L(8, 26, 40, 26) + extra;
const srv = (id: string, name: string, label: string, tags: string, extra = "") =>
  lib.icon({ id, name, group: SRV, prefix: "SRV", tags: "server " + tags, w: 48, h: 64, d: tower(extra), fill: C(38, 56, 2.5), text: label ? [{ x: 24, y: 44, t: label, s: 9 }] : undefined });
srv("server", "Server", "", "host tower");
srv("web-server", "Web server", "WEB", "http https nginx apache");
srv("mail-server", "Mail server", "MAIL", "smtp imap email");
srv("dns-server", "DNS server", "DNS", "name resolution resolver");
srv("dhcp-server", "DHCP server", "DHCP", "address allocation");
srv("file-server", "File server", "FILE", "smb nfs share");
srv("app-server", "Application server", "APP", "backend api");
srv("auth-server", "Directory / auth server", "AUTH", "ldap active directory radius kerberos identity");
srv("proxy-server", "Proxy server", "PROXY", "forward reverse proxy cache");
srv("ntp-server", "Time server", "NTP", "clock time sync ptp");
lib.icon({ id: "rack-server", name: "Rack server (1U)", group: SRV, prefix: "SRV", tags: "server blade 1u rackmount", w: 96, h: 32,
  d: R(0, 0, 96, 32) + [8, 20, 32, 44].map((x) => R(x, 10, 8, 12)).join("") + L(62, 12, 86, 12) + L(62, 20, 86, 20), fill: C(88, 26, 2) });
lib.icon({ id: "database", name: "Database", group: SRV, prefix: "DB", tags: "sql storage db cylinder",
  w: 48, h: 64, d: E(24, 8, 24, 8) + L(0, 8, 0, 56) + L(48, 8, 48, 56) + A(24, 56, 24, 0, 180).replace(/A24 24/, "A24 8") });
lib.icon({ id: "storage", name: "Storage array (SAN)", group: SRV, prefix: "ST", tags: "san disk array block storage", w: 64, h: 48,
  d: R(0, 0, 64, 48) + R(4, 4, 56, 12) + R(4, 18, 56, 12) + R(4, 32, 56, 12), fill: C(54, 10, 1.5) + C(54, 24, 1.5) + C(54, 38, 1.5) });
lib.icon({ id: "nas", name: "Network storage (NAS)", group: SRV, prefix: "NAS", tags: "nas share disks raid", w: 48, h: 64,
  d: RR(0, 0, 48, 64, 3) + [6, 20, 34].map((y) => R(6, y, 36, 10)).join(""), text: [{ x: 24, y: 58, t: "NAS", s: 8 }] });
lib.icon({ id: "cloud", name: "Cloud", group: SRV, prefix: "", tags: "internet cloud service saas wan", w: 96, h: 64,
  d: "M20 56H80A10 10 0 0 0 88 40A16 16 0 0 0 72 16A14 14 0 0 0 48 8A14 14 0 0 0 24 16A16 16 0 0 0 8 40A10 10 0 0 0 20 56Z",
  ports: [{ n: "N", x: 48, y: 8 }, { n: "E", x: 88, y: 40 }, { n: "S", x: 48, y: 56 }, { n: "W", x: 8, y: 40 }], inner: "", innerSize: 11 });
lib.icon({ id: "internet", name: "Internet (globe)", group: SRV, prefix: "", tags: "world wide web globe www",
  d: C(32, 32, 32) + E(32, 32, 13, 32) + L(0, 32, 64, 32) + L(32, 0, 32, 64) + "M6 16H58M6 48H58" });
lib.icon({ id: "virtual-machine", name: "Virtual machine", group: SRV, prefix: "VM", tags: "vm hypervisor guest virtual", w: 64, h: 48,
  d: R(8, 0, 56, 40) + P([0, 8, 0, 48, 56, 48, 56, 40]) + R(16, 8, 40, 24), text: [{ x: 36, y: 24, t: "VM", s: 9 }], ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 64, y: 24 }, { n: "S", x: 32, y: 48 }, { n: "W", x: 0, y: 24 }] });
lib.icon({ id: "container", name: "Container", group: SRV, prefix: "CT", tags: "docker pod oci kubernetes", w: 64, h: 48,
  d: R(0, 0, 64, 48) + L(16, 0, 16, 48) + L(32, 0, 32, 48) + L(48, 0, 48, 48) });
lib.icon({ id: "api", name: "API / service endpoint", group: SRV, prefix: "", tags: "rest grpc endpoint microservice", w: 64, h: 32,
  d: RR(0, 0, 64, 32, 16), text: [{ x: 32, y: 20, t: "API", s: 10 }] });
lib.icon({ id: "message-queue", name: "Message queue / broker", group: SRV, prefix: "MQ", tags: "mqtt kafka amqp broker pubsub", w: 96, h: 32,
  d: RR(0, 0, 96, 32, 6) + L(56, 6, 56, 26) + L(66, 6, 66, 26) + L(76, 6, 76, 26), text: [{ x: 26, y: 20, t: "QUEUE", s: 9 }] });

// ---------- infrastructure ----------
lib.icon({ id: "patch-panel", name: "Patch panel", group: INF, prefix: "PP", tags: "rack patch jacks", w: 96, h: 32,
  d: R(0, 0, 96, 32) + Array.from({ length: 8 }, (_, i) => R(10 + i * 10, 12, 7, 8)).join("") });
lib.icon({ id: "rack", name: "Equipment rack", group: INF, prefix: "RK", tags: "cabinet 19 inch rack", w: 64, h: 96,
  d: R(0, 0, 64, 96) + R(6, 6, 52, 84) + [18, 30, 42, 54, 66, 78].map((y) => L(6, y, 58, y)).join("") });
lib.icon({ id: "wall-jack", name: "Network wall outlet", group: INF, prefix: "J", tags: "jack socket rj45 outlet", w: 32, h: 32,
  d: R(0, 0, 32, 32) + P([10, 12, 22, 12, 22, 22, 19, 22, 19, 25, 13, 25, 13, 22, 10, 22], true) });
lib.icon({ id: "ups-net", name: "UPS (network)", group: INF, prefix: "UPS", tags: "battery backup power", w: 48, h: 64,
  d: RR(0, 0, 48, 64, 3) + P([26, 14, 18, 32, 26, 32, 22, 48, 32, 26, 24, 26, 28, 14]) });
lib.icon({ id: "lan-bus", name: "Ethernet bus segment", group: INF, prefix: "", tags: "bus topology coax backbone segment", w: 128, h: 16,
  d: L(4, 8, 124, 8) + L(4, 2, 4, 14) + L(124, 2, 124, 14),
  ports: [{ n: "W", x: 0, y: 8 }, { n: "t1", x: 32, y: 8 }, { n: "t2", x: 64, y: 8 }, { n: "t3", x: 96, y: 8 }, { n: "E", x: 128, y: 8 }] });
lib.icon({ id: "lan-ring", name: "Ring (token / fibre ring)", group: INF, prefix: "", tags: "ring topology loop", w: 64, h: 64, d: C(32, 32, 32) + C(32, 32, 26) });
lib.icon({ id: "datacenter", name: "Data centre / site", group: INF, prefix: "", tags: "building site premises office", w: 64, h: 64,
  d: R(0, 16, 64, 48) + P([0, 16, 32, 0, 64, 16]) + [26, 38, 50].map((y) => R(10, y, 10, 6) + R(27, y, 10, 6) + R(44, y, 10, 6)).join(""), ports: [{ n: "N", x: 32, y: 0 }, { n: "E", x: 64, y: 40 }, { n: "S", x: 32, y: 64 }, { n: "W", x: 0, y: 40 }] });

// ---------- wireless and WAN ----------
lib.icon({ id: "cell-tower", name: "Cell tower / base station", group: WL, prefix: "BS", tags: "gnb enodeb base station mast lte 5g", w: 48, h: 64,
  d: P([8, 64, 24, 16, 40, 64]) + L(14, 48, 34, 48) + L(18, 32, 30, 32) + L(14, 48, 30, 32) + L(34, 48, 18, 32) + A(24, 12, 6, -160, -20) + A(24, 12, 12, -150, -30), fill: C(24, 14, 2.5),
  ports: [{ n: "N", x: 24, y: 0 }, { n: "S", x: 24, y: 64 }] });
lib.icon({ id: "satellite", name: "Satellite", group: WL, prefix: "SAT", tags: "space link geo leo", w: 64, h: 48,
  d: R(24, 16, 16, 16) + R(0, 18, 20, 12) + R(44, 18, 20, 12) + L(20, 24, 24, 24) + L(40, 24, 44, 24) + L(10, 18, 10, 30) + L(54, 18, 54, 30) + L(32, 32, 32, 40) + A(32, 48, 10, -150, -30),
  ports: [{ n: "W", x: 0, y: 24 }, { n: "E", x: 64, y: 24 }, { n: "S", x: 32, y: 40 }, { n: "N", x: 32, y: 16 }] });
lib.icon({ id: "dish", name: "Microwave / satellite dish", group: WL, prefix: "ANT", tags: "parabolic dish antenna radio link backhaul", w: 48, h: 64,
  d: "M8 8A28 28 0 0 0 40 40Z" + L(24, 24, 36, 12) + L(24, 32, 24, 64) + L(12, 64, 36, 64), fill: C(37, 11, 2.5), ports: [{ n: "S", x: 24, y: 64 }] });
lib.icon({ id: "radio-link", name: "Point-to-point radio link", group: WL, prefix: "", tags: "wireless bridge microwave link ptp", w: 96, h: 32,
  d: L(0, 16, 20, 16) + L(76, 16, 96, 16) + P([20, 16, 28, 6, 36, 26, 44, 6, 52, 26, 60, 6, 68, 26, 76, 16]), ports: "lr" });
lib.icon({ id: "wireless-link", name: "Wireless link", group: WL, prefix: "", tags: "radio wifi connection lightning", w: 64, h: 32,
  d: P([0, 16, 26, 6, 36, 24, 64, 16]) + head(64, 16, -16, 8, 4), ports: "lr" });
lib.icon({ id: "wan-link", name: "WAN / leased line", group: WL, prefix: "", tags: "mpls wan serial leased line", w: 96, h: 32,
  d: L(0, 16, 36, 16) + P([36, 16, 44, 6, 52, 26, 60, 16]) + L(60, 16, 96, 16), ports: "lr" });
lib.icon({ id: "gps-satellite", name: "GNSS satellite", group: WL, prefix: "", tags: "gps navigation", w: 48, h: 48,
  d: R(16, 16, 16, 16) + L(4, 4, 16, 16) + L(32, 32, 44, 44) + R(0, 0, 10, 10) + R(38, 38, 10, 10), ports: [{ n: "S", x: 24, y: 32 }] });
lib.icon({ id: "antenna-sector", name: "Sector antenna", group: WL, prefix: "ANT", tags: "panel antenna directional", w: 32, h: 64,
  d: RR(8, 0, 16, 40, 3) + L(16, 40, 16, 64) + L(12, 8, 12, 32) + L(20, 8, 20, 32), ports: [{ n: "S", x: 16, y: 64 }] });

// ---------- telecom signal chain (signal flows left to right) ----------
const blk = (id: string, name: string, title: string, tags: string, extra: Partial<{ w: number; h: number; d: string; ports: Port[]; sub: string }> = {}) => {
  const w = extra.w ?? 64, h = extra.h ?? 48;
  const text = [{ x: w / 2, y: h / 2 + (extra.sub ? -1 : 4), t: title, s: 10 }];
  if (extra.sub) text.push({ x: w / 2, y: h / 2 + 11, t: extra.sub, s: 8 });
  return lib.icon({ id, name, group: TEL, prefix: "U", tags, w, h, d: R(0, 0, w, h) + (extra.d ?? ""), text, ports: extra.ports ?? [{ n: "in", x: 0, y: h / 2 }, { n: "out", x: w, y: h / 2 }] });
};
const lo = (w: number, h: number): Port[] => [{ n: "in", x: 0, y: h / 2 }, { n: "out", x: w, y: h / 2 }, { n: "LO", x: w / 2, y: h }];
blk("source-encoder", "Source encoder", "SRC ENC", "compression coding codec");
blk("source-decoder", "Source decoder", "SRC DEC", "decompression decoding codec");
blk("channel-encoder", "Channel encoder", "CH ENC", "fec error correction coding convolutional ldpc");
blk("channel-decoder", "Channel decoder", "CH DEC", "fec viterbi decoding");
blk("modulator", "Modulator", "MOD", "am fm psk qam modulation", { ports: lo(64, 48) });
blk("demodulator", "Demodulator", "DEMOD", "detector demodulation", { ports: lo(64, 48) });
blk("transmitter", "Transmitter", "TX", "transmitter radio");
blk("receiver", "Receiver", "RX", "receiver radio");
blk("transceiver", "Transceiver", "TRX", "transceiver radio", { ports: [{ n: "tx", x: 0, y: 16 }, { n: "rx", x: 0, y: 32 }, { n: "ant", x: 64, y: 24 }] });
blk("channel", "Channel", "CHANNEL", "medium link propagation", { w: 96, sub: "h(t)" });
blk("equalizer", "Equalizer", "EQ", "adaptive equalizer isi");
blk("scrambler", "Scrambler", "SCR", "scrambler whitening");
blk("interleaver", "Interleaver", "INTLV", "interleaver burst errors");
blk("line-coder", "Line coder", "LINE", "nrz manchester line coding", { sub: "code" });
blk("synchronizer", "Synchronizer / clock recovery", "SYNC", "timing recovery cdr");
blk("serializer", "Serializer (SerDes)", "SER", "serdes parallel to serial", { ports: [{ n: "d0", x: 0, y: 8 }, { n: "d1", x: 0, y: 16 }, { n: "d2", x: 0, y: 24 }, { n: "d3", x: 0, y: 32 }, { n: "d4", x: 0, y: 40 }, { n: "out", x: 64, y: 24 }] });
blk("deserializer", "Deserializer (SerDes)", "DES", "serdes serial to parallel", { ports: [{ n: "in", x: 0, y: 24 }, { n: "q0", x: 64, y: 8 }, { n: "q1", x: 64, y: 16 }, { n: "q2", x: 64, y: 24 }, { n: "q3", x: 64, y: 32 }, { n: "q4", x: 64, y: 40 }] });
blk("tdm-mux", "TDM / FDM multiplexer", "MUX", "multiplexer tdm fdm", { ports: [{ n: "in1", x: 0, y: 8 }, { n: "in2", x: 0, y: 24 }, { n: "in3", x: 0, y: 40 }, { n: "out", x: 64, y: 24 }] });
blk("tdm-demux", "TDM / FDM demultiplexer", "DEMUX", "demultiplexer tdm fdm", { ports: [{ n: "in", x: 0, y: 24 }, { n: "out1", x: 64, y: 8 }, { n: "out2", x: 64, y: 24 }, { n: "out3", x: 64, y: 40 }] });
blk("repeater", "Repeater / regenerator", "REP", "regenerator signal booster");
lib.icon({ id: "mixer", name: "Mixer", group: TEL, prefix: "U", tags: "frequency mixer multiplier downconverter upconverter", w: 32, h: 32,
  d: C(16, 16, 16) + L(4.7, 4.7, 27.3, 27.3) + L(27.3, 4.7, 4.7, 27.3), ports: [{ n: "RF", x: 0, y: 16 }, { n: "IF", x: 32, y: 16 }, { n: "LO", x: 16, y: 32 }] });
lib.icon({ id: "oscillator", name: "Oscillator / local oscillator", group: TEL, prefix: "Y", tags: "lo oscillator carrier vco", w: 32, h: 32,
  d: C(16, 16, 16) + sine(6, 16, 20, 7), ports: [{ n: "N", x: 16, y: 0 }, { n: "out", x: 32, y: 16 }] });
lib.icon({ id: "lna", name: "Low-noise amplifier (LNA)", group: TEL, prefix: "U", tags: "rf amplifier lna", w: 64, h: 48,
  d: P([8, 0, 56, 24, 8, 48], true) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 26, y: 28, t: "LNA", s: 9 }], ports: "lr" });
lib.icon({ id: "power-amp", name: "Power amplifier (PA)", group: TEL, prefix: "U", tags: "rf amplifier pa", w: 64, h: 48,
  d: P([8, 0, 56, 24, 8, 48], true) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 24, y: 28, t: "PA", s: 9 }], ports: "lr" });
lib.icon({ id: "splitter", name: "Power splitter / divider", group: TEL, prefix: "U", tags: "splitter divider combiner wilkinson", w: 64, h: 48,
  d: R(0, 0, 64, 48) + L(0, 24, 24, 24) + L(24, 24, 64, 8) + L(24, 24, 64, 40), ports: [{ n: "in", x: 0, y: 24 }, { n: "out1", x: 64, y: 8 }, { n: "out2", x: 64, y: 40 }] });
lib.icon({ id: "combiner", name: "Combiner", group: TEL, prefix: "U", tags: "combiner adder rf", w: 64, h: 48,
  d: R(0, 0, 64, 48) + L(0, 8, 40, 24) + L(0, 40, 40, 24) + L(40, 24, 64, 24), ports: [{ n: "in1", x: 0, y: 8 }, { n: "in2", x: 0, y: 40 }, { n: "out", x: 64, y: 24 }] });
lib.icon({ id: "coupler", name: "Directional coupler", group: TEL, prefix: "U", tags: "coupler rf sampler", w: 64, h: 48,
  d: R(0, 0, 64, 48) + L(0, 16, 64, 16) + "M8 32C24 22 40 22 56 32",
  ports: [{ n: "in", x: 0, y: 16 }, { n: "thru", x: 64, y: 16 }, { n: "cpl", x: 64, y: 40 }, { n: "iso", x: 0, y: 40 }] });
lib.icon({ id: "circulator", name: "Circulator", group: TEL, prefix: "U", tags: "circulator isolator rf", w: 32, h: 32,
  d: C(16, 16, 16) + A(16, 16, 8, -200, 70) + head(18.7, 23.5, 150, 5, 2.5), ports: [{ n: "1", x: 0, y: 16 }, { n: "2", x: 32, y: 16 }, { n: "3", x: 16, y: 32 }] });
lib.icon({ id: "rf-isolator", name: "RF isolator", group: TEL, prefix: "U", tags: "isolator one way", w: 48, h: 32,
  d: R(0, 0, 48, 32) + arrowLine(10, 16, 38, 16), ports: "lr" });
lib.icon({ id: "duplexer", name: "Duplexer", group: TEL, prefix: "U", tags: "diplexer duplexer tx rx antenna", w: 64, h: 48,
  d: R(0, 0, 64, 48) + L(0, 12, 32, 12) + L(0, 36, 32, 36) + L(32, 12, 32, 36) + L(32, 24, 64, 24), ports: [{ n: "tx", x: 0, y: 8 }, { n: "rx", x: 0, y: 40 }, { n: "ant", x: 64, y: 24 }] });
lib.icon({ id: "rf-load", name: "Matched load (termination)", group: TEL, prefix: "R", tags: "50 ohm terminator dummy load", w: 32, h: 32,
  d: L(0, 16, 12, 16) + R(12, 8, 12, 16) + L(24, 16, 32, 16) + L(32, 6, 32, 26), ports: [{ n: "in", x: 0, y: 16 }] });
lib.icon({ id: "noise-source", name: "Noise source", group: TEL, prefix: "N", tags: "awgn noise generator", w: 32, h: 32,
  d: C(16, 16, 16) + P([6, 16, 9, 10, 12, 22, 15, 8, 18, 24, 21, 11, 24, 20, 26, 16]), ports: [{ n: "N", x: 16, y: 0 }, { n: "out", x: 32, y: 16 }, { n: "S", x: 16, y: 32 }] });
lib.icon({ id: "awgn-channel", name: "AWGN channel", group: TEL, prefix: "", tags: "additive white gaussian noise channel model", w: 64, h: 48,
  d: L(0, 32, 24, 32) + C(32, 32, 8) + L(32, 28, 32, 36) + L(28, 32, 36, 32) + L(40, 32, 64, 32) + L(32, 8, 32, 24) + head(32, 24, 90, 6, 3), text: [{ x: 38, y: 10, t: "n(t)", s: 9, a: "start" }],
  ports: [{ n: "in", x: 0, y: 32 }, { n: "out", x: 64, y: 32 }, { n: "n", x: 32, y: 8 }] });

// ---------- optical ----------
lib.icon({ id: "laser", name: "Laser transmitter", group: OPT, prefix: "U", tags: "laser diode optical transmitter", w: 64, h: 48,
  d: R(0, 0, 48, 48) + arrowLine(30, 24, 62, 24) + arrowLine(34, 16, 60, 10) + arrowLine(34, 32, 60, 38), text: [{ x: 18, y: 28, t: "LD", s: 10 }], ports: [{ n: "in", x: 0, y: 24 }, { n: "out", x: 64, y: 24 }] });
lib.icon({ id: "photodetector", name: "Optical receiver (photodetector)", group: OPT, prefix: "U", tags: "photodiode pin apd optical receiver", w: 64, h: 48,
  d: R(16, 0, 48, 48) + arrowLine(0, 24, 28, 17) + arrowLine(0, 24, 28, 31), text: [{ x: 44, y: 28, t: "PD", s: 10 }], ports: [{ n: "in", x: 0, y: 24 }, { n: "out", x: 64, y: 24 }] });
lib.icon({ id: "fiber", name: "Optical fibre", group: OPT, prefix: "", tags: "fiber link single mode multimode cable", w: 96, h: 32,
  d: L(0, 16, 32, 16) + C(48, 16, 12) + C(48, 16, 7) + L(64, 16, 96, 16) + L(60, 16, 64, 16), ports: "lr" });
lib.icon({ id: "optical-splitter", name: "Optical splitter (PON)", group: OPT, prefix: "U", tags: "pon splitter fttx gpon", w: 64, h: 48,
  d: P([0, 18, 32, 18, 64, 2, 64, 46, 32, 30, 0, 30], true), text: [{ x: 38, y: 28, t: "1:N", s: 9 }], ports: [{ n: "in", x: 0, y: 24 }, { n: "out1", x: 64, y: 8 }, { n: "out2", x: 64, y: 24 }, { n: "out3", x: 64, y: 40 }] });
lib.icon({ id: "optical-amp", name: "Optical amplifier (EDFA)", group: OPT, prefix: "U", tags: "edfa optical amplifier", w: 64, h: 48,
  d: P([8, 0, 56, 24, 8, 48], true) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 26, y: 28, t: "OA", s: 9 }], ports: "lr" });
lib.icon({ id: "wdm-mux", name: "WDM multiplexer", group: OPT, prefix: "U", tags: "wdm dwdm cwdm wavelength", w: 48, h: 64,
  d: P([0, 0, 48, 16, 48, 48, 0, 64], true), text: [{ x: 24, y: 36, t: "λ", s: 14 }], ports: [{ n: "l1", x: 0, y: 16 }, { n: "l2", x: 0, y: 32 }, { n: "l3", x: 0, y: 48 }, { n: "out", x: 48, y: 32 }] });
lib.icon({ id: "olt", name: "OLT / ONT", group: OPT, prefix: "U", tags: "olt ont onu pon terminal", w: 64, h: 32,
  d: R(0, 0, 64, 32), text: [{ x: 32, y: 20, t: "OLT/ONT", s: 9 }], ports: "lr" });

export const NETWORK = lib.list;
