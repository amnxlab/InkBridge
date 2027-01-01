// Analog electronics: passives, semiconductors, amplifiers, sources, switches, meters, signal blocks, supplies.
import { A, arrowLine, C, coil, head, join, L, Lib, P, R, sine, zigzag } from "./dsl";

const lib = new Lib("analog");
const PAS = "Passives", SEMI = "Diodes & transistors", AMP = "Amplifiers", SRC = "Sources & grounds", SW = "Switches & I/O parts", MET = "Meters", SIG = "Filters & signal blocks", PSU = "Power supplies";

// ---------- passives ----------
lib.two({ id: "resistor-iec", name: "Resistor", std: "IEC", group: PAS, prefix: "R", tags: "resistance ohm", body: R(16, 10, 32, 12) });
lib.two({ id: "resistor-ansi", name: "Resistor", std: "ANSI", group: PAS, prefix: "R", tags: "resistance ohm zigzag", body: zigzag(16, 16, 32, 6) });
lib.two({ id: "resistor-variable-iec", name: "Variable resistor", std: "IEC", group: PAS, prefix: "R", tags: "rheostat adjustable", body: R(16, 10, 32, 12) + arrowLine(14, 28, 50, 3) });
lib.two({ id: "resistor-variable-ansi", name: "Variable resistor", std: "ANSI", group: PAS, prefix: "R", tags: "rheostat adjustable", body: zigzag(16, 16, 32, 6) + arrowLine(14, 28, 50, 3) });
lib.add({ id: "potentiometer-iec", name: "Potentiometer", std: "IEC", group: PAS, prefix: "RV", tags: "pot wiper trimmer", w: 64, h: 48, labels: "side",
  d: L(0, 16, 16, 16) + R(16, 10, 32, 12) + L(48, 16, 64, 16) + L(32, 48, 32, 30), f: head(32, 23, -90), ports: [{ n: "1", x: 0, y: 16 }, { n: "2", x: 64, y: 16 }, { n: "W", x: 32, y: 48 }] });
lib.add({ id: "potentiometer-ansi", name: "Potentiometer", std: "ANSI", group: PAS, prefix: "RV", tags: "pot wiper", w: 64, h: 48, labels: "side",
  d: L(0, 16, 16, 16) + zigzag(16, 16, 32, 6) + L(48, 16, 64, 16) + L(32, 48, 32, 30), f: head(32, 23, -90), ports: [{ n: "1", x: 0, y: 16 }, { n: "2", x: 64, y: 16 }, { n: "W", x: 32, y: 48 }] });
lib.two({ id: "trimmer-iec", name: "Trimmer resistor (preset)", std: "IEC", group: PAS, prefix: "RV", tags: "preset adjust", body: R(16, 10, 32, 12) + L(14, 28, 50, 4) + L(46, 1, 54, 7) });
lib.two({ id: "thermistor-ntc", name: "Thermistor (NTC)", group: PAS, prefix: "TH", tags: "temperature sensor ntc ptc", body: R(16, 10, 32, 12) + P([8, 30, 16, 30, 50, 3]), text: [{ x: 56, y: 31, t: "−t°", s: 8, a: "start" }] });
lib.two({ id: "thermistor-ptc", name: "Thermistor (PTC)", group: PAS, prefix: "TH", tags: "temperature sensor ptc", body: R(16, 10, 32, 12) + P([8, 30, 16, 30, 50, 3]), text: [{ x: 56, y: 31, t: "+t°", s: 8, a: "start" }] });
lib.two({ id: "ldr", name: "Photoresistor (LDR)", group: PAS, prefix: "R", tags: "light dependent resistor photocell", h: 48, body: R(16, 18, 32, 12) + arrowLine(12, 2, 21, 13) + arrowLine(23, 2, 32, 13) });
lib.two({ id: "varistor", name: "Varistor (VDR/MOV)", group: PAS, prefix: "RV", tags: "mov surge voltage dependent", body: R(16, 10, 32, 12) + P([8, 30, 16, 30, 50, 3]), text: [{ x: 56, y: 31, t: "U", s: 8, a: "start" }] });
lib.two({ id: "fuse-iec", name: "Fuse", std: "IEC", group: PAS, prefix: "F", tags: "protection", body: R(16, 10, 32, 12) + L(16, 16, 48, 16) });
lib.two({ id: "fuse-ansi", name: "Fuse", std: "ANSI", group: PAS, prefix: "F", tags: "protection", body: sine(16, 16, 32, 7) });
lib.two({ id: "capacitor", name: "Capacitor", group: PAS, prefix: "C", tags: "cap ceramic film farad", leads: [29, 35], body: L(29, 4, 29, 28) + L(35, 4, 35, 28) });
lib.two({ id: "capacitor-polarized-iec", name: "Polarized capacitor (electrolytic)", std: "IEC", group: PAS, prefix: "C", tags: "electrolytic tantalum polarised", leads: [29, 33], ports: ["+", "-"],
  body: L(29, 4, 29, 28) + R(33, 4, 5, 24) + L(38, 16, 38, 16), text: [{ x: 22, y: 10, t: "+", s: 10 }] });
