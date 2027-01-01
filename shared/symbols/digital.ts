// Digital electronics: logic gates (ANSI/IEEE 91 distinctive shapes and IEC 60617-12 rectangles),
// flip-flops and latches, data selectors, counters and registers, arithmetic, memory, I/O.
import { C, join, L, Lib, P, R } from "./dsl";
import type { Port } from "./types";

const lib = new Lib("digital");
const GATE = "Logic gates", FF = "Flip-flops & latches", SEL = "Multiplexers & decoders", CNT = "Counters & registers", ARI = "Arithmetic", MEM = "Memory", IO = "Logic I/O & ICs";

// ---------- gates: 64 wide; inputs at y = 8, 24, 40 ... ; output at h/2 ----------
const inputsY = (n: number) => Array.from({ length: n }, (_, i) => 8 + i * 16);
const LETTERS = ["A", "B", "C", "D"];
const gatePorts = (n: number, h: number): Port[] => [...inputsY(n).map((y, i) => ({ n: LETTERS[i], x: 0, y })), { n: "Y", x: 64, y: h / 2 }];
const out = (h: number, inv: boolean, from = 48) => (inv ? C(from + 3, h / 2, 3) + L(from + 6, h / 2, 64, h / 2) : L(from, h / 2, 64, h / 2));
const backX = (y: number, h: number, x0: number) => x0 + 24 * (y / h) * (1 - y / h);

type GateKind = "and" | "or" | "xor" | "nand" | "nor" | "xnor";
const NAMES: Record<GateKind, string> = { and: "AND", or: "OR", xor: "XOR", nand: "NAND", nor: "NOR", xnor: "XNOR" };
const IEC_MARK: Record<GateKind, string> = { and: "&", or: "≥1", xor: "=1", nand: "&", nor: "≥1", xnor: "=1" };

