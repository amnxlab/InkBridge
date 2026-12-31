// Writes the InkBridge logo as SVG (assets/brand/): the same drawing as the Home Screen icon
// (scripts/icons.mjs): a gold handwritten stroke crossing a blue "bridge" arc on a dark tile.
//   node scripts/art/logo.mjs
import { mkdirSync, writeFileSync } from "fs";

const f = (n) => Math.round(n * 10) / 10;
const wave = [];
for (let i = 0; i <= 120; i++) {
  const t = i / 120;
  wave.push([96 + t * 320, 300 - Math.sin(t * Math.PI * 2.2) * 58 * (1 - 0.35 * t) - t * 40]);
}
// pressure-like swelling stroke: offset both sides by a half width that grows in the middle
const left = [], right = [];
for (let i = 0; i < wave.length; i++) {
  const [x, y] = wave[i];
  const [ax, ay] = wave[Math.max(0, i - 1)], [bx, by] = wave[Math.min(wave.length - 1, i + 1)];
  const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
  const half = 12 + 10 * Math.sin((i / wave.length) * Math.PI);
  left.push([x - (dy / l) * half, y + (dx / l) * half]);
  right.push([x + (dy / l) * half, y - (dx / l) * half]);
}
const stroke = `M${left.map((p) => p.map(f).join(" ")).join("L")}A12 12 0 0 0 ${right[right.length - 1].map(f).join(" ")}L${right.reverse().map((p) => p.map(f).join(" ")).join("L")}A12 12 0 0 0 ${left[0].map(f).join(" ")}Z`;
const arc = Array.from({ length: 81 }, (_, i) => { const t = i / 80; return [80 + t * 352, 380 - Math.sin(t * Math.PI) * 70]; });
const arcPath = "M" + arc.map((p) => p.map(f).join(" ")).join("L");

const mark = `<path d="${arcPath}" fill="none" stroke="#4f8cff" stroke-opacity=".9" stroke-width="18" stroke-linecap="round"/>
  <path d="${stroke}" fill="#f7d57e"/>
  <circle cx="430" cy="205" r="16" fill="#f7d57e"/>`;
const tile = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#14171f"/><stop offset="1" stop-color="#222b47"/></linearGradient></defs>
  <rect width="512" height="512" rx="112" fill="url(#bg)"/>
  ${mark}
</svg>
`;
const bare = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="60 140 400 270" width="400" height="270">
  ${mark}
</svg>
`;
mkdirSync("assets/brand", { recursive: true });
writeFileSync("assets/brand/logo.svg", tile);
writeFileSync("assets/brand/mark.svg", bare);
console.log("wrote assets/brand/logo.svg, assets/brand/mark.svg");
