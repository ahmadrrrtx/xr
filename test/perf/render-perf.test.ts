/**
 * XR Phase 3 · T5 — dashboard render-performance test.
 *
 * Starts the daemon with an isolated XR_HOME and asserts the dashboard HTML
 * route returns within the 1 s first-render budget (guard ×1.5 for CI
 * noise). The exact budget gate runs in the perf CI job with more samples.
 */

import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdirSync } from "node:fs";
import { describe, test, expect } from "bun:test";
import { serve } from "../../src/daemon/server.ts";

describe("Phase 3 · T5 — dashboard first render", () => {
  test("dashboard HTML responds < 1s (guard ×1.5) with full payload", async () => {
    const home = join(tmpdir(), `xr-render-perf-${process.pid}`);
    mkdirSync(home, { recursive: true });
    process.env.XR_HOME = home;

    // Ephemeral port, not a random one in 40000..49999. The random draw can
    // collide with a socket another file in this suite is still holding, which
    // is exactly what failed the Windows parity lane on PR #232:
    //   error: Failed to start server. Is port 49787 in use?
    //   at serve (src/daemon/server.ts:796) <- test/perf/render-perf.test.ts:22
    // `serve` reports the ACTUAL bound port (server.ts's `boundPort`, added for
    // this same class of flake), and the rest of the repo already hands it 0 —
    // test/daemon/desktop-mobile-listener.test.ts and ten others do this.
    const handle = await serve({ port: 0 });
    const port = handle.port;
    expect(port).toBeGreaterThan(0);
    try {
      // XR-LAUNCH-027 — a single-use bootstrap link (minted with the bearer
      // token, as the VS Code extension does) 302s to a code-free URL and sets
      // the session cookie. The render budget is measured on the full HTML
      // fetch through the bootstrap flow.
      const minted = await fetch(`http://127.0.0.1:${port}/auth/bootstrap`, { method: "POST", headers: { authorization: `Bearer ${handle.token}` } });
      const url = ((await minted.json()) as { url: string }).url;
      const start = performance.now();
      const res = await fetch(url, { redirect: "manual" });
      expect(res.status).toBe(302);
      const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
      const res2 = await fetch(res.headers.get("location") ?? url, {
        headers: { cookie },
      });
      const body = await res2.text();
      const ms = performance.now() - start;
      expect(res2.ok).toBe(true);
      expect(body.length).toBeGreaterThan(500);
      expect(ms).toBeLessThan(1000 * 1.5);
    } finally {
      handle.stop();
    }
  }, 60_000);
});
