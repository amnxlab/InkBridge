// Bundles scripts/poc-server.ts and runs it (no Obsidian needed). Arguments are passed through.
import * as esbuild from "esbuild";
import { builtinModules } from "module";
import { spawn } from "child_process";

await esbuild.build({
  entryPoints: ["scripts/poc-server.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: "dist/poc-server.cjs",
  external: ["bufferutil", "utf-8-validate", ...builtinModules],
  logLevel: "warning",
});
if (process.argv.includes("--build-only")) process.exit(0);
const child = spawn(process.execPath, ["dist/poc-server.cjs", ...process.argv.slice(2)], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