function ansiGate(kind: GateKind, n: number) {
  const h = (n + 1) * 16 - 16 < 32 ? 32 : n * 16;
  const inv = kind.startsWith("n") || kind === "xnor";
  const base = kind.replace(/^n/, "").replace("xnor", "xor");
  let body: string, stubs: string;
  if (base === "and") {
    body = `M16 0H32A16 ${h / 2} 0 0 1 32 ${h}H16Z`;
    stubs = inputsY(n).map((y) => L(0, y, 16, y)).join("");
  } else {
    body = `M14 0Q26 ${h / 2} 14 ${h}` + `M14 0Q38 0 48 ${h / 2}Q38 ${h} 14 ${h}`;
    const x0 = base === "xor" ? 8 : 14;
    if (base === "xor") body += `M8 0Q20 ${h / 2} 8 ${h}`;
    stubs = inputsY(n).map((y) => L(0, y, backX(y, h, x0), y)).join("");
  }
  return { h, d: body + stubs + out(h, inv) };
}
function iecGate(kind: GateKind, n: number) {
  const h = n * 16 < 32 ? 32 : n * 16;
  const inv = kind.startsWith("n") || kind === "xnor";
  return { h, d: R(16, 0, 32, h) + inputsY(n).map((y) => L(0, y, 16, y)).join("") + out(h, inv), text: [{ x: 32, y: 14, t: IEC_MARK[kind], s: 11 }] };
}
for (const kind of ["and", "nand", "or", "nor", "xor", "xnor"] as GateKind[]) {
  for (const n of kind.includes("x") ? [2] : [2, 3, 4]) {
    const suffix = n === 2 ? "" : `-${n}`;
    const tags = `gate ${NAMES[kind].toLowerCase()} boolean logic ${n}-input`;
    const a = ansiGate(kind, n);
    lib.add({ id: `${kind}${suffix}`, name: `${NAMES[kind]} gate${n > 2 ? `, ${n} inputs` : ""}`, std: "ANSI", group: GATE, prefix: "U", tags, w: 64, h: a.h, d: a.d, ports: gatePorts(n, a.h), labels: "side" });
    const i = iecGate(kind, n);
    lib.add({ id: `${kind}${suffix}-iec`, name: `${NAMES[kind]} gate${n > 2 ? `, ${n} inputs` : ""}`, std: "IEC", group: GATE, prefix: "U", tags, w: 64, h: i.h, d: i.d, text: i.text, ports: gatePorts(n, i.h), labels: "side" });
  }
}
const triangle = P([16, 2, 16, 30, 46, 16], true);
const onePorts: Port[] = [{ n: "A", x: 0, y: 16 }, { n: "Y", x: 64, y: 16 }];
lib.add({ id: "not", name: "NOT gate (inverter)", std: "ANSI", group: GATE, prefix: "U", tags: "inverter gate logic", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, true, 46), ports: onePorts, labels: "side" });
lib.add({ id: "buffer", name: "Buffer", std: "ANSI", group: GATE, prefix: "U", tags: "driver gate logic", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, false, 46), ports: onePorts, labels: "side" });
lib.add({ id: "not-iec", name: "NOT gate (inverter)", std: "IEC", group: GATE, prefix: "U", tags: "inverter gate logic", w: 64, h: 32, d: L(0, 16, 16, 16) + R(16, 0, 32, 32) + out(32, true), text: [{ x: 32, y: 14, t: "1", s: 11 }], ports: onePorts, labels: "side" });
lib.add({ id: "buffer-iec", name: "Buffer", std: "IEC", group: GATE, prefix: "U", tags: "driver gate logic", w: 64, h: 32, d: L(0, 16, 16, 16) + R(16, 0, 32, 32) + out(32, false), text: [{ x: 32, y: 14, t: "1", s: 11 }], ports: onePorts, labels: "side" });
lib.add({ id: "tristate-buffer", name: "Tri-state buffer", group: GATE, prefix: "U", tags: "three state enable bus driver", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, false, 46) + L(32, 0, 32, 9.5), ports: [{ n: "A", x: 0, y: 16 }, { n: "EN", x: 32, y: 0 }, { n: "Y", x: 64, y: 16 }], labels: "side" });
lib.add({ id: "tristate-inverter", name: "Tri-state inverter", group: GATE, prefix: "U", tags: "three state enable bus", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, true, 46) + L(32, 0, 32, 9.5), ports: [{ n: "A", x: 0, y: 16 }, { n: "EN", x: 32, y: 0 }, { n: "Y", x: 64, y: 16 }], labels: "side" });
const hyst = P([24, 19, 30, 19, 30, 13]) + P([27, 19, 27, 13, 33, 13]);
lib.add({ id: "schmitt-inverter", name: "Schmitt-trigger inverter", group: GATE, prefix: "U", tags: "hysteresis debounce", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, true, 46) + hyst, ports: onePorts, labels: "side" });
lib.add({ id: "schmitt-buffer", name: "Schmitt-trigger buffer", group: GATE, prefix: "U", tags: "hysteresis debounce", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, false, 46) + hyst, ports: onePorts, labels: "side" });
lib.add({ id: "open-drain-buffer", name: "Open-drain buffer", group: GATE, prefix: "U", tags: "open collector wired and", w: 64, h: 32, d: L(0, 16, 16, 16) + triangle + out(32, false, 46) + P([26, 20, 30, 16, 34, 20, 30, 24], true) + L(26, 24, 34, 24), ports: onePorts, labels: "side" });