lib.two({ id: "capacitor-polarized-ansi", name: "Polarized capacitor (electrolytic)", std: "ANSI", group: PAS, prefix: "C", tags: "electrolytic tantalum polarised", leads: [29, 35], ports: ["+", "-"],
  body: L(29, 4, 29, 28) + "M38 4Q31 16 38 28", text: [{ x: 22, y: 10, t: "+", s: 10 }] });
lib.two({ id: "capacitor-variable", name: "Variable capacitor", group: PAS, prefix: "C", tags: "tuning trimmer", leads: [29, 35], body: L(29, 4, 29, 28) + L(35, 4, 35, 28) + arrowLine(18, 28, 46, 3) });
lib.two({ id: "capacitor-trimmer", name: "Trimmer capacitor", group: PAS, prefix: "C", tags: "preset", leads: [29, 35], body: L(29, 4, 29, 28) + L(35, 4, 35, 28) + L(18, 28, 46, 4) + L(42, 1, 50, 7) });
lib.two({ id: "inductor", name: "Inductor", group: PAS, prefix: "L", tags: "coil choke henry", body: coil(16, 16, 32, 4) });
lib.two({ id: "inductor-core", name: "Inductor, iron core", group: PAS, prefix: "L", tags: "choke laminated", body: coil(16, 16, 32, 4) + L(16, 6, 48, 6) + L(16, 9, 48, 9) });
lib.two({ id: "inductor-ferrite", name: "Inductor, ferrite core", group: PAS, prefix: "L", tags: "choke powder", body: coil(16, 16, 32, 4) + [16, 24, 32, 40].map((x) => L(x, 7, x + 5, 7)).join("") });
lib.two({ id: "inductor-variable", name: "Variable inductor", group: PAS, prefix: "L", tags: "adjustable", body: coil(16, 16, 32, 4) + arrowLine(14, 28, 50, 3) });
lib.two({ id: "ferrite-bead", name: "Ferrite bead", group: PAS, prefix: "FB", tags: "emi suppression", body: L(16, 16, 48, 16) + P([24, 27, 30, 5, 42, 5, 36, 27], true) });
lib.two({ id: "crystal", name: "Crystal / quartz resonator", group: PAS, prefix: "Y", tags: "xtal oscillator quartz", leads: [24, 40], body: L(24, 6, 24, 26) + L(40, 6, 40, 26) + R(28, 8, 8, 16) });
lib.add({ id: "resonator", name: "Ceramic resonator (3-pin)", group: PAS, prefix: "Y", tags: "xtal oscillator", w: 64, h: 48, labels: "side",
  d: L(0, 16, 24, 16) + L(40, 16, 64, 16) + L(24, 6, 24, 26) + L(40, 6, 40, 26) + R(28, 8, 8, 16) + L(32, 24, 32, 48) + L(24, 34, 40, 34) + L(24, 30, 24, 34) + L(40, 30, 40, 34),
  ports: [{ n: "1", x: 0, y: 16 }, { n: "2", x: 64, y: 16 }, { n: "G", x: 32, y: 48 }] });
const vcoil = (x: number, y0: number, loops: number, right: boolean) => {
  let d = `M${x} ${y0}`;
  for (let i = 0; i < loops; i++) d += `A4 4 0 0 ${right ? 1 : 0} ${x} ${y0 + (i + 1) * 8}`;
  return d;
};
lib.add({ id: "transformer", name: "Transformer (signal)", group: PAS, prefix: "T", tags: "coupled inductor isolation", w: 64, h: 64, labels: "side",
  d: L(0, 16, 24, 16) + L(0, 48, 24, 48) + L(40, 16, 64, 16) + L(40, 48, 64, 48) + vcoil(24, 16, 4, true) + vcoil(40, 16, 4, false) + L(30, 12, 30, 52) + L(34, 12, 34, 52),
  f: C(20, 11, 1.8) + C(44, 11, 1.8), ports: [{ n: "P1", x: 0, y: 16 }, { n: "P2", x: 0, y: 48 }, { n: "S1", x: 64, y: 16 }, { n: "S2", x: 64, y: 48 }] });

