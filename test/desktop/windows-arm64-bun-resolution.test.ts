/**
 * Desktop journey — Windows ARM64 Bun resolution regression.
 *
 * Observed failure (checks API, 2026-12-04): both the bundle leg and the journey
 * leg on `windows-11-arm` died at their first Bun invocation with
 *
 *   Unable to locate executable file: C:\Users\<runner>\.bun\bin\bun.exe
 *
 * Root cause: `oven-sh/setup-bun` has no native arm64 Windows build to install
 * on that runner, so it either falls back to x64 (emulated) or leaves nothing on
 * PATH. The leg then resolves Bun from the profile path the x64 installer would
 * have used, and there is no bun.exe there.
 *
 * Fix, matching the pre-existing proven pattern in journey.yml and
 * windows-arm64.yml: skip setup-bun on windows-11-arm, install the native
 * `bun-windows-aarch64` release checksum-verified from `.bun-version`, then prove
 * resolution from PATH (`command -v bun`) *before* any step depends on it.
 *
 * These assertions fail on the pre-fix workflow, where every setup-bun use was
 * unconditional and windows-11-arm had no native install and no diagnostic. They
 * are text-level on purpose: the workflow cannot be executed from a test, and
 * what it guards is structural (which runner gets which installer), not
 * behavioural.
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..", "..");
const lines = readFileSync(join(ROOT, ".github/workflows/desktop-app.yml"), "utf8")
  .split("\n");
const bunVersion = readFileSync(join(ROOT, ".bun-version"), "utf8").trim();

/** Jobs whose matrix actually contains a windows-11-arm leg. */
const ARM64_JOBS = ["bundle", "journey"] as const;

/** The job's lines, from its `  <name>:` key to the next top-level job key. */
function jobLines(name: string): string[] {
  const start = lines.findIndex(line => line === `  ${name}:`);
  expect(start, `desktop-app.yml has no '${name}' job`).toBeGreaterThan(-1);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex(line => /^ {2}[a-z][a-z0-9-]*:$/.test(line));
  return end === -1 ? rest : rest.slice(0, end);
}

/**
 * Steps of a job, as { header, body } where `header` is the `- name:` line and
 * its indented `key: value` siblings (if:, uses:, with:, shell:), and `body` is
 * everything up to the next `- name:` step. Steps without a `name:` are folded
 * into the previous step, which is how YAML reads them anyway.
 */
function steps(job: string): { header: string; body: string; text: string }[] {
  const job_ = jobLines(job);
  const out: { header: string; body: string; text: string }[] = [];
  for (const line of job_) {
    if (/^ {6}- /.test(line)) {
      out.push({ header: line.replace(/^ {6}- /, ""), body: "", text: line });
      continue;
    }
    if (!out.length) continue;
    const current = out[out.length - 1]!;
    // A `run: |` body is deeper-indented; keep it for the checksum assertions.
    if (line.trim() === "" || line.startsWith("      ")) {
      current.body += line + "\n";
    }
    current.text += "\n" + line;
  }
  return out;
}

function step(job: string, name: string) {
  const found = steps(job).filter(s => s.header.trim() === `name: ${name}`);
  expect(found.length, `${job}: exactly one '${name}' step`).toBe(1);
  return found[0]!;
}

