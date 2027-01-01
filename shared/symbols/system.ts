// System engineering: block diagrams, signal-flow graphs, control loops, timing diagrams,
// flowcharts and state machines. Blocks write their value inside (G(s), PID, "Read sensor"),
// so the same symbol serves every transfer function or process step.
import { C, head, L, Lib, P, R, RR, sine } from "./dsl";
import type { Port, SymbolDef } from "./types";

const lib = new Lib("system");
const BLK = "Block diagrams", CTL = "Control systems", SRC = "Sources & sinks", SFG = "Signal-flow graphs", TIM = "Timing diagrams", FLOW = "Flowchart", STATE = "State machines";

const lr = (w: number, h: number): Port[] => [{ n: "in", x: 0, y: h / 2 }, { n: "out", x: w, y: h / 2 }];
const four = (w: number, h: number): Port[] => [{ n: "N", x: w / 2, y: 0 }, { n: "E", x: w, y: h / 2 }, { n: "S", x: w / 2, y: h }, { n: "W", x: 0, y: h / 2 }];
/** A rectangular block whose value is written inside. */
const block = (id: string, name: string, group: string, inner: string, tags: string, o: { w?: number; h?: number; ports?: Port[]; d?: string; size?: number } = {}) => {
  const w = o.w ?? 64, h = o.h ?? 48;
  return lib.icon({ id, name, group, tags, w, h, d: R(0, 0, w, h) + (o.d ?? ""), ports: o.ports ?? lr(w, h), inner, innerSize: o.size });
};
/** A block showing a characteristic curve on small axes (nonlinearities, sources). */
const curve = (id: string, name: string, group: string, tags: string, d: string, ports?: Port[]) =>
  lib.icon({ id, name, group, tags, w: 64, h: 48, d: R(0, 0, 64, 48) + d, ports: ports ?? lr(64, 48) });
const axes = L(12, 24, 52, 24) + L(32, 6, 32, 42);

// ---------- block diagrams ----------
block("block", "Block", BLK, "Block", "function block box system component", { w: 96, h: 48 });
block("block-2in", "Block, two inputs", BLK, "Block", "function block mimo", { w: 96, h: 48, ports: [{ n: "in1", x: 0, y: 16 }, { n: "in2", x: 0, y: 32 }, { n: "out", x: 96, y: 24 }] });
block("block-2out", "Block, two outputs", BLK, "Block", "function block mimo", { w: 96, h: 48, ports: [{ n: "in", x: 0, y: 24 }, { n: "out1", x: 96, y: 16 }, { n: "out2", x: 96, y: 32 }] });
block("block-4side", "Block, four sides", BLK, "Block", "function block component", { w: 96, h: 64, ports: four(96, 64) });
lib.icon({ id: "subsystem", name: "Subsystem", group: BLK, tags: "subsystem hierarchy nested", w: 128, h: 64, d: R(0, 0, 128, 64) + R(4, 4, 120, 56), ports: four(128, 64), inner: "Subsystem" });
lib.icon({ id: "external-entity", name: "External entity", group: BLK, tags: "context diagram actor terminator dfd", w: 96, h: 48, d: R(0, 0, 96, 48) + L(4, 0, 4, 48) + L(0, 4, 96, 4), ports: four(96, 48), inner: "Entity" });
lib.icon({ id: "data-store", name: "Data store", group: BLK, tags: "dfd store file buffer memory", w: 96, h: 32, d: L(0, 0, 96, 0) + L(0, 32, 96, 32) + L(16, 0, 16, 32), ports: [{ n: "N", x: 48, y: 0 }, { n: "S", x: 48, y: 32 }], inner: "Store" });
lib.icon({ id: "interface", name: "Interface (lollipop)", group: BLK, tags: "interface port provided", w: 48, h: 16, d: L(0, 8, 32, 8) + C(40, 8, 8), ports: [{ n: "in", x: 0, y: 8 }] });
lib.icon({ id: "sysml-block", name: "System block («block»)", group: BLK, tags: "sysml uml block definition bdd", w: 128, h: 64,
  d: R(0, 0, 128, 64) + L(0, 24, 128, 24), text: [{ x: 64, y: 14, t: "«block»", s: 9 }], ports: four(128, 64), inner: "Name", innerSize: 11 });