// ---------- diodes ----------
const tri = (x0: number, x1: number, y: number, hh: number) => P([x0, y - hh, x0, y + hh, x1, y], true);
lib.two({ id: "diode", name: "Diode", group: SEMI, prefix: "D", tags: "rectifier", leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 16, 10) + L(40, 6, 40, 26) });
lib.two({ id: "zener", name: "Zener diode", group: SEMI, prefix: "D", tags: "voltage reference regulator", leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 16, 10) + P([35, 4, 40, 6, 40, 26, 45, 28]) });
lib.two({ id: "schottky", name: "Schottky diode", group: SEMI, prefix: "D", tags: "fast low drop", leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 16, 10) + P([35, 10, 35, 6, 40, 6, 40, 26, 45, 26, 45, 22]) });
lib.two({ id: "led", name: "LED", group: SEMI, prefix: "D", tags: "light emitting diode indicator", h: 48, leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 24, 10) + L(40, 14, 40, 34) + arrowLine(30, 12, 39, 3) + arrowLine(37, 14, 46, 5) });
lib.two({ id: "photodiode", name: "Photodiode", group: SEMI, prefix: "D", tags: "light sensor", h: 48, leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 24, 10) + L(40, 14, 40, 34) + arrowLine(40, 2, 31, 11) + arrowLine(47, 5, 38, 14) });
lib.two({ id: "varactor", name: "Varactor (varicap)", group: SEMI, prefix: "D", tags: "tuning diode capacitance", leads: [24, 44], ports: ["A", "K"], body: tri(24, 38, 16, 10) + L(38, 6, 38, 26) + L(44, 6, 44, 26) + L(38, 16, 44, 16) });
lib.two({ id: "tvs-bidirectional", name: "TVS diode (bidirectional)", group: SEMI, prefix: "D", tags: "esd surge transient suppressor", leads: [16, 48], body: tri(16, 32, 16, 10) + P([48, 6, 48, 26, 32, 16], true) + P([27, 4, 32, 6, 32, 26, 37, 28]) });
lib.two({ id: "tunnel-diode", name: "Tunnel diode", group: SEMI, prefix: "D", tags: "esaki", leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 16, 10) + P([36, 6, 40, 6, 40, 26, 36, 26]) });
lib.two({ id: "constant-current-diode", name: "Current-regulating diode", group: SEMI, prefix: "D", tags: "ccr", leads: [16, 48], ports: ["A", "K"], body: C(32, 16, 12) + tri(26, 38, 16, 7) + L(38, 9, 38, 23) });

// ---------- transistors (64 × 64, ports on the 8-unit grid) ----------
const npnBody = (arrowOut: boolean, circle = true) => {
  const d = join(circle && C(36, 32, 20), L(24, 18, 24, 46), L(24, 26, 48, 10), L(48, 10, 48, 0), L(24, 38, 48, 54), L(48, 54, 48, 64));
  return { d, f: arrowOut ? head(44.4, 51.6, 33.69) : head(27.6, 40.4, 213.69) };
};
const bjtPorts = (top: string, bottom: string) => [{ n: "B", x: 0, y: 32 }, { n: top, x: 48, y: 0 }, { n: bottom, x: 48, y: 64 }];
{
  const n = npnBody(true);
  lib.add({ id: "npn", name: "NPN transistor (BJT)", group: SEMI, prefix: "Q", tags: "bjt bipolar", w: 64, h: 64, labels: "side", d: L(0, 32, 24, 32) + n.d, f: n.f, ports: bjtPorts("C", "E") });
  const p = npnBody(false);
  lib.add({ id: "pnp", name: "PNP transistor (BJT)", group: SEMI, prefix: "Q", tags: "bjt bipolar", w: 64, h: 64, labels: "side", d: L(0, 32, 24, 32) + p.d, f: head(27.6, 23.6, 146.31), ports: bjtPorts("E", "C") });
  const nn = npnBody(true, false);
  lib.add({ id: "npn-nocircle", name: "NPN transistor, no envelope", group: SEMI, prefix: "Q", tags: "bjt bipolar", w: 64, h: 64, labels: "side", d: L(0, 32, 24, 32) + nn.d, f: nn.f, ports: bjtPorts("C", "E") });
  lib.add({ id: "phototransistor", name: "Phototransistor (NPN)", group: SEMI, prefix: "Q", tags: "light sensor optical", w: 64, h: 64, labels: "side",
    d: n.d + arrowLine(2, 18, 13, 27) + arrowLine(2, 30, 13, 39), f: n.f, ports: [{ n: "C", x: 48, y: 0 }, { n: "E", x: 48, y: 64 }] });
  lib.add({ id: "darlington-npn", name: "Darlington pair (NPN)", group: SEMI, prefix: "Q", tags: "bjt bipolar high gain", w: 64, h: 64, labels: "side",
    d: L(0, 32, 16, 32) + L(16, 22, 16, 42) + L(16, 27, 30, 19) + L(30, 19, 30, 8) + L(30, 8, 64, 8) + L(16, 37, 30, 45) + L(30, 45, 30, 48) + L(30, 48, 46, 48) +
      L(46, 38, 46, 58) + L(46, 43, 64, 33) + L(64, 33, 64, 0) + L(46, 53, 64, 61) + L(64, 61, 64, 64),
    f: head(30, 45, 29.74) + head(64, 61, 23.96), ports: [{ n: "B", x: 0, y: 32 }, { n: "C", x: 64, y: 0 }, { n: "E", x: 64, y: 64 }] });
}
const mosfet = (nType: boolean, depletion: boolean) => {
  const channel = depletion ? L(28, 14, 28, 50) : L(28, 14, 28, 22) + L(28, 28, 28, 36) + L(28, 42, 28, 50);
  return {
    d: L(0, 40, 20, 40) + L(20, 18, 20, 46) + channel + L(28, 18, 48, 18) + L(48, 18, 48, 0) + L(28, 46, 48, 46) + L(48, 46, 48, 64) + L(28, 32, 48, 32) + L(48, 32, 48, 46),
    f: nType ? head(29, 32, 180) : head(46, 32, 0),
  };
};
const fetPorts = [{ n: "D", x: 48, y: 0 }, { n: "G", x: 0, y: 40 }, { n: "S", x: 48, y: 64 }];
for (const [id, name, nT, dep] of [["nmos", "N-channel MOSFET (enhancement)", true, false], ["pmos", "P-channel MOSFET (enhancement)", false, false], ["nmos-depletion", "N-channel MOSFET (depletion)", true, true], ["pmos-depletion", "P-channel MOSFET (depletion)", false, true]] as const) {
  const m = mosfet(nT, dep);
  lib.add({ id, name, group: SEMI, prefix: "Q", tags: "fet mosfet transistor switch", w: 64, h: 64, labels: "side", d: m.d, f: m.f, ports: nT ? fetPorts : [{ n: "S", x: 48, y: 0 }, { n: "G", x: 0, y: 40 }, { n: "D", x: 48, y: 64 }] });
}
lib.add({ id: "njfet", name: "N-channel JFET", group: SEMI, prefix: "Q", tags: "fet jfet transistor", w: 64, h: 64, labels: "side",
  d: L(0, 40, 24, 40) + L(24, 14, 24, 50) + L(24, 20, 48, 20) + L(48, 20, 48, 0) + L(24, 44, 48, 44) + L(48, 44, 48, 64), f: head(23, 40, 0), ports: fetPorts });
