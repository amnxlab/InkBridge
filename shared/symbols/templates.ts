// Ready-made diagrams: real engineering examples built from the library, inserted as ordinary
// symbols and wires that can then be edited. Coordinates are symbol centres on the 8-unit grid;
// wires name their ends as "<part>.<port>" or a point, and are routed when the template is placed.
import { DEFAULT_FONT, type Stroke } from "../drawing";
import { flat, route, snap, worldPorts, type Dir } from "./geometry";
import { getSymbol } from "./index";
import type { CategoryId } from "./types";

type End = string | [number, number];
interface Part { k: string; sym: string; x: number; y: number; rot?: 90 | 180 | 270; flip?: boolean; label?: string; value?: string }
interface Wire { a: End; b: End; arrow?: 1 | 2 | 3; via?: [number, number][] }
interface Note { x: number; y: number; t: string; size?: number }
export interface Template { id: string; name: string; cat: CategoryId; tags: string; parts: Part[]; wires: Wire[]; notes?: Note[] }

const p = (k: string, sym: string, x: number, y: number, o: Omit<Part, "k" | "sym" | "x" | "y"> = {}): Part => ({ k, sym, x, y, label: /^[A-Z]+\d+$/.test(k) ? k : undefined, ...o });
const w = (a: End, b: End, o: Omit<Wire, "a" | "b"> = {}): Wire => ({ a, b, ...o });