lib.icon({ id: "hw-module", name: "Hardware module", group: BLK, tags: "hardware architecture board unit", w: 96, h: 64,
  d: RR(0, 0, 96, 64, 4) + R(8, 52, 8, 12) + R(24, 52, 8, 12) + R(64, 52, 8, 12) + R(80, 52, 8, 12), ports: [{ n: "N", x: 48, y: 0 }, { n: "E", x: 96, y: 32 }, { n: "W", x: 0, y: 32 }, { n: "S", x: 48, y: 64 }], inner: "Module" });
lib.icon({ id: "bus-bar", name: "Signal bus bar (mux/demux)", group: BLK, tags: "bus mux demux bundle", w: 16, h: 64,
  d: L(0, 8, 4, 8) + L(0, 24, 4, 24) + L(0, 40, 4, 40) + L(0, 56, 4, 56) + L(12, 32, 16, 32), fill: R(4, 0, 8, 64),
  ports: [{ n: "in1", x: 0, y: 8 }, { n: "in2", x: 0, y: 24 }, { n: "in3", x: 0, y: 40 }, { n: "in4", x: 0, y: 56 }, { n: "out", x: 16, y: 32 }] });

// ---------- control systems ----------
const sum = (id: string, name: string, signs: [string, string, string?], ports: Port[], tags = "") =>
  lib.icon({ id, name, group: CTL, tags: "summing junction comparator adder error " + tags, w: 32, h: 32, d: C(16, 16, 16) + L(4.7, 4.7, 27.3, 27.3) + L(27.3, 4.7, 4.7, 27.3),
    text: [{ x: 6, y: 20, t: signs[0], s: 9 }, { x: 16, y: 29, t: signs[1], s: 9 }, ...(signs[2] ? [{ x: 16, y: 11, t: signs[2], s: 9 }] : [])], ports });