describe("windows-arm64 legs resolve Bun from PATH, not a profile path", () => {
  for (const job of ARM64_JOBS) {
    test(`${job}: setup-bun is skipped on windows-11-arm`, () => {
      const setupBun = steps(job).filter(s => s.text.includes("oven-sh/setup-bun@"));
      expect(setupBun.length).toBeGreaterThan(0);
      for (const s of setupBun) {
        expect(s.text, `${job}: setup-bun must exclude windows-11-arm`)
          .toContain("if: matrix.runsOn != 'windows-11-arm'");
      }
    });

    test(`${job}: installs native bun-windows-aarch64 checksum-verified`, () => {
      const install = step(job, "Install native bun-windows-aarch64 (windows-11-arm)");
      expect(install.text).toContain("if: matrix.runsOn == 'windows-11-arm'");
      expect(install.text).toContain("shell: bash");
      // The real native archive from the release matching the single pin.
      expect(install.text).toContain("bun-windows-aarch64.zip");
      expect(install.text).toContain(".bun-version");
      // Verified against the release's own SHASUMS256.txt, and fails closed.
      expect(install.text).toContain("SHASUMS256.txt");
      expect(install.text).toContain("checksum mismatch");
      // The extracted runtime — not a profile directory — goes on PATH.
      expect(install.text).toContain(
        'echo "$RUNNER_TEMP/bun/bun-windows-aarch64" >> "$GITHUB_PATH"',
      );
      // No archive version may be pinned inline.
      expect(install.text).not.toMatch(/bun-v\d+\.\d+\.\d+/);
    });

    test(`${job}: proves resolution from PATH before anything uses it`, () => {
      const all = steps(job);
      const diag = step(job, "Diagnose Bun resolution (windows-11-arm)");
      expect(diag.text).toContain("if: matrix.runsOn == 'windows-11-arm'");
      expect(diag.header).toContain("Diagnose Bun resolution");
      // bash, matching windows-arm64.yml's proven runtime check.
      expect(diag.text).toContain("shell: bash");
      expect(diag.text).toContain("command -v bun");
      // Fails closed, and says what is actually on disk when it does.
      expect(diag.text).toContain(
        'echo "::error::bun is not resolvable on PATH',
      );
      expect(diag.text).toContain('ls -la "$RUNNER_TEMP/bun"');
      // An emulated x64 bun passes a bare `--version`; the diagnostic must also
      // assert the runtime is genuinely win32/arm64.
      expect(diag.text).toContain('process.arch !== "arm64"');
      expect(diag.text).toContain("win32/arm64 native");

      // It must run before the first step that installs or builds with bun.
      const diagIndex = all.findIndex(s => s.text === diag.text);
      const firstConsumer = all.findIndex(
        s => s !== diag && /\bbun (install|run)\b/.test(s.text) && !s.text.includes("windows-11-arm"),
      );
      expect(diagIndex).toBeGreaterThan(-1);
      if (firstConsumer !== -1) expect(diagIndex).toBeLessThan(firstConsumer);
    });
  }
});

describe("the arm64 fix does not weaken the other legs", () => {
  test("no step resolves bun from a hardcoded profile path", () => {
    // The reported error named %USERPROFILE%\.bun\bin\bun.exe. Nothing in the
    // workflow may depend on that location again (comments explaining the old
    // failure use a <profile> placeholder instead, so they cannot trip this).
    const text = lines.join("\n");
    expect(text).not.toMatch(/USERPROFILE%\\.bun/);
    expect(text).not.toContain("runneradmin");
  });

  test("the pinned toolchain version still comes from .bun-version", () => {
    expect(bunVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(lines.join("\n")).not.toMatch(/bun-v\d+\.\d+\.\d+/);
  });

  test("the windows-arm64 legs stay non-gating and keep their time bounds", () => {
    // This fix repairs resolution; it does not promote the leg. The
    // continue-on-error and the job timeouts must be exactly as they were.
    for (const job of ARM64_JOBS) {
      const src = jobLines(job).join("\n");
      expect(src, `${job} must stay non-gating arm64`).toContain(
        "continue-on-error: ${{ matrix.slug == 'windows-arm64' }}",
      );
    }
    expect(jobLines("bundle").join("\n")).toContain("timeout-minutes: 90");
    expect(jobLines("journey").join("\n")).toContain("timeout-minutes: 45");
  });

  test("the native install mirrors the two lanes that already proved it", () => {
    // journey.yml and windows-arm64.yml solved this first; identical shape here
    // keeps one story about how ARM64 Windows gets its runtime.
    for (const wf of ["journey.yml", "windows-arm64.yml"]) {
      const other = readFileSync(join(ROOT, `.github/workflows/${wf}`), "utf8");
      expect(other, `${wf} is the pattern this fix mirrors`).toContain(
        "bun-windows-aarch64",
      );
    }
  });
});