lib.add({ id: "pjfet", name: "P-channel JFET", group: SEMI, prefix: "Q", tags: "fet jfet transistor", w: 64, h: 64, labels: "side",
  d: L(0, 40, 24, 40) + L(24, 14, 24, 50) + L(24, 20, 48, 20) + L(48, 20, 48, 0) + L(24, 44, 48, 44) + L(48, 44, 48, 64), f: head(6, 40, 180), ports: [{ n: "S", x: 48, y: 0 }, { n: "G", x: 0, y: 40 }, { n: "D", x: 48, y: 64 }] });

// ---------- amplifiers (80 × 64 triangle) ----------
const opTri = P([16, 8, 16, 56, 64, 32], true);
const opIn = L(0, 16, 16, 16) + L(0, 48, 16, 48) + L(64, 32, 80, 32);
const signs = [{ x: 23, y: 20, t: "−", s: 12 }, { x: 23, y: 52, t: "+", s: 12 }];
const opPorts = [{ n: "in-", x: 0, y: 16 }, { n: "in+", x: 0, y: 48 }, { n: "out", x: 80, y: 32 }];
lib.add({ id: "opamp", name: "Op-amp", group: AMP, prefix: "U", tags: "operational amplifier opamp", w: 80, h: 64, labels: "side", d: opTri + opIn, text: signs, ports: opPorts });
lib.add({ id: "opamp-supply", name: "Op-amp with supply pins", group: AMP, prefix: "U", tags: "op-amp opamp rails", w: 80, h: 64, labels: "side",
  d: opTri + opIn + L(40, 0, 40, 20) + L(40, 44, 40, 64), text: [...signs, { x: 44, y: 8, t: "V+", s: 8, a: "start" }, { x: 44, y: 62, t: "V−", s: 8, a: "start" }],
  ports: [...opPorts, { n: "V+", x: 40, y: 0 }, { n: "V-", x: 40, y: 64 }] });
lib.add({ id: "comparator", name: "Comparator", group: AMP, prefix: "U", tags: "schmitt hysteresis", w: 80, h: 64, labels: "side",
  d: opTri + opIn + P([30, 37, 38, 37, 38, 27]) + P([34, 37, 34, 27, 42, 27]), text: signs, ports: opPorts });
lib.add({ id: "instrumentation-amp", name: "Instrumentation amplifier", group: AMP, prefix: "U", tags: "in-amp differential gain", w: 80, h: 64, labels: "side",
  d: opTri + opIn + L(40, 44, 40, 64), text: [...signs, { x: 34, y: 36, t: "IA", s: 9 }, { x: 44, y: 62, t: "REF", s: 7, a: "start" }],
  ports: [...opPorts, { n: "ref", x: 40, y: 64 }] });
lib.add({ id: "fully-differential-amp", name: "Fully differential amplifier", group: AMP, prefix: "U", tags: "differential output adc driver", w: 80, h: 64, labels: "side",
  d: opTri + L(0, 16, 16, 16) + L(0, 48, 16, 48) + L(48, 24, 80, 24) + L(48, 40, 80, 40), text: [...signs, { x: 56, y: 20, t: "+", s: 9 }, { x: 56, y: 52, t: "−", s: 9 }],
  ports: [{ n: "in-", x: 0, y: 16 }, { n: "in+", x: 0, y: 48 }, { n: "out+", x: 80, y: 24 }, { n: "out-", x: 80, y: 40 }] });
