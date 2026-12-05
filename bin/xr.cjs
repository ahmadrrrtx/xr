#!/usr/bin/env node
/* XR legacy package launcher: finds Bun and runs the TypeScript CLI entrypoint.
 *
 * `bin/xr` is the launcher npm links, and it resolves XR's pinned runtime from
 * `node_modules/@oven/bun-<platform>-<arch>/bin` before ever consulting PATH.
 * This file is kept for environments that invoke it directly (docs/perf/OPERATOR.md),
 * so it must not behave worse than the real one: on a clean `npm i -g @rrrtx/xr`
 * with no Bun on PATH it used to die with
 *
 *   /usr/bin/env: 'bun': No such file or directory
 *
 * ...which is the same Phase 0 failure `bin/xr` was fixed for. It now reuses
 * that launcher's resolver (`bin/bun-runtime.js`) instead of reimplementing it,
 * so the two cannot drift apart again.
 */
const { spawnSync } = require("node:child_process");
const { existsSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

function which(cmd) {
  const probe = process.platform === "win32" ? "where" : "command";
  const args = process.platform === "win32" ? [cmd] : ["-v", cmd];
  const res = spawnSync(probe, args, { encoding: "utf8", shell: process.platform !== "win32" });
  if (res.status !== 0) return null;
  return res.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean) || null;
}

/** Resolve XR's pinned Bun, falling back to PATH, without downloading anything. */
async function resolveBun(root) {
  // bun-runtime.js is ESM; this file is CommonJS.
  let locateBundledRuntime;
  try {
    ({ locateBundledRuntime } = await import(pathToFileURL(join(__dirname, "bun-runtime.js")).href));
  } catch (error) {
    // A truncated or older install has no resolver; PATH is still a valid answer.
    const bun = which(process.platform === "win32" ? "bun.exe" : "bun") || which("bun");
    return bun ? { exe: bun } : { error: `the bundled-runtime resolver is unreadable: ${error.message}` };
  }

  const bundled = locateBundledRuntime(root);
  if (bundled.status === "found") return { exe: bundled.exe };
  if (bundled.status === "invalid") {
    // A corrupt pinned runtime is an error, never permission to use ambient Bun.
    return { error: `XR's bundled Bun runtime is invalid: ${bundled.detail}` };
  }

  const bun = which(process.platform === "win32" ? "bun.exe" : "bun") || which("bun");
  if (bun) return { exe: bun, warn: true, reason: describeMissing(bundled) };

  return { error: describeMissing(bundled) };
}

function describeMissing(bundled) {
  return bundled.status === "missing"
    ? `the optional runtime package ${bundled.name}@${bundled.expected} is not installed`
    : String(bundled.detail ?? "no usable runtime");
}

async function main() {
  const root = resolve(__dirname, "..");
  const resolved = await resolveBun(root);

  if (!resolved.exe) {
    console.error(
      `\n  XR could not find a usable Bun runtime. ${resolved.error}.` +
        `\n\n  Reinstall XR with npm optional dependencies enabled (do not use --omit=optional).` +
        `\n  Installation scripts are not required. For an unsupported platform or a\n` +
        `  source checkout, an independently installed Bun on PATH can be used instead.\n`,
    );
    process.exit(127);
  }

  if (resolved.warn) {
    console.error(`XR warning: ${resolved.reason}; using Bun from PATH instead of XR's pinned runtime.`);
  }

  const entry = resolve(root, "src", "index.ts");
  if (!existsSync(entry)) {
    console.error(`XR entrypoint not found: ${entry}`);
    process.exit(1);
  }

  const res = spawnSync(resolved.exe, ["run", entry, ...process.argv.slice(2)], {
    stdio: "inherit",
    env: process.env,
  });
  process.exit(res.status === null ? 1 : res.status);
}

main().catch((error) => {
  console.error(`XR launcher failed: ${error.message}`);
  process.exit(1);
});
