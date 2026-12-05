/**
 * `bin/xr.cjs` — the legacy Invocation — must resolve XR's pinned runtime too.
 *
 * `bin/xr` is the launcher npm links and it has resolved
 * `node_modules/@oven/bun-<platform>-<arch>/bin` before consulting PATH since
 * the npm-runtime work. `bin/xr.cjs` is still documented for direct invocation
 * (docs/perf/OPERATOR.md) but was left PATH-only, so on a clean npm install with
 * no Bun on PATH it died with the Phase 0 failure
 *
 *   /usr/bin/env: 'bun': No such file or directory
 *
 * These tests drive the real file through Node in a fixture install with an
 * empty PATH. They fail on the pre-fix launcher (which exits 127 asking for Bun
 * on PATH even though the pinned runtime is installed) and pass once it reuses
 * `bin/bun-runtime.js`'s resolver.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const version = readFileSync(join(root, ".bun-version"), "utf8").trim();
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

function nodePath(): string {
  const p = spawnSync("node", ["-p", "process.execPath"], { encoding: "utf8" });
  if (p.status !== 0 || !p.stdout.trim()) {
    throw new Error(`Node is required to test the npm launcher: ${p.error?.message ?? `exit ${p.status}`}`);
  }
  return p.stdout.trim();
}

/** The @oven/bun package name for this host, or undefined on an unsupported one. */
function selectedPackage(): string | undefined {
  const arch = process.arch === "arm64" ? "aarch64" : process.arch === "x64" ? "x64" : undefined;
  if (!arch) return undefined;
  if (process.platform === "darwin") return `@oven/bun-darwin-${arch}`;
  if (process.platform === "win32") return `@oven/bun-windows-${arch}`;
  if (process.platform === "linux") {
    const report = process.report?.getReport() as
      | { header?: { glibcVersionRuntime?: string }; sharedObjects?: string[] }
      | undefined;
    const loader = arch === "x64" ? "/lib/ld-musl-x86_64.so.1" : "/lib/ld-musl-aarch64.so.1";
    const glibc = !!report?.header?.glibcVersionRuntime;
    const musl = !glibc && ((report?.sharedObjects ?? []).some((p) => /musl/i.test(p)) || existsSync(loader));
    if (!glibc && !musl) return undefined;
    return `@oven/bun-linux-${arch}${musl ? "-musl" : ""}`;
  }
  return undefined;
}

/** A fixture XR install containing only the files the launcher reads. */
function fixture(launcher = "xr.cjs") {
  const dir = mkdtempSync(join(tmpdir(), "xr-legacy-launcher-"));
  dirs.push(dir);
  mkdirSync(join(dir, "bin"), { recursive: true });
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "bin", launcher), readFileSync(join(root, "bin", launcher)));
  writeFileSync(join(dir, "bin", "bun-runtime.js"), readFileSync(join(root, "bin", "bun-runtime.js")));
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({
      name: "@rrrtx/xr",
      type: "module",
      optionalDependencies: Object.fromEntries(
        [
          "@oven/bun-darwin-aarch64", "@oven/bun-darwin-x64",
          "@oven/bun-linux-aarch64", "@oven/bun-linux-aarch64-musl",
          "@oven/bun-linux-x64", "@oven/bun-linux-x64-musl",
          "@oven/bun-windows-aarch64", "@oven/bun-windows-x64",
        ].map((n) => [n, version]),
      ),
    }),
  );
  writeFileSync(join(dir, "src", "index.ts"), "console.log('FIXTURE ENTRY')\n");
  // PATH deliberately contains no Bun: this is the clean-npm-install shape.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => k.toLowerCase() !== "path"),
  ) as Record<string, string>;
  delete env.XR_BINARY;
  delete env.NODE_PATH;
  env.PATH = "";
  return {
    dir,
    run: (extra: string[] = []) =>
      spawnSync(nodePath(), [join(dir, "bin", launcher), ...extra], {
        cwd: dir,
        env,
        encoding: "utf8",
      }),
  };
}

/** Install a stand-in for the pinned platform package. */
function installFakeRuntime(dir: string, name: string, body: string, pkgVersion = version) {
  const pkg = join(dir, "node_modules", ...name.split("/"));
  mkdirSync(join(pkg, "bin"), { recursive: true });
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name, version: pkgVersion }));
  writeFileSync(join(pkg, "bin", "bun"), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

// Windows is skipped for the same reason test/cli/npm-runtime-launcher.test.ts
// skips it: the stand-in runtime is a /bin/sh script, while the real
// @oven/bun-windows-<arch> package ships bun.exe. The behaviour under test
// (resolver-before-PATH) is platform-independent, and bin/xr.cjs shares the
// resolver with bin/xr, which is covered on Windows by the launcher suite.
const unsupported = process.platform === "win32" || !selectedPackage();

describe("bin/xr.cjs (legacy launcher)", () => {
  test.skipIf(unsupported)(
    "runs through the pinned bundled runtime when Bun is absent from PATH",
    () => {
      const name = selectedPackage()!;
      const f = fixture();
      installFakeRuntime(f.dir, name, 'printf "BUNDLED_RUNTIME %s\\n" "$*"');

      const p = f.run(["--version"]);

      // The pre-fix launcher exits 127 with "XR requires Bun. Install it from
      // https://bun.sh" even though the pinned runtime IS installed.
      expect(p.stderr).not.toContain("XR requires Bun. Install it from");
      expect(p.status).toBe(0);
      expect(p.stdout).toContain("BUNDLED_RUNTIME run");
      expect(p.stdout).toContain("src/index.ts --version");
    },
  );

  test.skipIf(unsupported)(
    "still reports a clear, actionable error when there is no runtime at all",
    () => {
      const f = fixture();
      const p = f.run(["--version"]);
      expect(p.status).toBe(127);
      // Honest and specific: names the missing package and how to fix it.
      expect(p.stderr).toContain(selectedPackage()!);
      expect(p.stderr).toContain("--omit=optional");
      // And never suggests downloading a runtime behind the user's back.
      expect(p.stderr).not.toContain("curl -fsSL");
    },
  );

  test.skipIf(unsupported)(
    "refuses a version-mismatched runtime instead of silently using it",
    () => {
      const name = selectedPackage()!;
      const f = fixture();
      installFakeRuntime(f.dir, name, "echo SHOULD_NOT_RUN", "0.0.1");
      const p = f.run(["--version"]);
      expect(p.status).toBe(127);
      expect(p.stdout).not.toContain("SHOULD_NOT_RUN");
      expect(p.stderr).toContain("invalid");
    },
  );

  test.skipIf(unsupported)(
    "the linked launcher (bin/xr) and the legacy one agree on the bundled runtime",
    () => {
      // Guards against the two files drifting apart again — the original defect
      // was exactly that bin/xr grew a resolver and xr.cjs did not.
      const name = selectedPackage()!;
      for (const launcher of ["xr", "xr.cjs"]) {
        const f = fixture(launcher);
        installFakeRuntime(f.dir, name, `printf "${launcher.toUpperCase()}_RUNTIME %s\\n" "$*"`);
        const p = f.run(["--version"]);
        expect({ launcher, status: p.status }).toEqual({ launcher, status: 0 });
        expect(p.stdout).toContain("src/index.ts --version");
        expect(p.stderr).not.toContain("XR requires Bun. Install it from");
      }
    },
  );
});