lib.two({ id: "buffer-amp", name: "Buffer amplifier (unity gain)", group: AMP, prefix: "U", tags: "follower", leads: [20, 48], body: P([20, 2, 20, 30, 48, 16], true), text: [{ x: 29, y: 20, t: "1", s: 9 }] });
lib.two({ id: "amplifier", name: "Amplifier (block)", group: AMP, prefix: "A", tags: "gain stage triangle", leads: [20, 48], body: P([20, 2, 20, 30, 48, 16], true) });
lib.two({ id: "amplifier-variable", name: "Variable-gain amplifier", group: AMP, prefix: "A", tags: "vga agc", leads: [20, 48], body: P([20, 2, 20, 30, 48, 16], true) + arrowLine(18, 30, 46, 2) });

// ---------- sources and grounds ----------
lib.two({ id: "voltage-source", name: "Voltage source (DC)", group: SRC, prefix: "V", tags: "supply dc", leads: [20, 44], ports: ["+", "-"], body: C(32, 16, 12), text: [{ x: 26, y: 20, t: "+", s: 10 }, { x: 38, y: 20, t: "−", s: 10 }] });
lib.two({ id: "voltage-source-iec", name: "Ideal voltage source", std: "IEC", group: SRC, prefix: "V", tags: "supply", leads: [20, 44], body: C(32, 16, 12) + L(20, 16, 44, 16) });
lib.two({ id: "ac-source", name: "AC voltage source", group: SRC, prefix: "V", tags: "sine alternating generator", leads: [20, 44], body: C(32, 16, 12) + sine(24, 16, 16, 6) });
lib.two({ id: "current-source", name: "Current source", group: SRC, prefix: "I", tags: "constant current", leads: [20, 44], body: C(32, 16, 12) + arrowLine(25, 16, 40, 16) });
lib.two({ id: "current-source-iec", name: "Ideal current source", std: "IEC", group: SRC, prefix: "I", tags: "constant current", leads: [20, 44], body: C(32, 16, 12) + L(32, 4, 32, 28) });
lib.two({ id: "pulse-source", name: "Pulse source", group: SRC, prefix: "V", tags: "square clock", leads: [20, 44], body: C(32, 16, 12) + P([24, 20, 28, 20, 28, 12, 36, 12, 36, 20, 40, 20]) });
lib.two({ id: "vcvs", name: "Controlled voltage source", group: SRC, prefix: "E", tags: "dependent vcvs ccvs", leads: [20, 44], ports: ["+", "-"], body: P([20, 16, 32, 4, 44, 16, 32, 28], true), text: [{ x: 27, y: 20, t: "+", s: 9 }, { x: 37, y: 20, t: "−", s: 9 }] });
lib.two({ id: "cccs", name: "Controlled current source", group: SRC, prefix: "G", tags: "dependent vccs cccs", leads: [20, 44], body: P([20, 16, 32, 4, 44, 16, 32, 28], true) + arrowLine(25, 16, 40, 16) });
lib.two({ id: "battery", name: "Battery (cell)", group: SRC, prefix: "BT", tags: "cell accumulator", leads: [28, 36], ports: ["+", "-"], body: L(28, 4, 28, 28) + R(35, 10, 2, 12), text: [{ x: 21, y: 9, t: "+", s: 10 }] });
lib.two({ id: "battery-multi", name: "Battery (multi-cell)", group: SRC, prefix: "BT", tags: "accumulator pack", leads: [16, 48], ports: ["+", "-"],
  body: L(16, 4, 16, 28) + R(23, 10, 2, 12) + L(41, 4, 41, 28) + R(47, 10, 2, 12) + [27, 31, 35].map((x) => L(x, 16, x + 2, 16)).join(""), text: [{ x: 10, y: 9, t: "+", s: 10 }] });