sum("sum", "Summing junction (+ −)", ["+", "−"], [{ n: "in+", x: 0, y: 16 }, { n: "in-", x: 16, y: 32 }, { n: "out", x: 32, y: 16 }], "negative feedback");
sum("sum-plus", "Summing junction (+ +)", ["+", "+"], [{ n: "in1", x: 0, y: 16 }, { n: "in2", x: 16, y: 32 }, { n: "out", x: 32, y: 16 }], "positive feedforward disturbance");
sum("sum-3", "Summing junction, three inputs", ["+", "−", "+"], [{ n: "in1", x: 0, y: 16 }, { n: "in2", x: 16, y: 32 }, { n: "in3", x: 16, y: 0 }, { n: "out", x: 32, y: 16 }], "disturbance");
lib.icon({ id: "takeoff", name: "Takeoff point (branch)", group: CTL, tags: "pickoff branch split junction", w: 16, h: 16, d: L(0, 8, 16, 8) + L(8, 8, 8, 16), fill: C(8, 8, 3), ports: [{ n: "in", x: 0, y: 8 }, { n: "out", x: 16, y: 8 }, { n: "S", x: 8, y: 16 }] });
lib.icon({ id: "gain", name: "Gain", group: CTL, tags: "gain amplifier scalar k triangle proportional", w: 64, h: 48, d: P([0, 0, 64, 24, 0, 48], true), ports: lr(64, 48), inner: "K" });
block("transfer-function", "Transfer function G(s)", CTL, "G(s)", "plant transfer function laplace");
block("controller", "Controller C(s)", CTL, "C(s)", "controller compensator k(s)");
block("pid", "PID controller", CTL, "PID", "pid proportional integral derivative controller");
block("plant", "Plant", CTL, "Plant", "process system dynamics");
block("sensor-h", "Sensor / feedback H(s)", CTL, "H(s)", "feedback measurement transducer");
block("actuator", "Actuator", CTL, "Actuator", "actuator motor valve drive");
block("integrator", "Integrator 1/s", CTL, "1/s", "integral laplace integrator", { w: 48 });
block("differentiator", "Differentiator s", CTL, "s", "derivative laplace", { w: 48 });
block("delay", "Transport delay", CTL, "e^(−sT)", "dead time delay latency");
block("unit-delay", "Unit delay z⁻¹", CTL, "z⁻¹", "discrete delay sample register", { w: 48 });
block("discrete-tf", "Discrete transfer function H(z)", CTL, "H(z)", "z transform digital filter");
block("zoh", "Zero-order hold", CTL, "ZOH", "sample hold dac reconstruction", { w: 48 });
block("sampler", "Sampler (T)", CTL, "T", "sampling switch adc", { w: 48 });
block("state-space", "State-space model", CTL, "ẋ = Ax + Bu", "state space matrix model", { w: 128, size: 11 });
block("observer", "State observer / estimator", CTL, "Observer", "luenberger kalman estimator", { w: 96 });
block("kalman", "Kalman filter", CTL, "Kalman", "kalman filter estimator", { w: 96 });
block("lead-lag", "Lead-lag compensator", CTL, "(s+z)/(s+p)", "lead lag compensator", { w: 96 });
block("function", "Function f(u)", CTL, "f(u)", "math function fcn block");
lib.icon({ id: "product", name: "Product (multiplier)", group: CTL, tags: "multiply product times", w: 32, h: 32, d: C(16, 16, 16) + L(10, 10, 22, 22) + L(22, 10, 10, 22), ports: [{ n: "in1", x: 0, y: 16 }, { n: "in2", x: 16, y: 32 }, { n: "out", x: 32, y: 16 }] });
block("divide", "Divide", CTL, "÷", "division quotient", { w: 48, ports: [{ n: "in1", x: 0, y: 16 }, { n: "in2", x: 0, y: 32 }, { n: "out", x: 48, y: 24 }] });
curve("saturation", "Saturation", CTL, "limiter clamp nonlinearity", axes + P([14, 36, 24, 36, 40, 12, 50, 12]));
curve("dead-zone", "Dead zone", CTL, "deadband nonlinearity", axes + P([14, 38, 26, 24, 38, 24, 50, 10]));
curve("relay-hysteresis", "Relay with hysteresis", CTL, "hysteresis schmitt on off bang-bang nonlinearity", axes + P([14, 34, 38, 34, 38, 14, 50, 14]) + P([50, 14, 26, 14, 26, 34]));
curve("quantizer", "Quantizer", CTL, "quantization staircase", axes + P([14, 38, 20, 38, 20, 31, 28, 31, 28, 24, 36, 24, 36, 17, 44, 17, 44, 10, 50, 10]));
curve("rate-limiter", "Rate limiter", CTL, "slew rate limiter", L(12, 40, 52, 40) + L(12, 8, 12, 40) + P([12, 36, 24, 36, 40, 12, 52, 12]));
curve("lookup-table", "Lookup table (1-D)", CTL, "lut map interpolation table", axes + "M14 34C24 34 28 14 50 12");
curve("abs", "Absolute value", CTL, "abs magnitude", axes + P([14, 10, 32, 24, 50, 10]));
block("switch-sys", "Signal switch", CTL, "", "selector switch multiport", { w: 64, ports: [{ n: "in1", x: 0, y: 8 }, { n: "ctrl", x: 0, y: 24 }, { n: "in2", x: 0, y: 40 }, { n: "out", x: 64, y: 24 }], d: L(0, 8, 24, 8) + L(0, 40, 24, 40) + L(24, 8, 44, 24) + L(44, 24, 64, 24) + L(0, 24, 10, 24) });

// ---------- sources and sinks ----------
curve("step", "Step input", SRC, "step unit heaviside reference", L(12, 40, 52, 40) + P([12, 36, 28, 36, 28, 12, 52, 12]), [{ n: "out", x: 64, y: 24 }]);
curve("ramp", "Ramp input", SRC, "ramp reference", L(12, 40, 52, 40) + P([12, 36, 24, 36, 52, 12]), [{ n: "out", x: 64, y: 24 }]);
curve("sine-source", "Sine wave input", SRC, "sinusoid harmonic", sine(10, 24, 44, 14), [{ n: "out", x: 64, y: 24 }]);
curve("pulse-source", "Pulse generator", SRC, "square wave pwm pulse train", P([10, 36, 18, 36, 18, 12, 30, 12, 30, 36, 42, 36, 42, 12, 54, 12]), [{ n: "out", x: 64, y: 24 }]);
curve("impulse", "Impulse input", SRC, "dirac delta", L(12, 40, 52, 40) + L(28, 40, 28, 10) + head(28, 8, -90, 6, 3), [{ n: "out", x: 64, y: 24 }]);
curve("noise-input", "Random noise", SRC, "white noise disturbance", P([10, 24, 14, 14, 18, 32, 22, 18, 26, 36, 30, 12, 34, 28, 38, 16, 42, 34, 46, 20, 50, 28, 54, 24]), [{ n: "out", x: 64, y: 24 }]);
block("constant", "Constant", SRC, "1", "constant setpoint value", { w: 48, ports: [{ n: "out", x: 48, y: 24 }] });
curve("scope", "Scope", SRC, "oscilloscope plot display sink", R(8, 8, 48, 32) + sine(12, 24, 40, 10), [{ n: "in", x: 0, y: 24 }]);
block("display", "Display / indicator", SRC, "0.00", "numeric display readout sink", { w: 64, ports: [{ n: "in", x: 0, y: 24 }] });
lib.icon({ id: "signal-in", name: "Signal input port", group: SRC, tags: "inport input terminal reference r", w: 64, h: 32, d: P([0, 0, 48, 0, 64, 16, 48, 32, 0, 32], true), ports: [{ n: "out", x: 64, y: 16 }], inner: "r(t)" });
lib.icon({ id: "signal-out", name: "Signal output port", group: SRC, tags: "outport output terminal y", w: 64, h: 32, d: P([0, 0, 48, 0, 64, 16, 48, 32, 0, 32], true), ports: [{ n: "in", x: 0, y: 16 }], inner: "y(t)" });
lib.icon({ id: "terminator", name: "Terminator (unused signal)", group: SRC, tags: "ground terminator sink", w: 32, h: 32, d: L(0, 16, 16, 16) + L(16, 4, 16, 28) + L(22, 8, 22, 24) + L(28, 12, 28, 20), ports: [{ n: "in", x: 0, y: 16 }] });

