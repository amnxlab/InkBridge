// Electrical engineering: transformers and machines, relays and contactors, switchgear and protection,
// control devices, installation symbols, PLC ladder elements, power distribution.
// Drawn after IEC 60617 (parts 6, 7, 11) with ANSI/IEEE 315 variants where they differ.
import { A, arrowLine, C, L, Lib, P, R, shift, sine } from "./dsl";

const lib = new Lib("electrical");
const XFM = "Transformers", MAC = "Motors & generators", RLY = "Relays & contactors", PRT = "Switchgear & protection", CTL = "Control devices", INS = "Installation", PLC = "PLC & ladder", DIST = "Power distribution";

// Vertical two-terminal device: ports top and bottom, centre line x = w/2.
// Bodies are written for a 32-wide frame (centre line x = 16); `wide` gives operators on the left room.
const vert = (id: string, name: string, group: string, body: string, opts: { wide?: boolean; h?: number; prefix?: string; tags?: string; std?: "IEC" | "ANSI"; fill?: string; text?: { x: number; y: number; t: string; s?: number; a?: "start" | "middle" | "end" }[]; leads?: [number, number] } = {}) => {
  const ox = opts.wide ? 16 : 0;
  const w = 32 + 2 * ox, h = opts.h ?? 64, x = w / 2;
  const [t, b] = opts.leads ?? [16, h - 16];
  const text = opts.text?.map((s) => ({ ...s, x: s.x + ox }));
  return lib.add({ id, name, group, prefix: opts.prefix, tags: opts.tags, std: opts.std, w, h, labels: "side", d: L(x, 0, x, t) + L(x, b, x, h) + shift(body, ox), f: opts.fill && shift(opts.fill, ox), text, ports: [{ n: "1", x, y: 0 }, { n: "2", x, y: h }] });
};

// ---------- transformers (IEC: overlapping circles; ANSI: coils) ----------
lib.add({ id: "transformer-iec", name: "Transformer (single-phase)", std: "IEC", group: XFM, prefix: "T", tags: "power transformer two winding", w: 32, h: 80, labels: "side",
  d: L(16, 0, 16, 14) + C(16, 30, 16) + C(16, 50, 16) + L(16, 66, 16, 80), ports: [{ n: "P", x: 16, y: 0 }, { n: "S", x: 16, y: 80 }] });
lib.add({ id: "transformer-ansi", name: "Transformer (power)", std: "ANSI", group: XFM, prefix: "T", tags: "power transformer coils", w: 64, h: 64, labels: "side",
  d: L(0, 16, 24, 16) + L(0, 48, 24, 48) + L(40, 16, 64, 16) + L(40, 48, 64, 48) +
    "M24 16A4 4 0 0 1 24 24A4 4 0 0 1 24 32A4 4 0 0 1 24 40A4 4 0 0 1 24 48" + "M40 16A4 4 0 0 0 40 24A4 4 0 0 0 40 32A4 4 0 0 0 40 40A4 4 0 0 0 40 48" + L(30, 12, 30, 52) + L(34, 12, 34, 52),
  ports: [{ n: "H1", x: 0, y: 16 }, { n: "H2", x: 0, y: 48 }, { n: "X1", x: 64, y: 16 }, { n: "X2", x: 64, y: 48 }] });
lib.add({ id: "transformer-3ph", name: "Three-phase transformer (Δ-Y)", std: "IEC", group: XFM, prefix: "T", tags: "delta wye star three phase dyn11", w: 48, h: 96, labels: "side",
  d: L(24, 0, 24, 16) + C(24, 36, 20) + C(24, 60, 20) + L(24, 80, 24, 96) + P([16, 40, 32, 40, 24, 28], true) + L(24, 60, 24, 66) + L(24, 60, 19, 56) + L(24, 60, 29, 56),
  ports: [{ n: "HV", x: 24, y: 0 }, { n: "LV", x: 24, y: 96 }] });
