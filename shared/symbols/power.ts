// Power electronics: switching devices, converter blocks (IEC 60617 converter symbols with
// ~ and = marks), drive and control ICs, rectifier bridges, energy sources and storage.
import { arrowLine, C, head, L, Lib, P, R, sine } from "./dsl";

const lib = new Lib("power");
const DEV = "Power semiconductors", CONV = "Converters", DRV = "Drive & control", BRG = "Bridges & stages", SRC = "Sources & storage";

const vtri = (y0: number, y1: number, x: number, hw: number) => P([x - hw, y0, x + hw, y0, x, y1], true); // pointing down

// ---------- power semiconductors (vertical, anode/collector on top) ----------
lib.add({ id: "power-diode", name: "Power diode", group: DEV, prefix: "D", tags: "rectifier diode freewheeling", w: 32, h: 64, labels: "side", d: L(16, 0, 16, 22) + vtri(22, 40, 16, 11) + L(5, 40, 27, 40) + L(16, 40, 16, 64), ports: [{ n: "A", x: 16, y: 0 }, { n: "K", x: 16, y: 64 }] });
lib.add({ id: "scr", name: "Thyristor (SCR)", group: DEV, prefix: "Q", tags: "thyristor scr silicon controlled rectifier", w: 48, h: 64, labels: "side",
  d: L(16, 0, 16, 22) + vtri(22, 40, 16, 11) + L(5, 40, 27, 40) + L(16, 40, 16, 64) + L(22, 40, 34, 48) + L(34, 48, 48, 48), ports: [{ n: "A", x: 16, y: 0 }, { n: "K", x: 16, y: 64 }, { n: "G", x: 48, y: 48 }] });
lib.add({ id: "gto", name: "GTO thyristor", group: DEV, prefix: "Q", tags: "gate turn off thyristor", w: 48, h: 64, labels: "side",
  d: L(16, 0, 16, 22) + vtri(22, 40, 16, 11) + L(5, 40, 27, 40) + L(16, 40, 16, 64) + L(22, 40, 34, 48) + L(34, 48, 48, 48) + L(24, 44, 34, 51), ports: [{ n: "A", x: 16, y: 0 }, { n: "K", x: 16, y: 64 }, { n: "G", x: 48, y: 48 }] });
lib.add({ id: "triac", name: "Triac", group: DEV, prefix: "Q", tags: "ac switch bidirectional thyristor", w: 48, h: 64, labels: "side",
  d: L(16, 0, 16, 22) + L(4, 22, 28, 22) + L(4, 40, 28, 40) + P([4, 22, 16, 22, 10, 40], true) + P([16, 40, 28, 40, 22, 22], true) + L(16, 40, 16, 64) + L(10, 40, 30, 48) + L(30, 48, 48, 48),
  ports: [{ n: "MT2", x: 16, y: 0 }, { n: "MT1", x: 16, y: 64 }, { n: "G", x: 48, y: 48 }] });
lib.add({ id: "diac", name: "Diac", group: DEV, prefix: "D", tags: "trigger diode bidirectional", w: 32, h: 64, labels: "side",
  d: L(16, 0, 16, 22) + L(4, 22, 28, 22) + L(4, 40, 28, 40) + P([4, 22, 16, 22, 10, 40], true) + P([16, 40, 28, 40, 22, 22], true) + L(16, 40, 16, 64), ports: [{ n: "1", x: 16, y: 0 }, { n: "2", x: 16, y: 64 }] });
const igbtBody = L(0, 32, 20, 32) + L(20, 18, 20, 46) + L(26, 16, 26, 48) + L(26, 24, 48, 12) + L(48, 12, 48, 0) + L(26, 40, 48, 52) + L(48, 52, 48, 64);
lib.add({ id: "igbt", name: "IGBT", group: DEV, prefix: "Q", tags: "insulated gate bipolar transistor switch", w: 64, h: 64, labels: "side", d: igbtBody, f: head(45, 50.3, 28.6), ports: [{ n: "G", x: 0, y: 32 }, { n: "C", x: 48, y: 0 }, { n: "E", x: 48, y: 64 }] });
lib.add({ id: "igbt-diode", name: "IGBT with anti-parallel diode", group: DEV, prefix: "Q", tags: "igbt freewheeling diode module", w: 80, h: 64, labels: "side",
  d: igbtBody + L(48, 8, 68, 8) + L(68, 8, 68, 22) + P([60, 40, 76, 40, 68, 24], true) + L(60, 24, 76, 24) + L(68, 40, 68, 56) + L(68, 56, 48, 56), f: head(45, 50.3, 28.6), ports: [{ n: "G", x: 0, y: 32 }, { n: "C", x: 48, y: 0 }, { n: "E", x: 48, y: 64 }] });
