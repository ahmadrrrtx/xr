import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lockedDependencies, type LockPackage } from "../../scripts/sbom.ts";

// GHSA-2rq8-3rm6-2w8f (unauthenticated SSR DoS via unbounded route-manifest path
// expansion) and GHSA-qhgm-jj2j-75wj (prototype pollution via the vendored
// turbo-stream deserializer) were both published on the 2026-12-01..04 advisory
// wave. Both affect react-router 7.0.0 .. 7.18.4 and are fixed in 7.18.5.
//
// react-router-dom is a PRODUCTION dependency of the desktop renderer, which is
// why this is the one advisory in the wave that failed the Truth gate's
// production-reachability audit (`scripts/audit-deps.sh . desktop`) rather than
// the non-production report. The lock is pinned by react-router-dom's exact
// `react-router` version, so the dom entry has to move for the core one to.

const desktop = resolve(import.meta.dir, "../../desktop");
const FIRST_PATCHED = "7.18.5";

function lockedVersions(name: string): LockPackage[] {
  return lockedDependencies(resolve(desktop, "bun.lock")).filter(
    (pkg: LockPackage) => pkg.name === name,
  );
}

test("desktop locks no react-router below GHSA-2rq8-3rm6-2w8f/GHSA-qhgm-jj2j-75wj's fixed 7.18.5", () => {
  const copies = lockedVersions("react-router");
  expect(copies.length).toBeGreaterThan(0);
  for (const pkg of copies) {
    expect(Bun.semver.satisfies(pkg.version, `>=${FIRST_PATCHED}`)).toBe(true);
    // A registry-supplied tarball, not a local file: this is production code
    // that ships in the renderer bundle, so the integrity hash must be real.
    expect(pkg.integrity).toMatch(/^sha(256|384|512)-/);
  }
});

test("react-router-dom keeps its exact-version pin, so it cannot pull a vulnerable core back in", () => {
  const copies = lockedVersions("react-router-dom");
  expect(copies.length).toBeGreaterThan(0);
  for (const pkg of copies) {
    expect(Bun.semver.satisfies(pkg.version, `>=${FIRST_PATCHED}`)).toBe(true);
  }
  // react-router-dom 7.x declares `react-router: "<exact version>"`; the two
  // names must therefore agree. A drifting pair is how a patched `dom` can
  // silently reintroduce the vulnerable core.
  const core = new Set(lockedVersions("react-router").map(pkg => pkg.version));
  for (const dom of lockedVersions("react-router-dom")) {
    expect(core.has(dom.version)).toBe(true);
  }
});

test("the manifest requirement excludes every vulnerable react-router-dom", () => {
  const manifest = JSON.parse(
    readFileSync(resolve(desktop, "package.json"), "utf8"),
  ) as { dependencies?: Record<string, string> };
  const range = manifest.dependencies?.["react-router-dom"];
  expect(range).toBeString();
  // The vulnerable range is 7.0.0 .. 7.18.4. The requirement must refuse that
  // whole span, and must admit the version actually locked so a frozen install
  // stays satisfiable.
  for (const vulnerable of ["7.0.0", "7.18.0", "7.18.4"]) {
    expect(Bun.semver.satisfies(vulnerable, range!)).toBe(false);
  }
  for (const locked of lockedVersions("react-router-dom")) {
    expect(Bun.semver.satisfies(locked.version, range!)).toBe(true);
  }
});