lib.add({ id: "autotransformer", name: "Autotransformer", std: "IEC", group: XFM, prefix: "T", tags: "variac variable transformer", w: 48, h: 64, labels: "side",
  d: L(16, 0, 16, 12) + C(16, 32, 20) + L(16, 52, 16, 64) + arrowLine(16, 32, 46, 8) + L(36, 32, 48, 32), ports: [{ n: "1", x: 16, y: 0 }, { n: "2", x: 16, y: 64 }, { n: "T", x: 48, y: 32 }] });
lib.add({ id: "current-transformer", name: "Current transformer (CT)", std: "IEC", group: XFM, prefix: "CT", tags: "ct metering protection", w: 64, h: 32, labels: "side",
  d: L(0, 16, 64, 16) + C(32, 16, 10) + L(24, 22, 24, 32) + L(40, 22, 40, 32), ports: [{ n: "P1", x: 0, y: 16 }, { n: "P2", x: 64, y: 16 }, { n: "S1", x: 24, y: 32 }, { n: "S2", x: 40, y: 32 }] });
lib.add({ id: "voltage-transformer", name: "Voltage transformer (VT/PT)", std: "IEC", group: XFM, prefix: "VT", tags: "pt potential transformer metering", w: 32, h: 64, labels: "side",
  d: L(16, 0, 16, 10) + C(16, 22, 12) + C(16, 40, 12) + L(16, 52, 16, 64), ports: [{ n: "P", x: 16, y: 0 }, { n: "S", x: 16, y: 64 }] });
lib.add({ id: "transformer-isolating", name: "Isolating transformer (shielded)", std: "IEC", group: XFM, prefix: "T", tags: "isolation screen", w: 48, h: 80, labels: "side",
  d: L(24, 0, 24, 14) + C(24, 28, 14) + C(24, 52, 14) + L(24, 66, 24, 80) + L(4, 40, 44, 40), ports: [{ n: "P", x: 24, y: 0 }, { n: "S", x: 24, y: 80 }] });

// ---------- motors and generators ----------
const machine = (id: string, name: string, t: string, sub: string, tags: string, ports: "lr" | "3ph" = "lr") =>
  lib.add({ id, name, group: MAC, prefix: t, tags, w: ports === "3ph" ? 64 : 64, h: ports === "3ph" ? 64 : 48, labels: "side",
    d: ports === "3ph" ? C(32, 40, 20) + L(16, 0, 16, 28) + L(32, 0, 32, 20) + L(48, 0, 48, 28) : C(32, 24, 18) + L(0, 24, 14, 24) + L(50, 24, 64, 24),
    text: [{ x: 32, y: ports === "3ph" ? 44 : 28, t, s: 14 }, ...(sub ? [{ x: 32, y: ports === "3ph" ? 55 : 39, t: sub, s: 8 }] : [])],
    ports: ports === "3ph" ? [{ n: "U", x: 16, y: 0 }, { n: "V", x: 32, y: 0 }, { n: "W", x: 48, y: 0 }] : [{ n: "1", x: 0, y: 24 }, { n: "2", x: 64, y: 24 }] });
machine("motor", "Motor", "M", "", "motor electric");
machine("motor-dc", "DC motor", "M", "=", "dc motor brushed");
machine("motor-ac", "AC motor (single-phase)", "M", "1~", "ac motor single phase induction");
machine("motor-3ph", "Three-phase motor", "M", "3~", "induction motor three phase", "3ph");
machine("generator", "Generator", "G", "", "generator dynamo");
machine("generator-ac", "AC generator (alternator)", "G", "~", "alternator ac generator");
machine("generator-3ph", "Three-phase generator", "G", "3~", "synchronous generator alternator three phase", "3ph");
machine("motor-stepper-iec", "Stepper motor", "M", "⊓⊔", "stepper step");
machine("motor-servo", "Servo motor", "M", "S", "servo");
machine("motor-linear", "Linear motor / actuator", "M", "↔", "linear actuator");
lib.add({ id: "wind-turbine", name: "Wind turbine generator", group: MAC, prefix: "G", tags: "wind renewable", w: 64, h: 80, labels: "side",
  d: L(32, 32, 32, 80) + L(32, 32, 32, 6) + L(32, 32, 10, 44) + L(32, 32, 54, 44) + C(32, 32, 3) + L(24, 80, 40, 80), ports: [{ n: "1", x: 32, y: 80 }] });