// ---------- signal-flow graphs ----------
lib.icon({ id: "sfg-node", name: "Signal-flow node", group: SFG, tags: "node variable mason signal flow graph", w: 16, h: 16, d: C(8, 8, 8), ports: four(16, 16), inner: "", innerSize: 9 });
lib.icon({ id: "sfg-node-dot", name: "Signal-flow node (dot)", group: SFG, tags: "node mason signal flow graph", w: 16, h: 16, d: "", fill: C(8, 8, 4), ports: [{ n: "n", x: 8, y: 8, any: true }] });
lib.icon({ id: "sfg-branch", name: "Signal-flow branch (gain)", group: SFG, tags: "branch gain transmittance arrow", w: 96, h: 16, d: L(0, 8, 96, 8), fill: head(52, 8, 0, 9, 4), ports: lr(96, 16) });
lib.icon({ id: "sfg-loop", name: "Self-loop", group: SFG, tags: "self loop feedback signal flow graph", w: 32, h: 32, d: C(16, 14, 12) + L(16, 26, 16, 32), fill: head(4, 16, 90, 6, 3), ports: [{ n: "S", x: 16, y: 32 }] });

// ---------- timing diagrams (128 wide, high at y 4, low at y 28) ----------
const HI = 4, LO = 28;
const wave = (id: string, name: string, tags: string, d: string, w = 128, fill?: string, inner?: string): SymbolDef =>
  lib.add({ id, name, group: TIM, tags: "timing waveform " + tags, w, h: 32, d, f: fill, ports: [], labels: "left", inner });
const edges = (start: number, xs: number[], end: number) => {
  const pts = [0, start];
  let y = start;
  for (const x of xs) { pts.push(x, y); y = y === HI ? LO : HI; pts.push(x, y); }
  pts.push(end, y);
  return P(pts);
};
wave("clock", "Clock", "clk square wave", edges(LO, [8, 24, 40, 56, 72, 88, 104, 120], 128));
wave("clock-n", "Clock, inverted", "clk inverted", edges(HI, [8, 24, 40, 56, 72, 88, 104, 120], 128));
wave("level-high", "Signal high", "logic 1 high", L(0, HI, 128, HI));
wave("level-low", "Signal low", "logic 0 low", L(0, LO, 128, LO));
wave("edge-rise", "Rising edge", "posedge low to high", edges(LO, [64], 128), 128, head(64, 13, -90, 7, 3.5));
wave("edge-fall", "Falling edge", "negedge high to low", edges(HI, [64], 128), 128, head(64, 19, 90, 7, 3.5));
wave("pulse-high", "Pulse (active high)", "strobe enable pulse", edges(LO, [32, 96], 128));
wave("pulse-low", "Pulse (active low)", "strobe chip select active low", edges(HI, [32, 96], 128));
wave("high-z", "High impedance (Z)", "tri-state floating", L(0, 16, 128, 16));
const hex = (x0: number, x1: number) => P([x0, 16, x0 + 4, HI, x1 - 4, HI, x1, 16, x1 - 4, LO, x0 + 4, LO], true);
wave("bus", "Bus value", "data address bus word valid", hex(0, 64), 64, undefined, "D0");
wave("bus-wide", "Bus value (wide)", "data address bus word valid", hex(0, 128), 128, undefined, "DATA");
wave("bus-unknown", "Bus unknown / don't care", "invalid x undefined dont care", hex(0, 64) + [12, 22, 32, 42, 52].map((x) => L(x - 6, LO, x + 6, HI)).join(""), 64);
wave("bus-to-z", "Bus, then released (Z)", "release tri-state", P([0, HI, 28, HI, 32, 16, 28, LO, 0, LO]) + L(32, 16, 128, 16));
wave("glitch", "Glitch", "hazard spike runt", L(0, LO, 60, LO) + P([60, LO, 62, HI + 6, 66, LO]) + L(66, LO, 128, LO));
lib.add({ id: "timing-span", name: "Time interval (setup, hold, delay)", group: TIM, tags: "timing setup hold tpd dimension interval arrow", w: 64, h: 16,
  d: L(0, 0, 0, 16) + L(64, 0, 64, 16) + L(2, 8, 62, 8), f: head(2, 8, 180, 6, 3) + head(62, 8, 0, 6, 3), ports: [{ n: "a", x: 0, y: 8 }, { n: "b", x: 64, y: 8 }], labels: "top", inner: undefined });
