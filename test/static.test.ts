import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

// Tokens that would indicate network access or telemetry in the extension runtime.
const FORBIDDEN: [string, RegExp][] = [
  ["fetch(", /\bfetch\s*\(/],
  ["XMLHttpRequest", /XMLHttpRequest/],
  ["WebSocket", /\bWebSocket\b/],
  ["EventSource", /\bEventSource\b/],
  ["sendBeacon", /sendBeacon/],
  ["node http module", /(?:from\s+|require\(\s*|import\(\s*)["'](?:node:)?https?["']/],
  ["node net/tls/dns/dgram", /(?:from\s+|require\(\s*|import\(\s*)["'](?:node:)?(?:net|tls|dns|dgram|http2)["']/],
  ["http(s) URL literal", /https?:\/\//],
  ["telemetry/analytics API", /(?:TelemetryLogger|createTelemetryLogger|@vscode\/extension-telemetry|posthog|segment\.io|mixpanel|google-analytics)/i],
  ["child_process", /child_process/],
];

test("static check: src/ contains zero network or telemetry calls", () => {
  const files = walk(path.join(ROOT, "src")).filter((f) => f.endsWith(".ts"));
  assert.ok(files.length >= 8, `expected core sources, found ${files.length}`);
  const hits: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    for (const [label, re] of FORBIDDEN) {
      if (re.test(text)) hits.push(`${path.relative(ROOT, f)}: ${label}`);
    }
  }
  assert.deepEqual(hits, []);
});

test("static check: bundled dist/extension.js contains zero network or telemetry calls", () => {
  const bundle = readFileSync(path.join(ROOT, "dist", "extension.js"), "utf8");
  const hits = FORBIDDEN.filter(([, re]) => re.test(bundle)).map(([label]) => label);
  assert.deepEqual(hits, []);
  const requires = [...bundle.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]);
  const allowed = new Set(["vscode", "crypto", "node:crypto", "buffer", "node:buffer", "util", "node:util"]);
  for (const r of requires) assert.ok(allowed.has(r), `unexpected runtime dependency: ${r}`);
});

test("manifest: every contributed command is registered and listed in the DevClean Local submenu", () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const cmds: string[] = pkg.contributes.commands.map((c: { command: string }) => c.command);
  assert.equal(new Set(cmds).size, cmds.length);
  assert.ok(cmds.length >= 20);
  const ext = readFileSync(path.join(ROOT, "src", "extension.ts"), "utf8");
  for (const c of cmds) assert.ok(ext.includes(`"${c}"`), `command not registered: ${c}`);
  const submenu = pkg.contributes.submenus.find((s: { id: string }) => s.id === "devclean.submenu");
  assert.equal(submenu.label, "DevClean Local");
  assert.ok(pkg.contributes.menus["editor/context"].some((m: { submenu?: string }) => m.submenu === "devclean.submenu"));
  const menuCmds = pkg.contributes.menus["devclean.submenu"].map((m: { command: string }) => m.command).sort();
  assert.deepEqual(menuCmds, [...cmds].sort());
  assert.equal(pkg.main, "./dist/extension.js");
  assert.equal(pkg.dependencies, undefined, "no runtime dependencies expected");
});