// ---------- relays and contactors ----------
vert("relay-coil", "Relay / contactor coil", RLY, R(4, 20, 24, 24), { prefix: "K", tags: "coil solenoid contactor relay a1 a2", leads: [20, 44] });
vert("relay-coil-ondelay", "Timer relay coil (on-delay)", RLY, R(4, 20, 24, 24) + R(-12, 20, 16, 24) + L(-8, 28, 0, 28) + L(-8, 36, 0, 36), { wide: true, prefix: "KT", tags: "timer ton delay coil", leads: [20, 44] });
vert("contact-no", "Contact, normally open", RLY, L(16, 20, 4, 44) + L(16, 44, 16, 44), { prefix: "K", tags: "make contact no relay auxiliary", leads: [20, 44] });
vert("contact-nc", "Contact, normally closed", RLY, L(16, 20, 26, 46) + L(16, 44, 24, 44), { prefix: "K", tags: "break contact nc relay auxiliary", leads: [20, 44] });
vert("contact-changeover", "Changeover contact", RLY, L(16, 44, 6, 20), { prefix: "K", tags: "co spdt relay contact", leads: [20, 44] });
lib.add({ id: "relay-spdt", name: "Relay (coil + changeover contact)", group: RLY, prefix: "K", tags: "relay spdt coil contact", w: 96, h: 64, labels: "side",
  d: L(16, 0, 16, 20) + R(4, 20, 24, 24) + L(16, 44, 16, 64) + L(28, 32, 36, 32) + "M40 32h4" + "M48 32h4" + L(72, 0, 72, 20) + L(72, 20, 58, 46) + L(56, 44, 56, 64) + L(88, 44, 88, 64) + L(76, 44, 88, 44),
  ports: [{ n: "A1", x: 16, y: 0 }, { n: "A2", x: 16, y: 64 }, { n: "COM", x: 72, y: 0 }, { n: "NC", x: 56, y: 64 }, { n: "NO", x: 88, y: 64 }] });
lib.add({ id: "contactor-3pole", name: "Contactor main contacts (3-pole)", group: RLY, prefix: "KM", tags: "contactor power three pole starter", w: 64, h: 64, labels: "side",
  d: [16, 32, 48].map((x) => L(x, 0, x, 20) + L(x, 44, x, 64) + L(x, 44, x - 10, 22) + A(x, 20, 3, 180, 360)).join("") + "M10 32H44",
  ports: [{ n: "1", x: 16, y: 0 }, { n: "3", x: 32, y: 0 }, { n: "5", x: 48, y: 0 }, { n: "2", x: 16, y: 64 }, { n: "4", x: 32, y: 64 }, { n: "6", x: 48, y: 64 }] });
lib.add({ id: "overload-relay", name: "Thermal overload relay", group: RLY, prefix: "F", tags: "overload thermal motor protection", w: 64, h: 64, labels: "side",
  d: [16, 32, 48].map((x) => L(x, 0, x, 20) + L(x, 44, x, 64) + P([x, 20, x, 26, x + 5, 26, x + 5, 38, x, 38, x, 44])).join("") + R(6, 18, 52, 28),
  ports: [{ n: "1", x: 16, y: 0 }, { n: "3", x: 32, y: 0 }, { n: "5", x: 48, y: 0 }, { n: "2", x: 16, y: 64 }, { n: "4", x: 32, y: 64 }, { n: "6", x: 48, y: 64 }] });
vert("solenoid-valve", "Solenoid valve", RLY, R(4, 20, 24, 24) + L(4, 44, 28, 20), { prefix: "Y", tags: "valve actuator pneumatic hydraulic", leads: [20, 44] });
vert("latching-relay-coil", "Latching (bistable) relay coil", RLY, R(4, 20, 24, 24) + L(4, 32, 28, 32), { prefix: "K", tags: "bistable impulse relay", leads: [20, 44] });