export const TEMPLATES: Template[] = [
  {
    id: "opamp-inverting", name: "Inverting amplifier (op-amp)", cat: "analog", tags: "opamp gain feedback amplifier",
    parts: [
      p("U1", "analog.opamp", 240, 160), p("R1", "analog.resistor-iec", 120, 144, { value: "10 kΩ" }), p("R2", "analog.resistor-iec", 240, 64, { value: "100 kΩ" }),
      p("V1", "analog.ac-source", 56, 208, { rot: 90, value: "1 V" }), p("g1", "analog.ground", 176, 224), p("g2", "analog.ground", 56, 272),
    ],
    wires: [w("V1.1", "R1.1"), w("V1.2", "g2.G"), w("R1.2", "U1.in-"), w("U1.in+", "g1.G"), w([176, 144], "R2.1"), w("U1.out", [352, 160]), w("R2.2", [304, 160])],
    notes: [{ x: 312, y: 150, t: "Vout = −(R2/R1)·Vin", size: 16 }],
  },
  {
    id: "rc-lowpass", name: "RC low-pass filter", cat: "analog", tags: "filter rc first order cutoff",
    parts: [p("V1", "analog.ac-source", 56, 208, { rot: 90 }), p("R1", "analog.resistor-iec", 152, 144, { value: "1 kΩ" }), p("C1", "analog.capacitor", 232, 208, { rot: 90, value: "100 nF" }), p("g1", "analog.ground", 56, 272), p("g2", "analog.ground", 232, 272)],
    wires: [w("V1.1", "R1.1"), w("R1.2", [296, 144]), w("C1.1", [232, 144]), w("C1.2", "g2.G"), w("V1.2", "g1.G")],
    notes: [{ x: 264, y: 132, t: "fc = 1/(2πRC)", size: 16 }],
  },
  {
    id: "voltage-divider", name: "Voltage divider", cat: "analog", tags: "divider resistors reference",
    parts: [p("V1", "analog.voltage-source", 56, 208, { rot: 90, value: "12 V" }), p("R1", "analog.resistor-iec", 152, 144, { value: "10 kΩ" }), p("R2", "analog.resistor-iec", 232, 208, { rot: 90, value: "4.7 kΩ" }), p("g1", "analog.ground", 56, 272), p("g2", "analog.ground", 232, 272)],
    wires: [w("V1.+", "R1.1"), w("R1.2", [296, 144]), w("R2.1", [232, 144]), w("R2.2", "g2.G"), w("V1.-", "g1.G")],
  },
  {
    id: "led-driver", name: "LED with series resistor", cat: "analog", tags: "led current limiting resistor",
    parts: [p("V1", "analog.battery", 56, 208, { rot: 90, value: "5 V" }), p("R1", "analog.resistor-iec", 152, 144, { value: "330 Ω" }), p("D1", "analog.led", 232, 208, { rot: 90, value: "red" }), p("g1", "analog.ground", 56, 272), p("g2", "analog.ground", 232, 272)],
    wires: [w("V1.+", "R1.1"), w("R1.2", "D1.A"), w("D1.K", "g2.G"), w("V1.-", "g1.G")],
  },
  {
    id: "buck-converter", name: "Buck converter (step-down)", cat: "power", tags: "dc-dc smps step down synchronous",
    parts: [
      p("V1", "analog.voltage-source", 56, 208, { rot: 90, value: "24 V" }), p("Q1", "power.power-mosfet", 160, 152, { rot: 270 }), p("D1", "power.power-diode", 224, 208, { rot: 180 }),
      p("L1", "analog.inductor", 272, 144, { value: "22 µH" }), p("C1", "analog.capacitor-polarized-iec", 336, 208, { rot: 90, value: "100 µF" }), p("R1", "analog.resistor-iec", 400, 208, { rot: 90, value: "Load" }),
      p("PWM", "digital.clock-source", 120, 224, { label: "PWM", value: "100 kHz" }), p("g1", "analog.ground", 224, 288),
    ],
    wires: [w("V1.+", "Q1.D"), w("Q1.S", "L1.1"), w("D1.K", [224, 144]), w("L1.2", "R1.1"), w("C1.+", [336, 144]), w("V1.-", "R1.2"), w("D1.A", [224, 256]), w("C1.-", [336, 256]), w("g1.G", [224, 256]), w("PWM.CLK", "Q1.G")],
    notes: [{ x: 312, y: 122, t: "Vout = D·Vin", size: 16 }],
  },
  {
    id: "bridge-rectifier", name: "Full-wave bridge rectifier with smoothing", cat: "power", tags: "rectifier ac dc smoothing capacitor",
    parts: [p("V1", "analog.ac-source", 56, 208, { rot: 90, value: "230 V~" }), p("BR1", "power.bridge-rectifier", 160, 208), p("C1", "analog.capacitor-polarized-iec", 256, 208, { rot: 90, value: "470 µF" }), p("R1", "analog.resistor-iec", 320, 208, { rot: 90, value: "Load" }), p("g1", "analog.ground", 256, 288)],
    wires: [w("V1.1", "BR1.AC1"), w("V1.2", "BR1.AC2", { via: [[56, 304], [208, 304], [208, 208]] }), w("BR1.+", "R1.1"), w("C1.+", [256, 160]), w("BR1.-", "R1.2"), w("C1.-", [256, 256]), w("g1.G", [256, 256])],
  },
  {
    id: "dol-starter", name: "Direct-on-line motor starter (power circuit)", cat: "electrical", tags: "dol motor starter contactor overload three phase",
    parts: [p("Q1", "electrical.breaker-3pole", 160, 96), p("KM1", "electrical.contactor-3pole", 160, 208), p("F1", "electrical.overload-relay", 160, 320), p("M1", "electrical.motor-3ph", 160, 432, { value: "3~ 4 kW" })],
    wires: [
      w([144, 24], "Q1.1"), w([160, 24], "Q1.3"), w([176, 24], "Q1.5"),
      w("Q1.2", "KM1.1"), w("Q1.4", "KM1.3"), w("Q1.6", "KM1.5"), w("KM1.2", "F1.1"), w("KM1.4", "F1.3"), w("KM1.6", "F1.5"), w("F1.2", "M1.U"), w("F1.4", "M1.V"), w("F1.6", "M1.W"),
    ],
    notes: [{ x: 132, y: 18, t: "L1 L2 L3", size: 14 }],
  },
  {
    id: "start-stop-ladder", name: "Start/stop seal-in circuit (ladder)", cat: "electrical", tags: "ladder plc latch seal in holding contact",
    parts: [
      p("rl", "electrical.ladder-rail", 40, 128, { flip: true }), p("rr", "electrical.ladder-rail", 440, 128),
      p("S1", "electrical.ladder-nc", 112, 64, { value: "Stop" }), p("S2", "electrical.ladder-no", 208, 64, { value: "Start" }), p("K1", "electrical.ladder-coil", 368, 64, { value: "Motor" }),
      p("k1", "electrical.ladder-no", 208, 128, { label: "K1" }), p("k1b", "electrical.ladder-no", 112, 192, { label: "K1" }), p("H1", "electrical.ladder-coil", 368, 192, { value: "Run lamp" }),
    ],
    wires: [w("rl.1", "S1.L"), w("S1.R", "S2.L"), w("S2.R", "K1.L"), w("K1.R", "rr.1"), w([160, 64], "k1.L"), w("k1.R", [288, 64]), w("rl.5", "k1b.L"), w("k1b.R", "H1.L"), w("H1.R", "rr.5")],
  },
  {
    id: "half-adder", name: "Half adder", cat: "digital", tags: "adder xor and sum carry logic",
    parts: [p("A", "digital.input-port", 88, 88), p("B", "digital.input-port", 88, 128), p("U1", "digital.xor", 192, 96), p("U2", "digital.and", 192, 176), p("S", "digital.output-port", 280, 96), p("C", "digital.output-port", 280, 176)],
    wires: [w("A.1", "U1.A"), w([128, 88], "U2.A"), w("B.1", "U1.B"), w([144, 128], "U2.B"), w("U1.Y", "S.1"), w("U2.Y", "C.1")],
  },
  {
    id: "mcu-architecture", name: "Microcontroller architecture", cat: "embedded", tags: "mcu soc block diagram bus cpu memory",
    parts: [
      p("bus", "embedded.blk-bus", 304, 224), p("cpu", "embedded.blk-cpu-core", 208, 144), p("ram", "embedded.blk-memory", 368, 144),
      p("flash", "embedded.blk-flash", 208, 304), p("gpio", "embedded.blk-gpio", 368, 304), p("adc", "embedded.blk-adc", 512, 224),
    ],
    wires: [w("cpu.S", "bus.T1", { arrow: 3 }), w("ram.S", "bus.T6", { arrow: 3 }), w("flash.N", "bus.B1", { arrow: 3 }), w("gpio.N", "bus.B6", { arrow: 3 }), w("bus.E", "adc.W", { arrow: 3 })],
  },
  {
    id: "office-network", name: "Small office network", cat: "network", tags: "lan topology firewall router switch star",
    parts: [
      p("net", "network.cloud", 112, 64, { value: "Internet" }), p("FW1", "network.firewall", 112, 160), p("R1", "network.router", 112, 256, { value: "Gateway" }),
      p("SW1", "network.switch", 112, 352), p("AP1", "network.access-point", 240, 240), p("PC1", "network.pc", 32, 464), p("PC2", "network.pc", 128, 464), p("SRV1", "network.server", 240, 464, { value: "NAS" }),
    ],
    wires: [w("net.S", "FW1.N"), w("FW1.S", "R1.N"), w("R1.S", "SW1.N"), w("R1.E", "AP1.W"), w("SW1.S", "PC1.N"), w("SW1.S", "PC2.N"), w("SW1.S", "SRV1.N")],
  },
  {
    id: "comms-chain", name: "Digital communication system", cat: "network", tags: "shannon transmitter receiver modulation coding chain",
    parts: [
      p("se", "network.source-encoder", 48, 96), p("ce", "network.channel-encoder", 144, 96), p("mod", "network.modulator", 240, 96), p("ch", "network.channel", 352, 96),
      p("dem", "network.demodulator", 464, 96), p("cd", "network.channel-decoder", 560, 96), p("sd", "network.source-decoder", 656, 96),
      p("lo1", "network.oscillator", 240, 176), p("lo2", "network.oscillator", 464, 176),
    ],
    wires: [w("se.out", "ce.in", { arrow: 1 }), w("ce.out", "mod.in", { arrow: 1 }), w("mod.out", "ch.in", { arrow: 1 }), w("ch.out", "dem.in", { arrow: 1 }), w("dem.out", "cd.in", { arrow: 1 }), w("cd.out", "sd.in", { arrow: 1 }), w("lo1.N", "mod.LO", { arrow: 1 }), w("lo2.N", "dem.LO", { arrow: 1 })],
  },
  {
    id: "feedback-loop", name: "Closed-loop control system", cat: "system", tags: "feedback control pid plant sensor negative",
    parts: [
      p("r", "system.signal-in", 48, 128), p("e", "system.sum", 128, 128), p("pid", "system.pid", 224, 128), p("act", "system.actuator", 336, 128),
      p("plant", "system.transfer-function", 448, 128), p("t", "system.takeoff", 528, 128), p("y", "system.signal-out", 608, 128), p("h", "system.sensor-h", 336, 224, { rot: 180 }),
    ],
    wires: [w("r.out", "e.in+", { arrow: 1 }), w("e.out", "pid.in", { arrow: 1 }), w("pid.out", "act.in", { arrow: 1 }), w("act.out", "plant.in", { arrow: 1 }), w("plant.out", "t.in"), w("t.out", "y.in", { arrow: 1 }), w("t.S", "h.in", { arrow: 1 }), w("h.out", "e.in-", { arrow: 1 })],
  },
  {
    id: "flowchart-alarm", name: "Flowchart: threshold alarm", cat: "system", tags: "flowchart algorithm decision process",
    parts: [
      p("start", "system.fc-terminal", 160, 48, { value: "Start" }), p("read", "system.fc-process", 160, 144, { value: "Read sensor" }), p("dec", "system.fc-decision", 160, 256, { value: "Value > limit?" }),
      p("alarm", "system.fc-process", 352, 256, { value: "Raise alarm" }), p("end", "system.fc-terminal", 160, 368, { value: "End" }),
    ],
    wires: [w("start.S", "read.N", { arrow: 1 }), w("read.S", "dec.N", { arrow: 1 }), w("dec.S", "end.N", { arrow: 1 }), w("dec.E", "alarm.W", { arrow: 1 }), w("alarm.S", "end.E", { arrow: 1 })],
    notes: [{ x: 168, y: 312, t: "No", size: 14 }, { x: 232, y: 248, t: "Yes", size: 14 }],
  },
  {
    id: "state-machine", name: "State machine", cat: "system", tags: "fsm statechart states transitions",
    parts: [p("i", "system.state-initial", 64, 128), p("idle", "system.state", 176, 128, { value: "Idle" }), p("run", "system.state", 400, 128, { value: "Running" }), p("err", "system.state", 288, 256, { value: "Error" })],
    wires: [w("i.E", "idle.W", { arrow: 1 }), w("idle.E", "run.W", { arrow: 1 }), w("run.N", "idle.N", { arrow: 1 }), w("run.S", "err.E", { arrow: 1 }), w("err.W", "idle.S", { arrow: 1 })],
    notes: [{ x: 264, y: 120, t: "start", size: 14 }, { x: 264, y: 80, t: "stop", size: 14 }, { x: 408, y: 216, t: "fault", size: 14 }, { x: 184, y: 216, t: "reset", size: 14 }],
  },
];

