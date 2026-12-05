/**
 * Voice Phase 4 · T6(b) — model-download failure injection.
 *
 * Locks in B1/B2/B19 where those assertions actually promise something: a
 * model download that stalls, 404s, or delivers the wrong bytes must leave the
 * daemon alive and the reported status honest.
 *
 * test/voice/download-resilience already covers the downloader internals
 * (watchdog abort, bounded retries, resumed prefix, sha256 mismatch). What is
 * asserted here is what it cannot reach:
 *
 *   • a 404, a stall, and a checksum mismatch each surface as an `error`
 *     progress with the real cause — never as `done`, and never as a 100% bar
 *     that claims success;
 *   • POST /api/voice/session {action:"start"} refuses with a typed 409 and a
 *     first-run plan when the model is absent — no 500, no session started
 *     against a missing model, no readiness claim;
 *   • /api/voice/status keeps answering throughout and reports `loaded: false`
 *     plus the pending bytes, so a dead download is not a dead daemon.
 *
 * The transport is an injected `fetchFn` on a local Bun.serve fixture: no model
 * weights, no external network, no native binaries.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { voiceRoutes } from "../../src/daemon/routes/voice.routes.ts";
import { voiceSessionFor } from "../../src/daemon/voice-session.ts";
import { VoiceDownloader, type DownloadProgress, type VoiceModelEntry } from "../../src/voice/models.ts";

let dir: string;
const envBackup: Record<string, string | undefined> = {};
const servers: Array<{ stop: (force?: boolean) => void }> = [];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "xr-voice-failure-"));
  for (const key of ["XR_HOME", "XR_VOICE_MODEL_DIR", "XR_VOICE_NATIVE_DIR"]) {
    envBackup[key] = process.env[key];
  }
  process.env.XR_HOME = dir;
  process.env.XR_VOICE_MODEL_DIR = join(dir, "models");
  process.env.XR_VOICE_NATIVE_DIR = join(dir, "native");
});

afterEach(() => {
  for (const server of servers.splice(0)) server.stop(true);
  for (const [key, value] of Object.entries(envBackup)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  rmSync(dir, { recursive: true, force: true });
});

/** The voice session only reads `state.store` for identity. */
const store = { channel: "test", userId: "owner" } as never;

function route(id: string) {
  const found = voiceRoutes().find((r) => r.id === id);
  if (!found) throw new Error(`voice route ${id} is not registered`);
  return found;
}

async function body(res: Response | null | undefined): Promise<Record<string, unknown>> {
  if (!res) throw new Error("voice route returned no response");
  return (await res.json()) as Record<string, unknown>;
}

/** Invoke a route handler the way the daemon does, and insist on a response. */
async function invoke(id: string, init: { method: string; body?: string }): Promise<Response> {
  const res = await route(id).handle({
    req: new Request(`http://127.0.0.1/api/voice/${id.split(".")[1]}`, init),
    json: (value: unknown, status = 200) => Response.json(value, { status }),
    state: { store },
  } as never);
  if (!res) throw new Error(`voice route ${id} produced no response`);
  return res;
}

/** A one-file catalogue entry pointing at the fixture server. */
function entry(url: string): VoiceModelEntry {
  return {
    id: "stt-failure-fixture",
    component: "stt",
    name: "stt-failure-fixture",
    dir: "stt-failure-fixture",
    detail: "",
    files: [{ path: "model", url, bytes: 32, sha256: "0".repeat(64) }],
  };
}

/** A pinned entry whose sha256 is the real digest of `payload`. */
async function honestEntry(url: string, payload: Uint8Array): Promise<VoiceModelEntry> {
  const digest = new Bun.CryptoHasher("sha256").update(payload).digest("hex");
  return {
    id: "stt-failure-fixture",
    component: "stt",
    name: "stt-failure-fixture",
    dir: "stt-failure-fixture",
    detail: "",
    files: [{ path: "model", url, bytes: payload.length, sha256: digest }],
  };
}

/** Drive one download to completion, collecting every progress frame. */
async function runDownload(e: VoiceModelEntry, opts: { policy?: Record<string, number> } = {}) {
  const frames: DownloadProgress[] = [];
  const downloader = new VoiceDownloader(opts.policy ?? {});
  const final = await downloader.download(e, (p) => frames.push(p));
  return { final, frames };
}