lib.add({ id: "timing-marker", name: "Time marker", group: TIM, tags: "cursor marker vertical line t0", w: 16, h: 96,
  d: [0, 12, 24, 36, 48, 60, 72, 84].map((y) => L(8, y, 8, y + 7)).join(""), ports: [{ n: "N", x: 8, y: 0 }, { n: "S", x: 8, y: 96 }], labels: "top" });

// ---------- flowchart (ISO 5807) ----------
const fc = (id: string, name: string, d: string, tags: string, w = 128, h = 64, inner = "", ports?: Port[]) =>
  lib.icon({ id, name, group: FLOW, tags: "flowchart " + tags, w, h, d, ports: ports ?? four(w, h), inner, innerSize: 11 });
fc("fc-terminal", "Start / end", RR(0, 0, 128, 64, 32), "terminator start stop begin end", 128, 64, "Start");
fc("fc-process", "Process", R(0, 0, 128, 64), "process step action", 128, 64, "Process");
fc("fc-decision", "Decision", P([64, 0, 128, 32, 64, 64, 0, 32], true), "decision branch if condition", 128, 64, "Condition?");
fc("fc-io", "Input / output", P([16, 0, 128, 0, 112, 64, 0, 64], true), "data input output parallelogram", 128, 64, "Read input",
  [{ n: "N", x: 64, y: 0 }, { n: "E", x: 120, y: 32 }, { n: "S", x: 64, y: 64 }, { n: "W", x: 8, y: 32 }]);
fc("fc-predefined", "Predefined process (subroutine)", R(0, 0, 128, 64) + L(12, 0, 12, 64) + L(116, 0, 116, 64), "subroutine function call", 128, 64, "Subroutine");
fc("fc-document", "Document", "M0 0H128V56C104 44 88 44 64 56C40 68 24 68 0 56Z", "document report", 128, 64, "Document",
  [{ n: "N", x: 64, y: 0 }, { n: "E", x: 128, y: 32 }, { n: "S", x: 64, y: 56 }, { n: "W", x: 0, y: 32 }]);
fc("fc-manual-input", "Manual input", P([0, 16, 128, 0, 128, 64, 0, 64], true), "keyboard manual input operator", 128, 64, "Enter value",
  [{ n: "N", x: 64, y: 8 }, { n: "E", x: 128, y: 32 }, { n: "S", x: 64, y: 64 }, { n: "W", x: 0, y: 32 }]);
fc("fc-preparation", "Preparation", P([24, 0, 104, 0, 128, 32, 104, 64, 24, 64, 0, 32], true), "preparation initialisation setup loop", 128, 64, "Init");
fc("fc-database", "Stored data", "M0 8A64 8 0 0 0 128 8A64 8 0 0 0 0 8V56A64 8 0 0 0 128 56V8", "database disk storage", 128, 64, "Database");
fc("fc-delay", "Delay", "M0 0H96A32 32 0 0 1 96 64H0Z", "wait delay", 128, 64, "Wait");
fc("fc-manual-op", "Manual operation", P([0, 0, 128, 0, 112, 64, 16, 64], true), "manual operation", 128, 64, "Manual step",
  [{ n: "N", x: 64, y: 0 }, { n: "E", x: 120, y: 32 }, { n: "S", x: 64, y: 64 }, { n: "W", x: 8, y: 32 }]);