lib.add({ id: "power-mosfet", name: "Power MOSFET (with body diode)", group: DEV, prefix: "Q", tags: "mosfet n-channel switch body diode", w: 80, h: 64, labels: "side",
  d: L(0, 40, 20, 40) + L(20, 18, 20, 46) + L(28, 14, 28, 22) + L(28, 28, 28, 36) + L(28, 42, 28, 50) + L(28, 18, 48, 18) + L(48, 18, 48, 0) + L(28, 46, 48, 46) + L(48, 46, 48, 64) + L(28, 32, 48, 32) + L(48, 32, 48, 46) +
    L(48, 8, 68, 8) + L(68, 8, 68, 24) + P([60, 40, 76, 40, 68, 24], true) + L(60, 24, 76, 24) + L(68, 40, 68, 56) + L(68, 56, 48, 56),
  f: head(29, 32, 180), ports: [{ n: "D", x: 48, y: 0 }, { n: "G", x: 0, y: 40 }, { n: "S", x: 48, y: 64 }] });
lib.add({ id: "sic-mosfet", name: "SiC / GaN power transistor", group: DEV, prefix: "Q", tags: "silicon carbide gallium nitride wide bandgap hemt", w: 64, h: 64, labels: "side",
  d: L(0, 40, 20, 40) + L(20, 18, 20, 46) + L(28, 14, 28, 50) + L(28, 18, 48, 18) + L(48, 18, 48, 0) + L(28, 46, 48, 46) + L(48, 46, 48, 64), text: [{ x: 40, y: 36, t: "WBG", s: 7, a: "start" }], ports: [{ n: "D", x: 48, y: 0 }, { n: "G", x: 0, y: 40 }, { n: "S", x: 48, y: 64 }] });
lib.add({ id: "shunt-resistor", name: "Current shunt (4-terminal)", group: DEV, prefix: "R", tags: "shunt current sense kelvin", w: 64, h: 48, labels: "side",
  d: L(0, 16, 16, 16) + R(16, 10, 32, 12) + L(48, 16, 64, 16) + L(20, 22, 20, 32) + L(20, 32, 24, 32) + L(24, 32, 24, 48) + L(44, 22, 44, 32) + L(44, 32, 40, 32) + L(40, 32, 40, 48),
  ports: [{ n: "I+", x: 0, y: 16 }, { n: "I-", x: 64, y: 16 }, { n: "S+", x: 24, y: 48 }, { n: "S-", x: 40, y: 48 }] });

// ---------- converter blocks: square divided by a diagonal, input mark top-left, output bottom-right ----------
const conv = (id: string, name: string, inMark: string, outMark: string, tags: string) =>
  lib.icon({ id, name, group: CONV, prefix: "U", tags: "converter " + tags, w: 80, h: 64, d: R(16, 0, 48, 64) + L(16, 64, 64, 0) + L(0, 32, 16, 32) + L(64, 32, 80, 32) + mark(inMark, 28, 18) + mark(outMark, 52, 48), ports: "lr" });
function mark(m: string, x: number, y: number): string {
  if (m === "~") return sine(x - 8, y, 16, 4);
  if (m === "=") return L(x - 8, y - 3, x + 8, y - 3) + L(x - 8, y + 3, x + 8, y + 3);
  if (m === "3~") return sine(x - 8, y - 4, 16, 3) + sine(x - 8, y + 4, 16, 3);
  return "";
}
conv("rectifier", "Rectifier (AC → DC)", "~", "=", "ac dc rectifier");
conv("inverter", "Inverter (DC → AC)", "=", "~", "dc ac inverter");
conv("dc-dc", "DC-DC converter", "=", "=", "dc dc buck boost smps");
conv("ac-ac", "AC-AC converter (frequency)", "~", "~", "cycloconverter frequency changer");
conv("inverter-3ph", "Three-phase inverter", "=", "3~", "three phase vfd inverter");
conv("rectifier-3ph", "Three-phase rectifier", "3~", "=", "three phase rectifier");
const topo = (id: string, name: string, title: string, tags: string) =>
  lib.box({ id, name, group: CONV, prefix: "U", tags: "converter smps " + tags, title, left: ["VIN", "EN"], right: ["VOUT", "PG"], bottom: ["GND"] });