describe("a 404 refuses honestly", () => {
  test("surfaces as error with the real cause, never as done", async () => {
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("missing", { status: 404 }) });
    servers.push(server);
    const { final } = await runDownload(entry(`http://127.0.0.1:${server.port}/model`), {
      policy: { retries: 0 },
    });

    expect(final.status).toBe("error");
    expect(final.status).not.toBe("done");
    expect(final.percent).toBeLessThan(100);
    expect(String(final.detail)).toMatch(/404/);
  });
});

describe("a stalled connection is abandoned, not awaited forever", () => {
  test("the watchdog ends the attempt as an error", async () => {
    // Accepts the connection and never writes a body.
    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: () => new Promise<Response>(() => {}),
    });
    servers.push(server);

    const started = Date.now();
    const { final } = await runDownload(entry(`http://127.0.0.1:${server.port}/model`), {
      // Short watchdog so the test is fast; production defaults are in downloadPolicy().
      policy: { stallMs: 250, deadlineMs: 2_000, retries: 0 },
    });
    const elapsed = Date.now() - started;

    expect(final.status).toBe("error");
    expect(final.status).not.toBe("done");
    // It gave up rather than hanging for the 2 s deadline or forever.
    expect(elapsed).toBeLessThan(2_000);
  }, 30_000);
});

describe("a checksum mismatch is a refusal, not an acceptance", () => {
  test("100% transferred but wrong bytes still ends in error and leaves no done state", async () => {
    const payload = new Uint8Array(32).fill(0xab);
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response(payload) });
    servers.push(server);

    // Pin the digest of DIFFERENT bytes than the server returns.
    const wrong = entry(`http://127.0.0.1:${server.port}/model`);
    const { final } = await runDownload(wrong, { policy: { retries: 0 } });

    expect(final.status).toBe("error");
    expect(final.status).not.toBe("done");
    expect(String(final.detail)).toMatch(/sha256|integrity|checksum/i);
  });

  test("the honest payload with the matching digest does complete (the fixture is real)", async () => {
    const payload = new Uint8Array(32).fill(0xcd);
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response(payload) });
    servers.push(server);

    const good = await honestEntry(`http://127.0.0.1:${server.port}/model`, payload);
    const { final } = await runDownload(good, { policy: { retries: 0 } });

    expect(final.status).toBe("done");
    expect(final.percent).toBe(100);
  });
});

describe("the daemon stays up and the status stays honest", () => {
  test("session start refuses with a typed 409 and a first-run plan, never a 500", async () => {
    const res = await invoke("voice.session", {
      method: "POST",
      body: JSON.stringify({ action: "start" }),
    });

    expect(res.status).toBe(409);
    const payload = await body(res);
    expect(payload.error).toBe("stt-model-missing");
    expect(payload.firstRun).toBeDefined();
  });

  test("status still answers after a failed download, says not-loaded, and lists the pending bytes", async () => {
    // Perform a failing download, then read the status the daemon would serve.
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("gone", { status: 404 }) });
    servers.push(server);
    await runDownload(entry(`http://127.0.0.1:${server.port}/model`), { policy: { retries: 0 } });

    const status = await voiceSessionFor(store).status();

    expect(status.available).toBe(false);
    expect((status.stt as { loaded: boolean }).loaded).toBe(false);
    expect(status.state).toBeString();
    const firstRun = status.firstRun as { pending: unknown[]; bytes: number };
    expect(Array.isArray(firstRun.pending)).toBe(true);
    expect(firstRun.bytes).toBeGreaterThan(0);
  });

  test("the route table is still intact after the failure — the daemon is not wedged", async () => {
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("gone", { status: 404 }) });
    servers.push(server);
    await runDownload(entry(`http://127.0.0.1:${server.port}/model`), { policy: { retries: 0 } });

    // A second refusal behaves identically: same typed status, same plan.
    const res = await invoke("voice.session", {
      method: "POST",
      body: JSON.stringify({ action: "start" }),
    });
    expect(res.status).toBe(409);
    expect(await body(res)).toMatchObject({ error: "stt-model-missing" });
  });
});