// ---------- switchgear and protection ----------
vert("circuit-breaker", "Circuit breaker", PRT, L(16, 44, 4, 22) + L(12, 16, 20, 24) + L(20, 16, 12, 24), { prefix: "Q", tags: "breaker cb protection", leads: [16, 44], std: "IEC" });
vert("circuit-breaker-ansi", "Circuit breaker", PRT, A(16, 32, 12, 200, 340) + C(16, 21, 2) + C(16, 43, 2), { prefix: "CB", tags: "breaker cb protection", leads: [21, 43], std: "ANSI" });
vert("mcb", "Miniature circuit breaker (MCB)", PRT, L(16, 44, 4, 22) + L(12, 16, 20, 24) + L(20, 16, 12, 24) + R(20, 30, 10, 6), { prefix: "Q", tags: "mcb breaker thermal magnetic", leads: [16, 44] });
vert("rcd", "Residual current device (RCD)", PRT, L(16, 44, 4, 22) + L(12, 16, 20, 24) + L(20, 16, 12, 24) + E(26, 32, 6, 10), { prefix: "Q", tags: "rcd rccb gfci elcb earth leakage", leads: [16, 44] });
vert("disconnector", "Disconnector (isolator)", PRT, L(16, 44, 4, 22) + L(10, 16, 22, 16), { prefix: "Q", tags: "isolator disconnect switch", leads: [16, 44] });
vert("load-break-switch", "Load-break switch", PRT, L(16, 44, 4, 22) + C(16, 16, 3), { prefix: "Q", tags: "switch disconnector", leads: [16, 44] });
vert("fuse-switch", "Fuse switch-disconnector", PRT, L(16, 46, 2, 22) + P([8, 28, 14, 26, 6, 38, 0, 40], true), { prefix: "Q", tags: "fuse disconnector", leads: [16, 46] });
vert("fuse-vertical", "Fuse (vertical)", PRT, R(10, 16, 12, 32) + L(16, 16, 16, 48), { prefix: "F", tags: "fuse protection", leads: [16, 48] });
vert("surge-arrester", "Surge arrester", PRT, R(8, 16, 16, 32) + arrowLine(16, 22, 16, 40), { prefix: "F", tags: "spd lightning arrester", leads: [16, 48] });
vert("earth-fault-relay", "Protection relay", PRT, R(2, 16, 28, 32), { prefix: "F", tags: "protective relay ansi 50 51", leads: [16, 48], text: [{ x: 16, y: 36, t: "I>", s: 10 }] });
lib.add({ id: "earth-protective", name: "Protective earth (PE)", group: PRT, tags: "pe ground earth protective", w: 32, h: 32, labels: "side", d: L(16, 0, 16, 10) + C(16, 19, 11) + L(9, 16, 23, 16) + L(11.5, 20, 20.5, 20) + L(14, 24, 18, 24), ports: [{ n: "PE", x: 16, y: 0 }] });
lib.add({ id: "busbar", name: "Busbar", group: PRT, tags: "bus bar distribution", w: 160, h: 16, labels: "side", d: R(0, 5, 160, 6), ports: [16, 48, 80, 112, 144].map((x, i) => ({ n: `${i + 1}`, x, y: 8 })) });
lib.add({ id: "breaker-3pole", name: "Circuit breaker (3-pole)", group: PRT, prefix: "Q", tags: "breaker three pole mccb", w: 64, h: 64, labels: "side",
  d: [16, 32, 48].map((x) => L(x, 0, x, 16) + L(x, 44, x, 64) + L(x, 44, x - 12, 22) + L(x - 4, 12, x + 4, 20) + L(x + 4, 12, x - 4, 20)).join("") + "M10 33H44",
  ports: [{ n: "1", x: 16, y: 0 }, { n: "3", x: 32, y: 0 }, { n: "5", x: 48, y: 0 }, { n: "2", x: 16, y: 64 }, { n: "4", x: 32, y: 64 }, { n: "6", x: 48, y: 64 }] });