topo("buck", "Buck (step-down) converter", "BUCK", "step down regulator");
topo("boost", "Boost (step-up) converter", "BOOST", "step up regulator");
topo("buck-boost", "Buck-boost converter", "BUCK-BOOST", "inverting sepic");
topo("flyback", "Flyback converter", "FLYBACK", "isolated offline");
topo("forward", "Forward converter", "FORWARD", "isolated");
topo("llc", "LLC resonant converter", "LLC", "resonant isolated");
lib.box({ id: "pfc", name: "Power factor correction (PFC)", group: CONV, prefix: "U", tags: "pfc boost active", title: "PFC", left: ["AC_L", "AC_N"], right: ["DC+", "DC-"] });
lib.box({ id: "charger-mppt", name: "MPPT charge controller", group: CONV, prefix: "U", tags: "solar mppt charger", title: "MPPT", left: ["PV+", "PV-"], right: ["BAT+", "BAT-", "LOAD"] });

// ---------- drive and control ----------
lib.box({ id: "gate-driver", name: "Gate driver (high/low side)", group: DRV, prefix: "U", tags: "half bridge driver bootstrap ir2110", title: "GATE DRV", left: ["HIN", "LIN", "~SD"], right: ["HO", "VS", "VB", "LO"], top: ["VCC"], bottom: ["COM"] });
lib.box({ id: "gate-driver-isolated", name: "Isolated gate driver", group: DRV, prefix: "U", tags: "isolated driver sic igbt", title: "ISO DRV", left: ["IN+", "IN-", "VCC1"], right: ["OUT", "VCC2", "VEE2"] });
lib.box({ id: "pwm-controller", name: "PWM controller", group: DRV, prefix: "U", tags: "pwm smps controller uc3843", title: "PWM", left: ["FB", "COMP", "CS", "RT/CT"], right: ["OUT", "VREF"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "motor-controller", name: "Motor controller (FOC)", group: DRV, prefix: "U", tags: "bldc foc pmsm controller", title: "FOC", left: ["IA", "IB", "IC", "ENC"], right: ["PWM_U", "PWM_V", "PWM_W"] });
lib.box({ id: "bms", name: "Battery management system (BMS)", group: DRV, prefix: "U", tags: "bms balancing protection cells", title: "BMS", left: ["B1", "B2", "B3", "B4", "B-"], right: ["P+", "P-", "CHG", "DSG"] });
lib.box({ id: "hall-current-sensor", name: "Hall current sensor (closed loop)", group: DRV, prefix: "U", tags: "lem current transducer", title: "I-SENSE", left: ["IP+", "IP-"], right: ["VOUT"], top: ["VCC"], bottom: ["GND"] });

// ---------- bridges and stages ----------
/** A diode drawn on the line from anode (ax, ay) to cathode (kx, ky), at its middle. */
function diodeOn(ax: number, ay: number, kx: number, ky: number): string {
  const len = Math.hypot(kx - ax, ky - ay), ux = (kx - ax) / len, uy = (ky - ay) / len, nx = -uy * 6, ny = ux * 6;
  const mx = (ax + kx) / 2, my = (ay + ky) / 2, bx = mx - ux * 5, by = my - uy * 5, tx = mx + ux * 5, ty = my + uy * 5;
  return P([bx + nx, by + ny, bx - nx, by - ny, tx, ty], true) + L(tx + nx, ty + ny, tx - nx, ty - ny);
}
lib.add({ id: "bridge-rectifier", name: "Bridge rectifier (single-phase)", group: BRG, prefix: "D", tags: "diode bridge full wave graetz", w: 64, h: 64, labels: "side",
  // four diodes on the diamond's edges: both cathodes at + (top), both anodes at − (bottom)
  d: P([32, 0, 64, 32, 32, 64, 0, 32], true) + diodeOn(0, 32, 32, 0) + diodeOn(64, 32, 32, 0) + diodeOn(32, 64, 0, 32) + diodeOn(32, 64, 64, 32),
  text: [{ x: 32, y: 14, t: "+", s: 9 }, { x: 32, y: 58, t: "−", s: 9 }, { x: 12, y: 36, t: "~", s: 9 }, { x: 52, y: 36, t: "~", s: 9 }],
  ports: [{ n: "+", x: 32, y: 0 }, { n: "-", x: 32, y: 64 }, { n: "AC1", x: 0, y: 32 }, { n: "AC2", x: 64, y: 32 }] });
lib.box({ id: "bridge-rectifier-3ph", name: "Three-phase bridge rectifier", group: BRG, prefix: "D", tags: "six pulse diode bridge", title: "3~ / =", left: ["L1", "L2", "L3"], right: ["DC+", "DC-"] });
lib.box({ id: "half-bridge", name: "Half-bridge power stage", group: BRG, prefix: "Q", tags: "totem pole switching leg", title: "½-BRIDGE", left: ["HI", "LO"], right: ["SW"], top: ["V+"], bottom: ["GND"] });
lib.box({ id: "h-bridge", name: "H-bridge power stage", group: BRG, prefix: "Q", tags: "full bridge motor dc", title: "H-BRIDGE", left: ["IN1", "IN2", "EN"], right: ["OUTA", "OUTB"], top: ["V+"], bottom: ["GND"] });
lib.box({ id: "three-phase-bridge", name: "Three-phase inverter bridge", group: BRG, prefix: "Q", tags: "six switch inverter bldc", title: "3φ BRIDGE", left: ["UH", "UL", "VH", "VL", "WH", "WL"], right: ["U", "V", "W"], top: ["DC+"], bottom: ["DC-"] });
lib.add({ id: "snubber", name: "RC snubber", group: BRG, prefix: "SN", tags: "snubber rc damping", w: 32, h: 96, labels: "side",
  d: L(16, 0, 16, 20) + R(10, 20, 12, 24) + L(16, 44, 16, 58) + L(4, 58, 28, 58) + L(4, 64, 28, 64) + L(16, 64, 16, 96), ports: [{ n: "1", x: 16, y: 0 }, { n: "2", x: 16, y: 96 }] });

// ---------- sources and storage ----------
lib.add({ id: "battery-pack", name: "Battery pack", group: SRC, prefix: "BT", tags: "lithium pack energy storage", w: 32, h: 64, labels: "side",
  d: L(16, 0, 16, 20) + L(4, 20, 28, 20) + R(10, 26, 12, 2) + L(4, 34, 28, 34) + R(10, 40, 12, 2) + L(16, 42, 16, 64), text: [{ x: 30, y: 18, t: "+", s: 10, a: "start" }], ports: [{ n: "+", x: 16, y: 0 }, { n: "-", x: 16, y: 64 }] });
lib.add({ id: "supercapacitor", name: "Supercapacitor", group: SRC, prefix: "C", tags: "ultracapacitor edlc", w: 32, h: 64, labels: "side",
  d: L(16, 0, 16, 26) + L(4, 26, 28, 26) + "M4 38Q16 32 28 38" + L(16, 35, 16, 64) + L(4, 22, 28, 22), text: [{ x: 30, y: 20, t: "+", s: 10, a: "start" }], ports: [{ n: "+", x: 16, y: 0 }, { n: "-", x: 16, y: 64 }] });
lib.icon({ id: "pv-cell", name: "Photovoltaic cell", group: SRC, prefix: "PV", tags: "solar cell", w: 48, h: 64, d: L(24, 0, 24, 24) + L(12, 24, 36, 24) + R(18, 30, 12, 2) + L(24, 32, 24, 64) + C(24, 28, 16) + arrowLine(0, 4, 10, 14) + arrowLine(6, 0, 16, 10), ports: [{ n: "+", x: 24, y: 0 }, { n: "-", x: 24, y: 64 }] });
lib.icon({ id: "fuel-cell", name: "Fuel cell", group: SRC, prefix: "FC", tags: "hydrogen", w: 64, h: 48, d: R(8, 8, 48, 32) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 32, y: 28, t: "FC", s: 11 }], ports: [{ n: "+", x: 0, y: 24 }, { n: "-", x: 64, y: 24 }] });
lib.icon({ id: "dc-bus", name: "DC link / DC bus", group: SRC, prefix: "", tags: "dc link bus capacitor", w: 160, h: 32, d: L(0, 8, 160, 8) + L(0, 24, 160, 24), text: [{ x: 4, y: 6, t: "DC+", s: 7, a: "start" }, { x: 4, y: 31, t: "DC−", s: 7, a: "start" }],
  ports: [{ n: "P1", x: 32, y: 8 }, { n: "P2", x: 80, y: 8 }, { n: "P3", x: 128, y: 8 }, { n: "N1", x: 32, y: 24 }, { n: "N2", x: 80, y: 24 }, { n: "N3", x: 128, y: 24 }] });
lib.icon({ id: "ev-charger", name: "EV charger", group: SRC, prefix: "", tags: "electric vehicle charging evse", w: 64, h: 64, d: R(16, 4, 32, 56) + R(22, 10, 20, 14) + L(32, 60, 32, 64) + "M48 20h6v24" + C(54, 48, 4), text: [{ x: 32, y: 44, t: "EV", s: 10 }], ports: [{ n: "AC", x: 32, y: 64 }] });

export const POWER = lib.list;