lib.add({ id: "ground", name: "Ground (earth)", group: SRC, tags: "gnd earth 0v", w: 32, h: 32, labels: "side", d: L(16, 0, 16, 14) + L(4, 14, 28, 14) + L(9, 20, 23, 20) + L(13, 26, 19, 26), ports: [{ n: "G", x: 16, y: 0 }] });
lib.add({ id: "ground-chassis", name: "Chassis ground", group: SRC, tags: "frame gnd", w: 32, h: 32, labels: "side", d: L(16, 0, 16, 14) + L(4, 14, 28, 14) + L(4, 14, 0, 22) + L(16, 14, 12, 22) + L(28, 14, 24, 22), ports: [{ n: "G", x: 16, y: 0 }] });
lib.add({ id: "ground-signal", name: "Signal / analog ground", group: SRC, tags: "agnd 0v reference", w: 32, h: 32, labels: "side", d: L(16, 0, 16, 14) + P([4, 14, 28, 14, 16, 26], true), ports: [{ n: "G", x: 16, y: 0 }] });
lib.add({ id: "ground-digital", name: "Digital ground", group: SRC, tags: "dgnd 0v", w: 32, h: 32, labels: "side", d: L(16, 0, 16, 14) + L(4, 14, 28, 14), f: P([4, 14, 28, 14, 16, 26], true), ports: [{ n: "G", x: 16, y: 0 }] });
lib.add({ id: "rail-vcc", name: "Supply rail (VCC)", group: SRC, tags: "vcc vdd power net", w: 32, h: 32, labels: "side", d: L(16, 32, 16, 12) + L(4, 12, 28, 12), text: [{ x: 16, y: 8, t: "VCC", s: 8 }], ports: [{ n: "1", x: 16, y: 32 }] });
lib.add({ id: "rail-vdd", name: "Supply rail (VDD)", group: SRC, tags: "vdd power net", w: 32, h: 32, labels: "side", d: L(16, 32, 16, 12) + L(4, 12, 28, 12), text: [{ x: 16, y: 8, t: "VDD", s: 8 }], ports: [{ n: "1", x: 16, y: 32 }] });
lib.add({ id: "rail", name: "Supply rail (set value)", group: SRC, tags: "+5v +3v3 +12v power net", w: 32, h: 32, labels: "side", d: L(16, 32, 16, 12) + L(4, 12, 28, 12), ports: [{ n: "1", x: 16, y: 32 }] });
lib.add({ id: "rail-arrow", name: "Supply arrow", group: SRC, tags: "power net up", w: 32, h: 32, labels: "side", d: L(16, 32, 16, 6), f: head(16, 2, -90, 9, 5), ports: [{ n: "1", x: 16, y: 32 }] });
lib.add({ id: "rail-negative", name: "Negative rail (VEE)", group: SRC, tags: "vee vss -12v", w: 32, h: 32, labels: "side", d: L(16, 0, 16, 20) + L(4, 20, 28, 20), text: [{ x: 16, y: 31, t: "VEE", s: 8 }], ports: [{ n: "1", x: 16, y: 0 }] });
lib.add({ id: "antenna", name: "Antenna", group: SRC, tags: "aerial rf", w: 32, h: 48, labels: "side", d: L(16, 48, 16, 4) + L(16, 20, 4, 4) + L(16, 20, 28, 4), ports: [{ n: "1", x: 16, y: 48 }] });

// ---------- switches and parts ----------
lib.two({ id: "switch-spst", name: "Switch (SPST, normally open)", group: SW, prefix: "S", tags: "toggle on off", leads: [20, 44], body: L(20, 16, 43, 5) + L(44, 16, 44, 12) });
lib.two({ id: "switch-spst-nc", name: "Switch (normally closed)", group: SW, prefix: "S", tags: "nc break", leads: [20, 44], body: L(20, 16, 48, 21) + L(44, 16, 44, 23) });
lib.add({ id: "switch-spdt", name: "Switch (SPDT, changeover)", group: SW, prefix: "S", tags: "toggle selector two way", w: 64, h: 32, labels: "side",
  d: L(0, 16, 20, 16) + L(20, 16, 44, 9) + L(46, 8, 64, 8) + L(46, 24, 64, 24), f: C(20, 16, 2), ports: [{ n: "C", x: 0, y: 16 }, { n: "A", x: 64, y: 8 }, { n: "B", x: 64, y: 24 }] });
lib.add({ id: "switch-dpdt", name: "Switch (DPDT)", group: SW, prefix: "S", tags: "double pole double throw", w: 64, h: 64, labels: "side",
  d: L(0, 16, 20, 16) + L(20, 16, 44, 9) + L(46, 8, 64, 8) + L(46, 24, 64, 24) + L(0, 48, 20, 48) + L(20, 48, 44, 41) + L(46, 40, 64, 40) + L(46, 56, 64, 56) + "M32 13L32 45" ,
  f: C(20, 16, 2) + C(20, 48, 2), ports: [{ n: "C1", x: 0, y: 16 }, { n: "A1", x: 64, y: 8 }, { n: "B1", x: 64, y: 24 }, { n: "C2", x: 0, y: 48 }, { n: "A2", x: 64, y: 40 }, { n: "B2", x: 64, y: 56 }] });