// ---------- control devices ----------
vert("pb-start", "Push button, start (NO)", CTL, L(16, 44, 4, 22) + L(16, 44, 16, 44) + L(0, 33, 8, 33) + "M0 29v8", { wide: true, prefix: "S", tags: "start pushbutton normally open", leads: [20, 44] });
vert("pb-stop", "Push button, stop (NC)", CTL, L(16, 20, 26, 46) + L(16, 44, 24, 44) + L(4, 33, 21, 33) + "M4 29v8", { wide: true, prefix: "S", tags: "stop pushbutton normally closed", leads: [20, 44] });
vert("emergency-stop", "Emergency stop", CTL, L(16, 20, 26, 46) + L(16, 44, 24, 44) + L(2, 33, 21, 33) + A(2, 33, 5, 90, 270), { wide: true, prefix: "S", tags: "e-stop mushroom estop", leads: [20, 44] });
vert("selector-switch", "Selector switch", CTL, L(16, 44, 4, 22) + L(0, 33, 9, 33) + P([0, 27, 4, 27, 4, 39, 0, 39]), { wide: true, prefix: "S", tags: "rotary selector maintained", leads: [20, 44] });
vert("limit-switch", "Limit switch (NO)", CTL, L(16, 44, 4, 22) + P([0, 36, 6, 30, 12, 36]), { wide: true, prefix: "S", tags: "position limit end stop", leads: [20, 44] });
vert("pressure-switch", "Pressure switch", CTL, L(16, 44, 4, 22) + L(-2, 33, 9, 33) + "M-6 28h8v10h-8z", { wide: true, prefix: "S", tags: "pressure pneumatic", leads: [20, 44] });
vert("float-switch", "Float (level) switch", CTL, L(16, 44, 4, 22) + L(-4, 33, 9, 33) + C(-8, 33, 4), { wide: true, prefix: "S", tags: "level float tank", leads: [20, 44] });
vert("temperature-switch", "Temperature switch (thermostat)", CTL, L(16, 44, 4, 22) + L(-2, 33, 9, 33), { wide: true, prefix: "S", tags: "thermostat temperature", leads: [20, 44], text: [{ x: -4, y: 30, t: "θ", s: 9, a: "end" }] });
vert("proximity-sensor", "Proximity sensor (inductive)", CTL, P([4, 20, 28, 20, 28, 44, 4, 44], true) + P([10, 28, 16, 36, 22, 28], true), { prefix: "B", tags: "inductive capacitive sensor pnp npn", leads: [20, 44] });
vert("pilot-lamp", "Indicator lamp (pilot light)", CTL, C(16, 32, 12) + L(7.5, 23.5, 24.5, 40.5) + L(24.5, 23.5, 7.5, 40.5), { prefix: "H", tags: "signal lamp indicator", leads: [20, 44] });
vert("horn", "Horn / siren", CTL, P([4, 24, 12, 24, 22, 16, 22, 48, 12, 40, 4, 40], true), { prefix: "H", tags: "alarm siren sounder", leads: [24, 40] });
vert("bell", "Bell", CTL, A(16, 38, 12, 180, 360) + L(4, 38, 28, 38) + L(16, 26, 16, 26), { prefix: "H", tags: "alarm bell", leads: [26, 38] });
vert("heater", "Heating element", CTL, R(6, 16, 20, 32) + P([10, 20, 22, 26, 10, 32, 22, 38, 10, 44]), { prefix: "E", tags: "heater resistive", leads: [16, 48] });

