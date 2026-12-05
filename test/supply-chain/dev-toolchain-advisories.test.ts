import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lockedDependencies, type LockPackage } from "../../scripts/sbom.ts";

// The 2026-12-01..04 advisory wave hit four build/dev toolchains that no
// production graph reaches. None of these needed an OSV ignore or an
// exception entry; every one of them had an in-range fix, so the locks were
// simply moved onto the patched releases. This suite is the proof of that,
// and it fails on the pre-fix tree.
//
//   cross-spawn  GHSA-ghv9-86vm-4v8m (critical)  range >=7.0.0 <7.1.0   -> 7.1.0
//                GHSA-m6qr-m48x-3xhh (high)      range >=7.0.4 <7.1.0   -> 7.1.0
//                GHSA-w3gc-668g-rf8f (high)      range >=7.0.0 <7.1.1   -> 7.1.1
//                Reached through eslint -> cross-spawn (desktop, website) and
//                vite-plugin-pwa -> workbox-build -> glob -> foreground-child
//                -> cross-spawn (mobile).
//   ws           GHSA-37g9-w4hg-h9qr (high)      range >=8.0.0 <8.23.0  -> 8.23.0
//                Reached through puppeteer -> puppeteer-core -> ws (tools).
//   terser       GHSA-6jpm-p5cq-9q44 (moderate)  range >=5.0.0 <5.51.3  -> 5.51.3
//                Reached through vite -> terser and @rollup/plugin-terser
//                -> terser (mobile).
//   glob         GHSA-3g3m-2fjr-6pw4 (moderate)  range >=9.0.0 <13.0.7  -> 13.0.7
//                GHSA-c6wh-w8c3-cv3g (moderate)  range <=14.0.5          -> 14.0.6
//                Reached through vite-plugin-pwa -> workbox-build -> glob.
//   minimatch    GHSA-g3hv-75wg-m249 (moderate)  range >=7.0.0 <11.0.1  -> 11.0.1
//                GHSA-c859-jr93-m5j4 (moderate)  range >=7.4.0 <=11.0.7 -> 11.0.8
//                Reached through eslint's @eslint/config-array (desktop,
//                website), workbox-build's glob/filelist (mobile) and
//                @typescript-eslint/typescript-estree (website).

const ROOT = resolve(import.meta.dir, "../..");

/** Every lockfile that participates in a CI install. */
const LOCKS = [
  "bun.lock",
  "cloud/bun.lock",
  "desktop/bun.lock",
  "mobile/bun.lock",
  "tools/bun.lock",
  "website/bun.lock",
] as const;

function copies(name: string): { lock: string; pkg: LockPackage }[] {
  return LOCKS.flatMap(lock =>
    lockedDependencies(resolve(ROOT, lock))
      .filter((pkg: LockPackage) => pkg.name === name)
      .map((pkg: LockPackage) => ({ lock, pkg })),
  );
}

/**
 * The advisory's own affected range, spelled out so the assertion is a
 * statement about the advisory rather than a version number copy-pasted from
 * whatever the lock happens to hold today.
 */
function assertOutside(lock: string, pkg: LockPackage, vulnerable: string, severity: string) {
  expect({
    lock: `${lock}:${pkg.name}@${pkg.version} violates ${vulnerable}`,
    vulnerable: Bun.semver.satisfies(pkg.version, vulnerable),
    severity,
  }).toEqual({
    lock: `${lock}:${pkg.name}@${pkg.version} violates ${vulnerable}`,
    vulnerable: false,
    severity,
  });
}

test("no locked cross-spawn is inside the critical Windows command-injection range", () => {
  const locked = copies("cross-spawn");
  expect(locked.length).toBeGreaterThan(0);
  for (const { lock, pkg } of locked) {
    // GHSA-ghv9-86vm-4v8m / GHSA-m6qr-m48x-3xhh (critical + high).
    assertOutside(lock, pkg, ">=7.0.0 <7.1.0", "critical");
    // GHSA-w3gc-668g-rf8f (high), patched one release later than the two above.
    assertOutside(lock, pkg, ">=7.0.0 <7.1.1", "high");
  }
});

test("no locked ws is inside GHSA-37g9-w4hg-h9qr's pong-flood DoS range", () => {
  const locked = copies("ws");
  expect(locked.length).toBeGreaterThan(0);
  for (const { lock, pkg } of locked) {
    assertOutside(lock, pkg, ">=8.0.0 <8.23.0", "high");
  }
});