// ---------- flip-flops and latches ----------
lib.box({ id: "d-flipflop", name: "D flip-flop", group: FF, prefix: "U", tags: "register edge triggered dff", title: "D-FF", left: ["D", ">CLK"], right: ["Q", "!Q"] });
lib.box({ id: "d-flipflop-sr", name: "D flip-flop with preset/clear", group: FF, prefix: "U", tags: "dff set reset async", title: "", left: ["D", ">CLK"], right: ["Q", "!Q"], top: ["~PRE"], bottom: ["~CLR"] });
lib.box({ id: "jk-flipflop", name: "JK flip-flop", group: FF, prefix: "U", tags: "jkff toggle", title: "JK-FF", left: ["J", ">CLK", "K"], right: ["Q", "!Q"] });
lib.box({ id: "jk-flipflop-sr", name: "JK flip-flop with preset/clear", group: FF, prefix: "U", tags: "jkff set reset", title: "", left: ["J", ">CLK", "K"], right: ["Q", "!Q"], top: ["~PRE"], bottom: ["~CLR"] });
lib.box({ id: "t-flipflop", name: "T flip-flop", group: FF, prefix: "U", tags: "toggle tff divider", title: "T-FF", left: ["T", ">CLK"], right: ["Q", "!Q"] });
lib.box({ id: "sr-flipflop", name: "SR flip-flop (clocked)", group: FF, prefix: "U", tags: "rs set reset", title: "SR-FF", left: ["S", ">CLK", "R"], right: ["Q", "!Q"] });
lib.box({ id: "sr-latch", name: "SR latch", group: FF, prefix: "U", tags: "rs set reset latch", title: "SR", left: ["S", "R"], right: ["Q", "!Q"] });
lib.box({ id: "sr-latch-active-low", name: "S̅R̅ latch (active low)", group: FF, prefix: "U", tags: "nand latch set reset", title: "SR", left: ["!S", "!R"], right: ["Q", "!Q"] });
lib.box({ id: "d-latch", name: "D latch (transparent)", group: FF, prefix: "U", tags: "gated latch enable", title: "LATCH", left: ["D", "EN"], right: ["Q", "!Q"] });

// ---------- data selectors ----------
function mux(id: string, name: string, n: number, sel: number, demux = false) {
  const bh = (n + 1) * 16, slant = Math.min(16, bh / 4), h = bh + 16;
  const body = demux ? P([16, slant, 48, 0, 48, bh, 16, bh - slant], true) : P([16, 0, 48, slant, 48, bh - slant, 16, bh], true);
  const pins = Array.from({ length: n }, (_, i) => 16 + i * 16);
  const midY = bh / 2;
  let d = body;
  const ports: Port[] = [];
  const text = [] as { x: number; y: number; t: string; s?: number; a?: "start" | "middle" | "end" }[];
  if (!demux) {
    pins.forEach((y, i) => { d += L(0, y, 16, y); ports.push({ n: `I${i}`, x: 0, y }); text.push({ x: 19, y: y + 3, t: String(i), s: 8, a: "start" }); });
    d += L(48, midY, 64, midY);
    ports.push({ n: "Y", x: 64, y: midY });
  } else {
    d += L(0, midY, 16, midY);
    ports.push({ n: "A", x: 0, y: midY });
    pins.forEach((y, i) => { d += L(48, y, 64, y); ports.push({ n: `Y${i}`, x: 64, y }); text.push({ x: 45, y: y + 3, t: String(i), s: 8, a: "end" }); });
  }
  for (let s = 0; s < sel; s++) {
    const x = 24 + s * 8 * (sel > 2 ? 1 : 2);
    const edgeY = demux ? bh - slant + ((x - 16) / 32) * slant : bh - ((x - 16) / 32) * slant;
    d += L(x, edgeY, x, h);
    ports.push({ n: `S${s}`, x, y: h });
  }
  text.push({ x: 32, y: midY + 3, t: demux ? "DMX" : "MUX", s: 7 });
  lib.add({ id, name, group: SEL, prefix: "U", tags: demux ? "demultiplexer selector" : "multiplexer data selector", w: 64, h, d, text, ports, labels: "top" });
}
mux("mux-2", "Multiplexer 2:1", 2, 1);
mux("mux-4", "Multiplexer 4:1", 4, 2);
mux("mux-8", "Multiplexer 8:1", 8, 3);
mux("demux-4", "Demultiplexer 1:4", 4, 2, true);
mux("demux-8", "Demultiplexer 1:8", 8, 3, true);
lib.box({ id: "decoder-2to4", name: "Decoder 2-to-4", group: SEL, tags: "address decoder", title: "DEC", left: ["A0", "A1", "~EN"], right: ["Y0", "Y1", "Y2", "Y3"] });
lib.box({ id: "decoder-3to8", name: "Decoder 3-to-8", group: SEL, tags: "address decoder 138", title: "DEC", left: ["A0", "A1", "A2", "~E1", "~E2", "E3"], right: ["~Y0", "~Y1", "~Y2", "~Y3", "~Y4", "~Y5", "~Y6", "~Y7"] });
lib.box({ id: "encoder-8to3", name: "Priority encoder 8-to-3", group: SEL, tags: "encoder priority", title: "ENC", left: ["I0", "I1", "I2", "I3", "I4", "I5", "I6", "I7"], right: ["A0", "A1", "A2", "GS", "EO"] });
lib.box({ id: "bcd-7seg-decoder", name: "BCD to 7-segment decoder", group: SEL, tags: "display driver decoder", title: "BCD/7SEG", left: ["A", "B", "C", "D", "~LT", "~BI"], right: ["a", "b", "c", "d", "e", "f", "g"] });