// ---------- installation (building wiring) ----------
lib.add({ id: "socket-outlet", name: "Socket outlet", group: INS, prefix: "X", tags: "receptacle power socket", w: 48, h: 32, labels: "side", d: A(24, 24, 14, 180, 360) + L(10, 10, 38, 10) + L(24, 24, 24, 32) + L(4, 24, 44, 24), ports: [{ n: "1", x: 24, y: 32 }] });
lib.add({ id: "light-point", name: "Lighting point", group: INS, prefix: "E", tags: "lamp luminaire light fixture", w: 32, h: 32, labels: "side", d: C(16, 16, 12) + L(7.5, 7.5, 24.5, 24.5) + L(24.5, 7.5, 7.5, 24.5), ports: [{ n: "1", x: 16, y: 32 }, { n: "2", x: 16, y: 0 }] });
lib.add({ id: "wall-switch", name: "Light switch", group: INS, prefix: "S", tags: "one way switch", w: 32, h: 32, labels: "side", d: C(10, 24, 4) + L(0, 24, 6, 24) + L(13, 21, 26, 8) + L(26, 8, 30, 12), ports: [{ n: "1", x: 0, y: 24 }] });
lib.add({ id: "junction-box", name: "Junction box", group: INS, prefix: "X", tags: "jb connection box", w: 32, h: 32, labels: "side", d: R(0, 0, 32, 32), f: C(16, 16, 3), ports: [{ n: "N", x: 16, y: 0 }, { n: "E", x: 32, y: 16 }, { n: "S", x: 16, y: 32 }, { n: "W", x: 0, y: 16 }] });
lib.box({ id: "distribution-board", name: "Distribution board", group: INS, prefix: "DB", tags: "panel consumer unit switchboard", title: "DB", top: ["IN"], bottom: ["C1", "C2", "C3", "C4"] });
lib.icon({ id: "energy-meter", name: "Energy meter (kWh)", group: INS, prefix: "P", tags: "kwh meter utility", w: 64, h: 48, d: R(8, 4, 48, 40) + L(0, 24, 8, 24) + L(56, 24, 64, 24), text: [{ x: 32, y: 28, t: "kWh", s: 11 }], ports: "lr" });
lib.add({ id: "earth-electrode", name: "Earth electrode", group: INS, tags: "ground rod earthing", w: 32, h: 48, labels: "side", d: L(16, 0, 16, 28) + L(4, 28, 28, 28) + L(9, 34, 23, 34) + L(13, 40, 19, 40) + R(13, 28, 6, 16), ports: [{ n: "1", x: 16, y: 0 }] });

// ---------- PLC and ladder logic ----------
const rung = (id: string, name: string, body: string, tags: string, text?: { x: number; y: number; t: string; s?: number }[]) =>
  lib.add({ id, name, group: PLC, prefix: "", tags: "ladder plc " + tags, w: 64, h: 32, labels: "top", d: L(0, 16, 24, 16) + L(40, 16, 64, 16) + body, text, ports: [{ n: "L", x: 0, y: 16 }, { n: "R", x: 64, y: 16 }] });
rung("ladder-no", "Ladder contact, normally open (XIC)", L(24, 4, 24, 28) + L(40, 4, 40, 28), "xic examine if closed no");
rung("ladder-nc", "Ladder contact, normally closed (XIO)", L(24, 4, 24, 28) + L(40, 4, 40, 28) + L(26, 28, 38, 4), "xio examine if open nc");
rung("ladder-rising", "Ladder contact, rising edge", L(24, 4, 24, 28) + L(40, 4, 40, 28), "positive transition edge", [{ x: 32, y: 20, t: "P", s: 10 }]);
rung("ladder-coil", "Ladder coil (OTE)", A(32, 16, 12, 120, 240) + A(32, 16, 12, -60, 60), "ote output coil");
rung("ladder-coil-set", "Ladder coil, set (latch)", A(32, 16, 12, 120, 240) + A(32, 16, 12, -60, 60), "set latch otl", [{ x: 32, y: 20, t: "S", s: 10 }]);
rung("ladder-coil-reset", "Ladder coil, reset (unlatch)", A(32, 16, 12, 120, 240) + A(32, 16, 12, -60, 60), "reset unlatch otu", [{ x: 32, y: 20, t: "R", s: 10 }]);
lib.box({ id: "plc-timer", name: "PLC timer (TON)", group: PLC, prefix: "T", tags: "ladder plc timer on delay ton function block", title: "TON", left: ["IN", "PT"], right: ["Q", "ET"] });
lib.box({ id: "plc-counter", name: "PLC counter (CTU)", group: PLC, prefix: "C", tags: "ladder plc counter up ctu function block", title: "CTU", left: ["CU", "R", "PV"], right: ["Q", "CV"] });
lib.box({ id: "plc-cpu", name: "PLC CPU", group: PLC, prefix: "A", tags: "plc controller cpu rack", title: "PLC", left: ["24V", "0V", "RUN"], right: ["ETH", "RS485", "USB"] });
lib.box({ id: "plc-di", name: "PLC digital input module", group: PLC, prefix: "A", tags: "plc input card di", title: "DI 8", left: ["I0", "I1", "I2", "I3", "I4", "I5", "I6", "I7"], right: ["COM"] });
lib.box({ id: "plc-do", name: "PLC digital output module", group: PLC, prefix: "A", tags: "plc output card do", title: "DO 8", right: ["Q0", "Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7"], left: ["L+", "M"] });
lib.box({ id: "plc-ai", name: "PLC analog input module", group: PLC, prefix: "A", tags: "plc 4-20ma analog input ai", title: "AI 4", left: ["AI0+", "AI0-", "AI1+", "AI1-"] });
lib.icon({ id: "ladder-rail", name: "Ladder power rail", group: PLC, prefix: "", tags: "ladder rail l1 l2", w: 16, h: 192, d: L(8, 0, 8, 192), ports: [32, 64, 96, 128, 160].map((y, i) => ({ n: `${i + 1}`, x: 8, y })) });