lib.two({ id: "pushbutton-no", name: "Push button (normally open)", group: SW, prefix: "S", tags: "momentary tactile key", leads: [20, 44], body: L(20, 16, 20, 12) + L(44, 16, 44, 12) + L(16, 8, 48, 8) + L(32, 8, 32, 1) + L(26, 1, 38, 1) });
lib.two({ id: "pushbutton-nc", name: "Push button (normally closed)", group: SW, prefix: "S", tags: "momentary break", leads: [20, 44], body: L(16, 20, 48, 20) + L(32, 20, 32, 3) + L(26, 3, 38, 3) });
lib.two({ id: "reed-switch", name: "Reed switch", group: SW, prefix: "S", tags: "magnetic", leads: [16, 48], body: `M16 16H26L40 11` + L(38, 16, 48, 16) + `M14 16A18 9 0 0 1 50 16A18 9 0 0 1 14 16Z` });
lib.two({ id: "lamp", name: "Lamp (indicator)", group: SW, prefix: "LP", tags: "light bulb pilot", leads: [20, 44], body: C(32, 16, 12) + L(23.5, 7.5, 40.5, 24.5) + L(40.5, 7.5, 23.5, 24.5) });
lib.add({ id: "speaker", name: "Loudspeaker", group: SW, prefix: "LS", tags: "audio sound", w: 48, h: 48, labels: "side", d: L(0, 16, 12, 16) + L(0, 32, 12, 32) + R(12, 12, 8, 24) + P([20, 12, 36, 0, 36, 48, 20, 36]), ports: [{ n: "1", x: 0, y: 16 }, { n: "2", x: 0, y: 32 }] });
lib.add({ id: "microphone", name: "Microphone", group: SW, prefix: "MK", tags: "audio mic", w: 48, h: 48, labels: "side", d: L(0, 16, 12, 16) + L(0, 32, 12, 32) + L(12, 8, 12, 40) + C(26, 24, 14), ports: [{ n: "1", x: 0, y: 16 }, { n: "2", x: 0, y: 32 }] });
lib.add({ id: "buzzer", name: "Buzzer", group: SW, prefix: "BZ", tags: "piezo beeper sounder", w: 48, h: 48, labels: "side", d: A(24, 30, 14, 180, 360) + L(10, 30, 38, 30) + L(16, 30, 16, 48) + L(32, 30, 32, 48), ports: [{ n: "1", x: 16, y: 48 }, { n: "2", x: 32, y: 48 }] });
lib.add({ id: "test-point", name: "Test point", group: SW, prefix: "TP", tags: "probe", w: 32, h: 32, labels: "side", d: C(16, 10, 6) + L(16, 16, 16, 32), ports: [{ n: "1", x: 16, y: 32 }] });
lib.add({ id: "terminal", name: "Terminal (open connection)", group: SW, prefix: "J", tags: "pin connector input output", w: 32, h: 32, labels: "side", d: L(0, 16, 8, 16) + C(12, 16, 4), ports: [{ n: "1", x: 0, y: 16 }] });
lib.box({ id: "connector-2", name: "Connector, 2 pins", group: SW, prefix: "J", tags: "header terminal block", w: 32, title: "", right: ["1", "2"] });
lib.box({ id: "connector-4", name: "Connector, 4 pins", group: SW, prefix: "J", tags: "header terminal block", w: 32, title: "", right: ["1", "2", "3", "4"] });
lib.box({ id: "connector-8", name: "Connector, 8 pins", group: SW, prefix: "J", tags: "header terminal block", w: 32, title: "", right: ["1", "2", "3", "4", "5", "6", "7", "8"] });
lib.add({ id: "optocoupler", name: "Optocoupler", group: SW, prefix: "U", tags: "optoisolator isolation led phototransistor", w: 96, h: 64, labels: "top",
  d: R(16, 0, 64, 64) + L(0, 16, 32, 16) + L(32, 16, 32, 24) + L(0, 48, 32, 48) + L(32, 48, 32, 40) + P([24, 24, 40, 24, 32, 38], true) + L(24, 40, 40, 40) + arrowLine(42, 30, 52, 30) + arrowLine(42, 36, 52, 36) +
    L(58, 22, 58, 42) + L(58, 28, 70, 18) + L(70, 18, 70, 16) + L(70, 16, 96, 16) + L(58, 36, 70, 46) + L(70, 46, 70, 48) + L(70, 48, 96, 48),
  f: head(68.4, 44.7, 39.8), ports: [{ n: "A", x: 0, y: 16 }, { n: "K", x: 0, y: 48 }, { n: "C", x: 96, y: 16 }, { n: "E", x: 96, y: 48 }] });

// ---------- meters ----------
for (const [id, name, t, tags] of [["voltmeter", "Voltmeter", "V", "voltage measure"], ["ammeter", "Ammeter", "A", "current measure"], ["ohmmeter", "Ohmmeter", "Ω", "resistance measure"], ["wattmeter", "Wattmeter", "W", "power measure"], ["galvanometer", "Galvanometer", "↑", "current detect"], ["oscilloscope", "Oscilloscope probe", "≈", "scope measure"]] as const)
  lib.two({ id, name, group: MET, prefix: "M", tags, leads: [20, 44], body: C(32, 16, 12), text: [{ x: 32, y: 20.5, t, s: 12 }] });

// ---------- filters and signal blocks (IEC 60617 style boxes) ----------
const waves = (strike: number[]) => [14, 24, 34].map((y) => sine(22, y, 20, 3)).join("") + strike.map((i) => L(28, [14, 24, 34][i] + 5, 36, [14, 24, 34][i] - 5)).join("");
const blk = (id: string, name: string, icon: string, tags: string, text?: { x: number; y: number; t: string; s?: number }[], fill?: string) =>
  lib.icon({ id, name, group: SIG, tags, prefix: "U", w: 64, h: 48, d: R(8, 0, 48, 48) + L(0, 24, 8, 24) + L(56, 24, 64, 24) + icon, fill, text, ports: "lr" });
