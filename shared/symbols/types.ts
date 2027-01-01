// Engineering symbol definitions. Every symbol is plain outline geometry in its own
// local coordinates (origin top-left, y down, CSS px at zoom 1), plus named ports where
// wires connect. Symbols are drawn by InkBridge from the published standards
// (IEC 60617, IEEE 315 / ANSI Y32.2, IEEE 91 for logic); none are copied from other libraries.

export type CategoryId = "analog" | "digital" | "embedded" | "electrical" | "power" | "network" | "system";

export const CATEGORIES: { id: CategoryId; name: string }[] = [
  { id: "analog", name: "Analog electronics" },
  { id: "digital", name: "Digital electronics" },
  { id: "embedded", name: "Microprocessors & embedded" },
  { id: "electrical", name: "Electrical engineering" },
  { id: "power", name: "Power electronics" },
  { id: "network", name: "Networking & telecom" },
  { id: "system", name: "System engineering" },
];

/** Which drawing convention a symbol follows. Symbols drawn the same way in every standard have none. */
export type Std = "IEC" | "ANSI";

export interface Port {
  /** Name, unique within the symbol (e.g. "1", "in+", "CLK"). */
  n: string;
  x: number;
  y: number;
  /** Wires may leave this port in any direction (a node in the middle of a symbol). */
  any?: boolean;
}

export interface SymText {
  x: number;
  y: number;
  t: string;
  /** Font size in local units (default 10). */
  s?: number;
  /** Text anchor (default "middle"). */
  a?: "start" | "middle" | "end";
}

export interface SymbolDef {
  /** "<category>.<slug>", stable forever: drawings store it. */
  id: string;
  name: string;
  cat: CategoryId;
  /** Sub-group shown in the library ("Passives", "Logic gates", ...). */
  group: string;
  /** Extra search words. */
  tags?: string;
  std?: Std;
  /** Size in local units; multiples of 16 so the centre and every port sit on the 8-unit snap grid. */
  w: number;
  h: number;
  /** Outline, stroked with the symbol's line width. */
  d: string;
  /** Solid parts (dots, arrowheads), filled with the ink colour. */
  f?: string;
  /** Fixed text inside the symbol (pin names, function letters). */
  text?: SymText[];
  ports: Port[];
  /** Designator prefix for automatic numbering (R → R1, R2 ...). */
  prefix?: string;
  /** Where the designator and value go: beside the body, or above it (boxes with their own title). */
  labels?: "side" | "top" | "left";
  /**
   * The value is written inside the symbol, centred (blocks, flowchart shapes, states).
   * A string is the text shown until a value is set, e.g. "G(s)".
   */
  inner?: string;
  /** Font size of the inner text (default 12). */
  innerSize?: number;
}

/** Snap step for symbols and wires (a quarter of the 32-unit background grid). */
export const SNAP = 8;