export function getTemplate(id: string): Template | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

/**
 * The strokes of a template placed with its centre at (cx, cy) (snapped to the grid).
 * Wires are tied to the ports they start and end on, so they follow when parts move.
 */
export function instantiate(t: Template, cx: number, cy: number, opts: { id: () => string; now: number; color?: Stroke["color"]; width?: number }): Stroke[] {
  const width = opts.width ?? 2.5, color = opts.color ?? "auto";
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pt of t.parts) {
    const def = getSymbol(pt.sym);
    const r = def ? Math.max(def.w, def.h) / 2 : 24;
    x0 = Math.min(x0, pt.x - r); x1 = Math.max(x1, pt.x + r); y0 = Math.min(y0, pt.y - r); y1 = Math.max(y1, pt.y + r);
  }
  const dx = snap(cx - (x0 + x1) / 2), dy = snap(cy - (y0 + y1) / 2);
  const out: Stroke[] = [];
  const placed = new Map<string, Stroke>();
  let t0 = opts.now;
  for (const pt of t.parts) {
    const s: Stroke = { id: opts.id(), t: t0++, color, width, pen: false, kind: "symbol", sym: pt.sym, pts: [pt.x + dx, pt.y + dy, 0] };
    if (pt.rot) s.rot = pt.rot;
    if (pt.flip) s.flip = true;
    if (pt.label) s.label = pt.label;
    if (pt.value) s.value = pt.value;
    placed.set(pt.k, s);
    out.push(s);
  }
  const end = (e: End): { x: number; y: number; dir?: Dir; ref?: { id: string; port: string } } => {
    if (Array.isArray(e)) return { x: e[0] + dx, y: e[1] + dy };
    const dot = e.indexOf(".");
    const s = placed.get(e.slice(0, dot)), port = e.slice(dot + 1);
    const def = s && getSymbol(s.sym);
    const wp = s && def ? worldPorts(s, def).find((q) => q.n === port) : undefined;
    if (!s || !wp) throw new Error(`template ${t.id}: no port ${e}`);
    return { x: wp.x, y: wp.y, dir: wp.dir, ref: { id: s.id, port } };
  };
  for (const wr of t.wires) {
    const a = end(wr.a), b = end(wr.b);
    const pts = wr.via ? [[a.x, a.y], ...wr.via.map(([x, y]) => [x + dx, y + dy]), [b.x, b.y]] : route([a.x, a.y], [b.x, b.y], a.dir, b.dir);
    const s: Stroke = { id: opts.id(), t: t0++, color, width, pen: false, kind: "wire", pts: flat(pts) };
    if (a.ref) s.from = a.ref;
    if (b.ref) s.to = b.ref;
    if (wr.arrow) s.arrow = wr.arrow;
    out.push(s);
  }
  for (const n of t.notes ?? []) out.push({ id: opts.id(), t: t0++, color, width: 1, pen: false, kind: "text", text: n.t, font: DEFAULT_FONT, size: n.size ?? 16, pts: [n.x + dx, n.y + dy, 0] });
  return out;
}