blk("filter-lowpass", "Low-pass filter", waves([0]), "lpf filter");
blk("filter-highpass", "High-pass filter", waves([2]), "hpf filter");
blk("filter-bandpass", "Band-pass filter", waves([0, 2]), "bpf filter");
blk("filter-bandstop", "Band-stop (notch) filter", waves([1]), "notch bsf filter");
blk("filter-allpass", "All-pass filter / phase shifter", waves([]), "phase delay filter");
blk("attenuator", "Attenuator", "", "pad db", [{ x: 32, y: 28, t: "dB", s: 12 }]);
blk("integrator-block", "Integrator", "", "integral", [{ x: 32, y: 30, t: "∫", s: 18 }]);
blk("differentiator-block", "Differentiator", "", "derivative", [{ x: 32, y: 29, t: "d/dt", s: 11 }]);
blk("sample-hold", "Sample and hold", "", "s/h track", [{ x: 32, y: 28, t: "S/H", s: 11 }]);
blk("vco", "Voltage-controlled oscillator", sine(20, 20, 24, 5) + arrowLine(18, 40, 46, 30), "vco oscillator", [], undefined);
lib.icon({ id: "adc", name: "ADC (analog to digital)", group: SIG, prefix: "U", tags: "converter a/d sampler", w: 64, h: 48, d: P([8, 0, 44, 0, 56, 24, 44, 48, 8, 48], true) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 30, y: 28, t: "ADC", s: 10 }], ports: [{ n: "in", x: 0, y: 24 }, { n: "out", x: 64, y: 24 }] });
lib.icon({ id: "dac", name: "DAC (digital to analog)", group: SIG, prefix: "U", tags: "converter d/a", w: 64, h: 48, d: P([8, 0, 44, 0, 56, 24, 44, 48, 8, 48], true) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 30, y: 28, t: "DAC", s: 10 }], ports: [{ n: "in", x: 0, y: 24 }, { n: "out", x: 64, y: 24 }] });
lib.box({ id: "pll", name: "Phase-locked loop", group: SIG, tags: "pll synthesizer clock", title: "PLL", left: ["REF", "FB"], right: ["OUT"] });
lib.box({ id: "phase-detector", name: "Phase detector", group: SIG, tags: "pfd comparator", title: "PD", left: ["A", "B"], right: ["OUT"] });
lib.icon({ id: "summing-amp-block", name: "Summer (Σ)", group: SIG, prefix: "U", tags: "adder sum", w: 48, h: 48, d: C(24, 24, 16) + L(0, 24, 8, 24) + L(40, 24, 48, 24) + L(24, 0, 24, 8), text: [{ x: 24, y: 29, t: "Σ", s: 14 }], ports: [{ n: "in1", x: 0, y: 24 }, { n: "in2", x: 24, y: 0 }, { n: "out", x: 48, y: 24 }] });
lib.icon({ id: "multiplier", name: "Multiplier (analog)", group: SIG, prefix: "U", tags: "product mixer", w: 48, h: 48, d: C(24, 24, 16) + L(0, 24, 8, 24) + L(40, 24, 48, 24) + L(24, 0, 24, 8) + L(18, 18, 30, 30) + L(30, 18, 18, 30), ports: [{ n: "x", x: 0, y: 24 }, { n: "y", x: 24, y: 0 }, { n: "out", x: 48, y: 24 }] });

// ---------- power supplies ----------
lib.box({ id: "regulator-linear", name: "Linear regulator (3-pin)", group: PSU, tags: "ldo 7805 regulator", title: "REG", left: ["IN"], right: ["OUT"], bottom: ["GND"] });
lib.box({ id: "ldo", name: "LDO regulator with enable", group: PSU, tags: "low dropout regulator", title: "LDO", left: ["IN", "EN"], right: ["OUT"], bottom: ["GND"] });
lib.box({ id: "regulator-adjustable", name: "Adjustable regulator", group: PSU, tags: "lm317 adjust", title: "REG", sub: "ADJ", left: ["IN"], right: ["OUT"], bottom: ["ADJ"] });
lib.box({ id: "voltage-reference", name: "Voltage reference", group: PSU, tags: "vref precision", title: "VREF", left: ["IN"], right: ["OUT"], bottom: ["GND"] });
lib.two({ id: "shunt-reference", name: "Shunt voltage reference", group: PSU, prefix: "D", tags: "tl431 zener reference", leads: [24, 40], ports: ["A", "K"], body: tri(24, 40, 16, 10) + P([35, 4, 40, 6, 40, 26, 45, 28]) + L(32, 26, 32, 32), text: [] });
lib.box({ id: "power-supply", name: "DC power supply", group: PSU, tags: "bench psu dc source", title: "PSU", sub: "DC", right: ["+", "-"] });
lib.box({ id: "charge-pump", name: "Charge pump", group: PSU, tags: "voltage inverter doubler", title: "PUMP", left: ["IN", "C+", "C-"], right: ["OUT"], bottom: ["GND"] });
lib.box({ id: "battery-charger", name: "Battery charger IC", group: PSU, tags: "li-ion lipo charger", title: "CHG", left: ["IN", "EN"], right: ["BAT", "STAT"], bottom: ["GND"] });

export const ANALOG = lib.list;