// ---------- counters and registers ----------
lib.box({ id: "counter-4bit", name: "4-bit binary counter", group: CNT, tags: "counter divider synchronous", title: "CTR4", left: [">CLK", "~CLR", "~LOAD", "ENP", "ENT", "D0", "D1", "D2", "D3"], right: ["Q0", "Q1", "Q2", "Q3", "RCO"] });
lib.box({ id: "counter-updown", name: "Up/down counter", group: CNT, tags: "counter bidirectional", title: "CTR", sub: "UP/DN", left: [">CLK", "U/D", "~CLR", "~LOAD"], right: ["Q0", "Q1", "Q2", "Q3", "TC"] });
lib.box({ id: "counter-ripple", name: "Ripple counter", group: CNT, tags: "asynchronous divider", title: "RIPPLE", left: [">CLK", "MR"], right: ["Q0", "Q1", "Q2", "Q3"] });
lib.box({ id: "decade-counter", name: "Decade counter", group: CNT, tags: "bcd counter divide by ten", title: "÷10", left: [">CLK", "MR", "EN"], right: ["Q0", "Q1", "Q2", "Q3", "CO"] });
lib.box({ id: "shift-register-sipo", name: "Shift register (serial in, parallel out)", group: CNT, tags: "sipo 595 shift", title: "SRG8", left: ["SER", ">SRCLK", "~SRCLR", ">RCLK", "~OE"], right: ["Q0", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q7'"] });
lib.box({ id: "shift-register-piso", name: "Shift register (parallel in, serial out)", group: CNT, tags: "piso 165 shift", title: "SRG8", left: ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", "SH/LD", ">CLK"], right: ["Q7", "~Q7"] });
lib.box({ id: "register-8bit", name: "8-bit register", group: CNT, tags: "latch d register octal", title: "REG8", left: ["D0", "D1", "D2", "D3", "D4", "D5", "D6", "D7", ">CLK", "~OE"], right: ["Q0", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7"] });
lib.box({ id: "register-generic", name: "Register (n-bit)", group: CNT, tags: "register load enable", title: "REG", left: ["D", "LD", ">CLK", "~CLR"], right: ["Q"] });

// ---------- arithmetic ----------
lib.box({ id: "half-adder", name: "Half adder", group: ARI, tags: "adder sum carry", title: "HA", left: ["A", "B"], right: ["S", "C"] });
lib.box({ id: "full-adder", name: "Full adder", group: ARI, tags: "adder sum carry", title: "FA", left: ["A", "B", "Cin"], right: ["S", "Cout"] });
lib.box({ id: "adder-4bit", name: "4-bit adder", group: ARI, tags: "ripple carry adder 283", title: "Σ", titleSize: 14, left: ["A0", "A1", "A2", "A3", "B0", "B1", "B2", "B3", "Cin"], right: ["S0", "S1", "S2", "S3", "Cout"] });
lib.box({ id: "comparator-4bit", name: "4-bit magnitude comparator", group: ARI, tags: "comparator equal greater less", title: "COMP", left: ["A0", "A1", "A2", "A3", "B0", "B1", "B2", "B3"], right: ["A>B", "A=B", "A<B"] });
lib.add({ id: "alu", name: "ALU", group: ARI, prefix: "U", tags: "arithmetic logic unit processor", w: 80, h: 96, labels: "top",
  d: P([16, 0, 64, 24, 64, 72, 16, 96, 16, 56, 28, 48, 16, 40], true) + L(0, 16, 16, 16) + L(0, 80, 16, 80) + L(64, 48, 80, 48) + L(40, 84, 40, 96) + L(40, 12, 40, 0),
  text: [{ x: 44, y: 52, t: "ALU", s: 10 }, { x: 19, y: 19, t: "A", s: 8, a: "start" }, { x: 19, y: 83, t: "B", s: 8, a: "start" }],
  ports: [{ n: "A", x: 0, y: 16 }, { n: "B", x: 0, y: 80 }, { n: "Y", x: 80, y: 48 }, { n: "OP", x: 40, y: 96 }, { n: "FLAGS", x: 40, y: 0 }] });
lib.box({ id: "multiplier-digital", name: "Multiplier", group: ARI, tags: "product mac", title: "×", titleSize: 16, left: ["A", "B"], right: ["P"] });
lib.box({ id: "barrel-shifter", name: "Barrel shifter", group: ARI, tags: "shift rotate", title: "SHIFT", left: ["D", "SH", "DIR"], right: ["Y"] });

// ---------- memory ----------
lib.box({ id: "ram", name: "RAM", group: MEM, tags: "sram dram memory", title: "RAM", left: ["ADDR", "DIN", "~WE", "~CE", "~OE"], right: ["DOUT"] });
lib.box({ id: "rom", name: "ROM", group: MEM, tags: "memory program flash", title: "ROM", left: ["ADDR", "~CE", "~OE"], right: ["DATA"] });
lib.box({ id: "eeprom-i2c", name: "EEPROM (I²C)", group: MEM, tags: "24c memory serial", title: "EEPROM", left: ["A0", "A1", "A2", "WP"], right: ["SDA", "SCL"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "flash-spi", name: "Flash memory (SPI)", group: MEM, tags: "nor serial flash 25q", title: "FLASH", left: ["~CS", "SCK", "MOSI", "~WP"], right: ["MISO", "~HOLD"], top: ["VCC"], bottom: ["GND"] });
lib.box({ id: "fifo", name: "FIFO buffer", group: MEM, tags: "queue buffer", title: "FIFO", left: ["DIN", "WR", ">WCLK", "RST"], right: ["DOUT", "RD", "FULL", "EMPTY"] });
lib.box({ id: "register-file", name: "Register file", group: MEM, tags: "registers processor", title: "REGFILE", left: ["RA1", "RA2", "WA", "WD", "WE", ">CLK"], right: ["RD1", "RD2"] });
lib.box({ id: "dual-port-ram", name: "Dual-port RAM", group: MEM, tags: "memory shared", title: "DPRAM", left: ["ADDRA", "DINA", "WEA", ">CLKA"], right: ["ADDRB", "DOUTB", "WEB", ">CLKB"] });
lib.box({ id: "cache", name: "Cache", group: MEM, tags: "memory processor", title: "CACHE", left: ["ADDR", "WDATA", "RW"], right: ["RDATA", "HIT"] });

// ---------- I/O and generic ICs ----------
lib.add({ id: "input-port", name: "Input (net port)", group: IO, tags: "signal input net label pin", w: 48, h: 16, labels: "side", d: P([0, 2, 30, 2, 38, 8, 30, 14, 0, 14], true) + L(38, 8, 48, 8), ports: [{ n: "1", x: 48, y: 8 }] });
lib.add({ id: "output-port", name: "Output (net port)", group: IO, tags: "signal output net label pin", w: 48, h: 16, labels: "side", d: L(0, 8, 10, 8) + P([10, 2, 40, 2, 48, 8, 40, 14, 10, 14], true), ports: [{ n: "1", x: 0, y: 8 }] });
lib.add({ id: "bidir-port", name: "Bidirectional (net port)", group: IO, tags: "inout net label pin", w: 48, h: 16, labels: "side", d: L(0, 8, 8, 8) + P([8, 8, 14, 2, 42, 2, 48, 8, 42, 14, 14, 14], true), ports: [{ n: "1", x: 0, y: 8 }] });
lib.icon({ id: "clock-source", name: "Clock source", group: IO, prefix: "X", tags: "oscillator clk square wave", w: 48, h: 32, d: R(0, 0, 32, 32) + P([6, 22, 11, 22, 11, 10, 16, 10, 16, 22, 21, 22, 21, 10, 26, 10]) + L(32, 16, 48, 16), ports: [{ n: "CLK", x: 48, y: 16 }] });
lib.icon({ id: "logic-high", name: "Logic 1 (tie high)", group: IO, tags: "vcc tie pull up constant", w: 32, h: 16, d: R(0, 0, 16, 16) + L(16, 8, 32, 8), text: [{ x: 8, y: 12, t: "1", s: 10 }], ports: [{ n: "1", x: 32, y: 8 }] });
lib.icon({ id: "logic-low", name: "Logic 0 (tie low)", group: IO, tags: "gnd tie pull down constant", w: 32, h: 16, d: R(0, 0, 16, 16) + L(16, 8, 32, 8), text: [{ x: 8, y: 12, t: "0", s: 10 }], ports: [{ n: "1", x: 32, y: 8 }] });
{
  // seven-segment display: pins a–g, dp on the left, common on the bottom
  const box = lib.box({ id: "seven-segment", name: "7-segment display", group: IO, prefix: "DS", tags: "display led digit", title: "", w: 64, left: ["a", "b", "c", "d", "e", "f", "g", "dp"], bottom: ["COM"] });
  const ox = 46, oy = 44, sw = 22, sh = 26;
  box.d += join(L(ox, oy, ox + sw, oy), L(ox + sw, oy, ox + sw - 2, oy + sh), L(ox + sw - 2, oy + sh, ox + sw - 4, oy + 2 * sh), L(ox - 4, oy + 2 * sh, ox + sw - 4, oy + 2 * sh), L(ox - 2, oy + sh, ox - 4, oy + 2 * sh), L(ox, oy, ox - 2, oy + sh), L(ox - 2, oy + sh, ox + sw - 2, oy + sh));
  box.f = C(ox + sw + 2, oy + 2 * sh, 2);
}
for (const [id, pins] of [["ic-dip8", 8], ["ic-dip14", 14], ["ic-dip16", 16]] as const) {
  const half = pins / 2;
  lib.box({ id, name: `Generic IC, ${pins} pins`, group: IO, tags: `dip chip package ${pins}`, title: "IC", left: Array.from({ length: half }, (_, i) => String(i + 1)), right: Array.from({ length: half }, (_, i) => String(pins - i)) });
}
lib.box({ id: "timer-555", name: "Timer (555-type)", group: IO, tags: "555 astable monostable oscillator", title: "TIMER", left: ["TRIG", "THR", "DIS", "CV"], right: ["OUT"], top: ["VCC", "!RST"], bottom: ["GND"] });
lib.box({ id: "monostable", name: "Monostable (one-shot)", group: IO, tags: "one shot pulse 74121", title: "1⊓", left: ["A", "B", "~CLR"], right: ["Q", "!Q"] });
lib.box({ id: "bus-transceiver", name: "Bus transceiver", group: IO, tags: "245 octal buffer direction", title: "XCVR", left: ["A", "DIR", "~OE"], right: ["B"] });

export const DIGITAL = lib.list;
