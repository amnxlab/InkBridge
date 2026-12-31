// Renders the InkBridge Home Screen icon to PNG with no image dependencies:
// a gold handwritten stroke crossing a "bridge" arc on a dark tile.
import { deflateSync } from "zlib";

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  let t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

export function renderIcon(size) {
  const S = size / 512;
  // handwriting wave (gold) and bridge arc (blue), in 512-space
  const wave = [];
  for (let i = 0; i <= 120; i++) {
    const t = i / 120;
    const x = 96 + t * 320;
    const y = 300 - Math.sin(t * Math.PI * 2.2) * 58 * (1 - 0.35 * t) - t * 40;
    wave.push([x, y]);
  }
  const arc = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80;
    arc.push([80 + t * 352, 380 - Math.sin(t * Math.PI) * 70]);
  }
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const X = (x + 0.5) / S, Y = (y + 0.5) / S;
      // background gradient
      const g = Y / 512;
      let r = 20 + 14 * g, gg = 23 + 20 * g, b = 31 + 40 * g;
      const blend = (cr, cg, cb, a) => { r = r * (1 - a) + cr * a; gg = gg * (1 - a) + cg * a; b = b * (1 - a) + cb * a; };
      let d = Infinity;
      for (let i = 1; i < arc.length; i++) d = Math.min(d, segDist(X, Y, ...arc[i - 1], ...arc[i]));
      blend(79, 140, 255, Math.max(0, Math.min(1, (9 - d) * S + 0.5)) * 0.9);
      d = Infinity;
      let along = 0;
      for (let i = 1; i < wave.length; i++) {
        const dd = segDist(X, Y, ...wave[i - 1], ...wave[i]);
        if (dd < d) { d = dd; along = i / wave.length; }
      }
      const half = 12 + 10 * Math.sin(along * Math.PI); // pressure-like swelling
      blend(247, 213, 126, Math.max(0, Math.min(1, (half - d) * S + 0.5)));
      // pen dot at the end
      const dot = Math.hypot(X - 430, Y - 205);
      blend(247, 213, 126, Math.max(0, Math.min(1, (16 - dot) * S + 0.5)));
      const o = (y * size + x) * 4;
      buf[o] = r; buf[o + 1] = gg; buf[o + 2] = b; buf[o + 3] = 255;
    }
  }
  return png(size, size, buf);
}
