// Records the README demos from the real plugin and turns them into GIFs in docs/media/.
//   npm run demos                 every demo
//   npm run demos -- tools select just these
// Needs Windows with Edge and Obsidian installed, and Python 3 with Pillow (for gif.py).
// Set INKBRIDGE_MATH_MODEL to a folder with the maths model (needed by "maths" and "handwriting").
import { execFileSync } from "child_process";
import { mkdirSync } from "fs";

const GIFS = [
  // scene, recorded by, gif.py options
  ["overview", "obsidian", ["--width", "1200", "--labels", "iPad (Safari)|Obsidian on your computer"]],
  ["tools", "ipad", ["--width", "880"]],
  ["handwriting", "ipad", ["--width", "880"]],
  ["maths", "obsidian", ["--width", "1200", "--labels", "iPad (Safari)|Obsidian on your computer"]],
  ["circuit", "ipad", ["--width", "880"]],
  ["networks", "ipad", ["--width", "880"]],
  ["templates", "ipad", ["--width", "880"]],
  ["select", "ipad", ["--width", "880"]],
];

const want = process.argv.slice(2);
const run = GIFS.filter(([name]) => !want.length || want.includes(name));
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });

sh(process.execPath, ["scripts/build.mjs"]);
sh(process.execPath, ["scripts/dev-server.mjs", "--build-only"]);
for (const by of ["ipad", "obsidian"]) {
  const scenes = run.filter((g) => g[1] === by).map((g) => g[0]);
  if (scenes.length) sh(process.execPath, [`scripts/demos/${by}.mjs`, ...scenes]);
}
mkdirSync("docs/media", { recursive: true });
for (const [name, , opts] of run) sh("python", ["scripts/demos/gif.py", `.demo-rec/${name}`, `docs/media/${name}.gif`, "--fps", "10", ...opts]);