// ---------- power distribution ----------
lib.icon({ id: "grid-supply", name: "Utility grid supply", group: DIST, prefix: "", tags: "mains utility network infeed", w: 64, h: 64, d: L(32, 48, 32, 64) + R(8, 0, 48, 48) + [16, 24, 32, 40, 48].map((x) => L(x, 0, x, 48)).join("") + [12, 24, 36].map((y) => L(8, y, 56, y)).join(""), ports: [{ n: "1", x: 32, y: 64 }] });
lib.box({ id: "ups", name: "UPS", group: DIST, prefix: "U", tags: "uninterruptible power supply battery backup", title: "UPS", left: ["IN"], right: ["OUT"], bottom: ["BAT"] });
lib.box({ id: "ats", name: "Automatic transfer switch", group: DIST, prefix: "Q", tags: "ats transfer changeover generator", title: "ATS", left: ["SRC1", "SRC2"], right: ["LOAD"] });
lib.box({ id: "vfd", name: "Variable-frequency drive (VFD)", group: DIST, prefix: "U", tags: "inverter drive motor speed vsd", title: "VFD", left: ["L1", "L2", "L3"], right: ["U", "V", "W"], bottom: ["PE"] });
lib.box({ id: "soft-starter", name: "Soft starter", group: DIST, prefix: "U", tags: "motor starter", title: "SOFT", sub: "START", left: ["L1", "L2", "L3"], right: ["T1", "T2", "T3"] });
lib.add({ id: "capacitor-bank", name: "Capacitor bank (PF correction)", group: DIST, prefix: "C", tags: "power factor correction", w: 64, h: 48, labels: "side",
  d: L(32, 0, 32, 12) + L(12, 12, 52, 12) + [16, 32, 48].map((x) => L(x, 12, x, 22) + L(x - 8, 22, x + 8, 22) + L(x - 8, 28, x + 8, 28) + L(x, 28, x, 36)).join("") + L(16, 36, 48, 36), ports: [{ n: "1", x: 32, y: 0 }] });
lib.icon({ id: "generator-set", name: "Generator set (genset)", group: DIST, prefix: "G", tags: "diesel generator backup standby", w: 64, h: 48, d: R(4, 4, 56, 40) + C(42, 24, 12) + L(64, 24, 60, 24), text: [{ x: 42, y: 28, t: "G", s: 11 }, { x: 18, y: 28, t: "D", s: 10 }], ports: [{ n: "OUT", x: 64, y: 24 }] });
lib.icon({ id: "solar-pv", name: "Solar PV array", group: DIST, prefix: "PV", tags: "photovoltaic panel renewable", w: 64, h: 48, d: P([8, 40, 16, 8, 56, 8, 48, 40], true) + L(12, 24, 52, 24) + L(29, 8, 25, 40) + L(42, 8, 38, 40) + arrowLine(0, 0, 10, 10) + L(16, 40, 16, 48) + L(48, 40, 48, 48), ports: [{ n: "+", x: 16, y: 48 }, { n: "-", x: 48, y: 48 }] });
lib.icon({ id: "ac-dc-symbol", name: "Supply type label (AC / DC)", group: DIST, prefix: "", tags: "ac dc marking", w: 48, h: 32, d: sine(4, 12, 40, 5) + L(4, 24, 44, 24), ports: [] });

function E(cx: number, cy: number, rx: number, ry: number) {
  return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
}

export const ELECTRICAL = lib.list;
