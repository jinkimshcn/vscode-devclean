import * as esbuild from "esbuild";
import { readdirSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";

const testDir = "test";
const outDir = ".test-out";
mkdirSync(outDir, { recursive: true });
const entries = readdirSync(testDir).filter((f) => f.endsWith(".test.ts")).map((f) => path.join(testDir, f));
if (entries.length === 0) {
  console.error("No test files found");
  process.exit(1);
}
await esbuild.build({
  entryPoints: entries,
  bundle: true,
  outdir: outDir,
  platform: "node",
  format: "cjs",
  target: "node18",
  sourcemap: "inline",
});
const outs = entries.map((e) => path.join(outDir, path.basename(e).replace(/\.ts$/, ".js")));
const res = spawnSync(process.execPath, ["--test", ...outs], { stdio: "inherit" });
process.exit(res.status ?? 1);