fc("fc-connector", "Connector", C(16, 16, 16), "on-page connector jump", 32, 32, "A");
fc("fc-offpage", "Off-page connector", P([0, 0, 32, 0, 32, 24, 16, 32, 0, 24], true), "off page reference", 32, 32, "1",
  [{ n: "N", x: 16, y: 0 }, { n: "E", x: 32, y: 16 }, { n: "S", x: 16, y: 32 }, { n: "W", x: 0, y: 16 }]);
fc("fc-merge", "Merge", P([0, 0, 32, 0, 16, 32], true), "merge join", 32, 32, "", [{ n: "N", x: 16, y: 0 }, { n: "S", x: 16, y: 32 }, { n: "W", x: 8, y: 16 }, { n: "E", x: 24, y: 16 }]);
fc("fc-annotation", "Annotation", P([24, 0, 0, 0, 0, 64, 24, 64]), "comment note annotation", 128, 64, "Comment", [{ n: "W", x: 0, y: 32 }]);
fc("fc-loop-start", "Loop limit (start)", P([16, 0, 112, 0, 128, 16, 128, 64, 0, 64, 0, 16], true), "loop for while limit", 128, 64, "for i in 1..n");
fc("fc-loop-end", "Loop limit (end)", P([0, 0, 128, 0, 128, 48, 112, 64, 16, 64, 0, 48], true), "loop end limit", 128, 64, "next i");

// ---------- state machines ----------
lib.icon({ id: "state", name: "State", group: STATE, tags: "state fsm uml statechart", w: 96, h: 48, d: RR(0, 0, 96, 48, 12), ports: four(96, 48), inner: "Idle", innerSize: 11 });
lib.icon({ id: "state-circle", name: "State (circle)", group: STATE, tags: "state automaton fsm moore mealy", w: 64, h: 64, d: C(32, 32, 32), ports: four(64, 64), inner: "S0", innerSize: 12 });
lib.icon({ id: "state-accept", name: "Accepting state", group: STATE, tags: "final accept automaton double circle", w: 64, h: 64, d: C(32, 32, 32) + C(32, 32, 27), ports: four(64, 64), inner: "S1", innerSize: 12 });
lib.icon({ id: "state-initial", name: "Initial state", group: STATE, tags: "start initial pseudostate", w: 32, h: 32, d: "", fill: C(16, 16, 10), ports: [{ n: "E", x: 24, y: 16 }, { n: "S", x: 16, y: 24 }, { n: "W", x: 8, y: 16 }, { n: "N", x: 16, y: 8 }] });
lib.icon({ id: "state-final", name: "Final state", group: STATE, tags: "end final stop", w: 32, h: 32, d: C(16, 16, 14), fill: C(16, 16, 8), ports: [{ n: "W", x: 0, y: 16 }, { n: "N", x: 16, y: 0 }, { n: "E", x: 32, y: 16 }, { n: "S", x: 16, y: 32 }] });
lib.icon({ id: "state-choice", name: "Choice", group: STATE, tags: "choice junction guard branch", w: 32, h: 32, d: P([16, 0, 32, 16, 16, 32, 0, 16], true), ports: four(32, 32) });
lib.icon({ id: "state-fork", name: "Fork / join bar", group: STATE, tags: "fork join concurrency", w: 96, h: 16, d: "", fill: R(0, 4, 96, 8),
  ports: [{ n: "in", x: 48, y: 0 }, { n: "o1", x: 16, y: 16 }, { n: "o2", x: 48, y: 16 }, { n: "o3", x: 80, y: 16 }] });
lib.icon({ id: "state-history", name: "History state", group: STATE, tags: "history shallow h", w: 32, h: 32, d: C(16, 16, 16), text: [{ x: 16, y: 21, t: "H", s: 12 }], ports: four(32, 32) });
lib.icon({ id: "self-transition", name: "Self transition", group: STATE, tags: "loop self transition", w: 32, h: 32, d: "M8 32C0 8 32 8 24 32", fill: head(24, 32, 75, 6, 3), ports: [{ n: "a", x: 8, y: 32 }, { n: "b", x: 24, y: 32 }] });

export const SYSTEM = lib.list;