test("no locked terser is inside GHSA-6jpm-p5cq-9q44's sourcemap-leak range", () => {
  const locked = copies("terser");
  expect(locked.length).toBeGreaterThan(0);
  for (const { lock, pkg } of locked) {
    assertOutside(lock, pkg, ">=5.0.0 <5.51.3", "moderate");
  }
});

test("no locked glob is inside either published glob advisory", () => {
  const locked = copies("glob");
  expect(locked.length).toBeGreaterThan(0);
  for (const { lock, pkg } of locked) {
    // GHSA-3g3m-2fjr-6pw4 — AbortSignal cancellation bypass.
    assertOutside(lock, pkg, ">=9.0.0 <13.0.7", "moderate");
    // GHSA-c6wh-w8c3-cv3g — absolute `ignore` bypassed when the base path has
    // braces. The advisory states `<=14.0.5` with no lower bound.
    assertOutside(lock, pkg, "<=14.0.5", "moderate");
  }
});

test("no locked minimatch is inside either published minimatch advisory", () => {
  const locked = copies("minimatch");
  expect(locked.length).toBeGreaterThan(0);
  for (const { lock, pkg } of locked) {
    // GHSA-g3hv-75wg-m249 — globparts amplification DoS.
    assertOutside(lock, pkg, ">=7.0.0 <11.0.1", "moderate");
    // GHSA-c859-jr93-m5j4 — minimatch.escape() over/under-matching.
    assertOutside(lock, pkg, ">=7.4.0 <=11.0.7", "moderate");
  }
});

test("the mobile override is what holds the build-only PWA precache chain patched", () => {
  // workbox-build 7.4.1 requires `glob: ^11.0.1` and its filelist dependency
  // requires `minimatch: ^5.0.1`; neither range contains a patched release, so
  // the mobile manifest carries explicit overrides rather than an OSV ignore.
  // This test keeps the override from being quietly deleted: the patched
  // versions are only guaranteed while it is present.
  const manifest = JSON.parse(
    readFileSync(resolve(ROOT, "mobile/package.json"), "utf8"),
  ) as { overrides?: Record<string, string> };

  for (const name of ["glob", "minimatch", "filelist"]) {
    expect(manifest.overrides?.[name]).toBeString();
  }

  // And the overrides must actually have taken effect in the lock.
  const mob = (name: string) =>
    lockedDependencies(resolve(ROOT, "mobile/bun.lock")).filter(
      (pkg: LockPackage) => pkg.name === name,
    );
  expect(new Set(mob("glob").map(p => p.version))).toEqual(
    new Set([manifest.overrides!.glob!]),
  );
  expect(new Set(mob("minimatch").map(p => p.version))).toEqual(
    new Set([manifest.overrides!.minimatch!]),
  );
});

test("the fixed advisories are not parked behind expiring OSV ignores", () => {
  // An ignore is for a finding we could not fix. Every finding in this wave had
  // an in-range or override-able fix, so parking one behind an ignore would be a
  // gate weakening — and osv-scanner fails on an unused ignore anyway, which
  // would turn the scan red for the wrong reason.
  const policies: [string, string[]][] = [
    ["mobile/osv-scanner.toml", ["GHSA-3g3m-2fjr-6pw4", "GHSA-g3hv-75wg-m249"]],
    ["website/osv-scanner.toml", ["GHSA-g3hv-75wg-m249"]],
    [
      "extensions/vscode/osv-scanner.toml",
      ["GHSA-3g3m-2fjr-6pw4", "GHSA-g3hv-75wg-m249"],
    ],
    [
      "desktop/osv-scanner.toml",
      ["GHSA-2rq8-3rm6-2w8f", "GHSA-qhgm-jj2j-75wj", "GHSA-ghv9-86vm-4v8m"],
    ],
  ];

  for (const [policyPath, retired] of policies) {
    const policy = Bun.TOML.parse(
      readFileSync(resolve(ROOT, policyPath), "utf8"),
    ) as { IgnoredVulns?: { id: string }[] };
    const ids = (policy.IgnoredVulns ?? []).map(entry => entry.id);
    for (const id of retired) expect({ policyPath, id, ignored: ids.includes(id) })
      .toEqual({ policyPath, id, ignored: false });
  }
});
