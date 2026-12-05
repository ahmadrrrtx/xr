# XR Preview 7 working log

Date: 2026-11-28 UTC. Branch: `arena/dc530879-xr`, base `f983809628a2bc7b86ff70ecae835173719ebb31`.

This is the command/evidence ledger for the Preview 7 mission. Only completed evidence is marked verified; a missing provider credential, network path, or hardware journey is marked not reproduced/owner-blocked rather than inferred.

## Phase 0 — distribution and public-install reproduction

### Channel facts (queried before changes)

Commands:

```sh
npm view @rrrtx/xr dist-tags --json
gh release list --repo ahmadrrrtx/xr --limit 12
```

Output:

```text
{
  "beta": "1.2.0-preview.6",
  "latest": "1.0.0"
}
XR v1.2.0-preview.6    Pre-release    v1.2.0-preview.6
XR v1.2.0-preview.5    Pre-release    v1.2.0-preview.5
XR v1.2.0-preview.4    Draft          v1.2.0-preview.4
XR 1.1.0 — Windows x64 private test drop   Draft   win-x64-drop-2026-10-23
v1.1.0                  Latest         v1.1.0
XR v1.0.0                              v1.0.0
XR v1.0.0-beta.1        Pre-release    v1.0.0-beta.1
XR v                                  Draft          v1.0.0-beta.1
```

Thus the public default npm dist-tag is the 1.0.0 package while `beta` is preview.6; GitHub Latest is v1.1.0 while preview.6 is pre-release. This confirms the distribution mismatch before any changes.

### Clean-HOME installs

Commands (HOME and npm prefix/cache isolated per channel):

```sh
HOME=/tmp/xr-phase0/home-latest npm_config_prefix=/tmp/xr-phase0/home-latest/npm-global npm install -g @rrrtx/xr
HOME=/tmp/xr-phase0/home-beta npm_config_prefix=/tmp/xr-phase0/home-beta/npm-global npm install -g @rrrtx/xr@beta
```

Observed package versions from package metadata and `xr --version` after adding pinned Bun 1.4.2 to PATH (the default npm package does not bundle Bun):

```text
latest: @rrrtx/xr package.json version = 1.0.0
latest: xr --version = v1.0.0 (Truth)
beta:   @rrrtx/xr package.json version = 1.2.0-preview.6
beta:   xr --version = v1.2.0-preview.6 (Preview 6)
```

Before Bun was on PATH both installs produced `/usr/bin/env: 'bun': No such file or directory`; this is an environment prerequisite, not a version result. Bun used for follow-up was `@oven/bun-linux-x64@1.4.2`, installed in each temporary isolated HOME (not globally). Exact phase0 install transcripts remain in the tool output/history; no npm credentials were used.

### First-message budget/provider symptom

The isolated old install was attempted with `xr --provider openai --model gpt-4o-mini 'hello'`. Exact result:

```text
▸ think  (step 1/12) · OpenAI · 💰 0 tok ≈ $0.0000 / $0.25 cap
✗ error: Provider openai error: unknown certificate verification error
! ended: Provider openai error: unknown certificate verification error
Provider openai error: unknown certificate verification error
› incomplete run checkpointed — continue with: xr run --resume s_70vwmfzt
exit=1
```

Then with dummy-only AWS/Hugging Face credentials (`phase0` values, not valid credentials), the old install was forced to Bedrock and Hugging Face and each first message ended in `Network failure contacting provider ...`; outbound provider DNS/TLS is not available in this environment. Neither reproduced the reported literal false `budget` stop; there was no real hosted provider credential or reachable provider to complete the expected reproduction. The old Bedrock run showed `AWS Bedrock` and `$0.0000 / $0.25 cap` before failing on network.

Preview.6 was attempted with the same dummy AWS credentials:

```text
› Loaded AGENTS.md as project rules
! 0 files changed · 0 commands completed successfully
ended: unpriced
✕ Stopped before sending anything: price unavailable: configure sourced/operator-declared rates or choose a known-priced/local model; no request sent — raising the budget will not help. XR refuses to run a model it cannot price: declare the rate under providerEngine.providerCapabilities.<provider>.models.<model>.cost (known, inPerMTok, outPerMTok, source), or pick a known-priced or local model.
exit=1
```

This proves the Preview.6 unpriced stop is distinguished from a budget stop on this path and gives an actionable rate declaration. The Hugging Face attempt was rejected before inference because the chosen model lacked the agent's required `tool-use` capability; it is not evidence of pricing behavior.

### Preview.6 daemon, cost and voice endpoints

Command: start the isolated preview.6 install with `xr serve --port 33141`; poll authenticated APIs using the token in the isolated HOME's `.xr/daemon/token`.

Daemon stderr/startup:

```text
⚠ XR: no OS keychain was found ... secrets are being stored in the encrypted file fallback
XR — Local Server
✓ Listening on http://127.0.0.1:33141
✓ Dashboard http://127.0.0.1:33141/
✓ Chat http://127.0.0.1:33141/chat
Binding: 127.0.0.1 only — not exposed to the network
```

It remained running for the entire API probe and was stopped cleanly using the process manager. Authenticated endpoints:

```text
GET /api/cost -> HTTP 200
{"totalUsd":0,"totalTokens":0,"byModel":[],"recent":[]}

GET /api/voice/status -> HTTP 200
{"state":"idle","available":false,"stt":{"loaded":false,"backend":"auto","name":"No local STT found. Install whisper CLI / whisper.cpp, or configure XR_STT_URL for a local STT endpoint.","model":"base.en","missing":["encoder-epoch-99-avg-1.int8.onnx","decoder-epoch-99-avg-1.int8.onnx","joiner-epoch-99-avg-1.int8.onnx","tokens.txt"]},"tts":{"loaded":false,"backend":"system","name":"No local TTS found. Install Piper, Kokoro, espeak, or configure XR_TTS_URL.","voice":"piper-kusal","label":"Ahmad","hasAudio":false,"missing":["en_US-kusal-medium.onnx","tokens.txt","en_US-kusal-medium.onnx.json","espeak-ng-data"]},"runtime":{"installed":true,"detail":"sherpa-onnx present but no models installed"},"firstRun":{"pending":[{"id":"sherpa-onnx-wasm","component":"runtime","name":"sherpa-onnx 1.13.8 (WebAssembly runtime)","bytes":4320484},{"id":"sherpa-small-en","component":"stt","name":"sherpa-onnx zipformer small · English","bytes":27586985},{"id":"espeak-ng-data","component":"tts","name":"espeak-ng phoneme data · English","bytes":816251},{"id":"piper-kusal","component":"tts","name":"Piper en_US-kusal-medium","bytes":63207230}],"bytes":95930950},"download":null,...}
```

The full status also returned voice settings and `modelDir=/tmp/xr-phase0/home-beta/.xr/voice`, `nativeDir=/tmp/xr-phase0/home-beta/.voice-native`. `/api/health` returned `{"ok":true,...}` HTTP 200. Daemon stderr recorded successful `cost.get`, `voice.status`, and `health.get` requests (HTTP 200). No model download or fixture STT/TTS was triggered in Phase 0; the report's download-failure symptom remains unverified here.

### Phase 0 conclusion / remaining evidence gaps

- **Distribution root cause confirmed:** `latest`=1.0.0, `beta`=preview.6, and GitHub Latest=v1.1.0.
- **False budget:** old 1.0.0 exact false-budget symptom not reproduced due blocked provider network/no valid hosted key; captured provider/model/error above, not relabeled as budget evidence. Preview.6 Bedrock produced the intended `unpriced` stop with a remediation path.
- **Engine crash on shutdown:** this is a desktop/Tauri lifecycle journey; no graphical desktop session is available in this Phase 0 runner. Preview.6 known-limitations explicitly documents NEW-23 open; it remains a Phase 1 task.
- **Voice download failure:** status probe confirms model assets are pending, but no CDN download could be safely characterized as successful/failed in Phase 0. Trigger and daemon-survival regression are left for Phase 4 with explicit failure injection.

## Phase 1 onward

Append each fix's regression test, exact local command/result, commit SHA, push/head, CI run URL, and any blocker here before proceeding to the next item. Do not claim CI or public publication until the evidence exists.

### Phase 1.1 — NEW-2 pricing / Bedrock default

Research source facts (official pages fetched 2026-11-28):

- AWS Bedrock pricing: `https://aws.amazon.com/bedrock/pricing/` lists Amazon Nova Micro at **$0.035 per 1M input tokens** and **$0.14 per 1M output tokens** for standard on-demand, with its Nova pricing region table. The same page's current Anthropic table no longer lists the old Claude 3 Sonnet default; no stale rate was reused.
- AWS Nova model ID and InvokeModel format: `https://docs.aws.amazon.com/nova/latest/userguide/getting-started-converse.html` identifies Nova Micro's supported inference ID; `https://docs.aws.amazon.com/nova/latest/userguide/prompting-structured-output.html` documents `messages-v1` and tool configuration; `https://docs.aws.amazon.com/nova/latest/userguide/tool-use-invocation.html` documents `toolUse` results and IDs.
- Hugging Face pricing: `https://huggingface.co/docs/inference-providers/pricing` says the router passes through its selected provider's rate (and rates depend on the model/provider); there is no one honest fixed router price. Preview 6's operator-declared per-model rate fields already exist in config. The docs now give the exact config path and JSONC shape with placeholders, not invented prices.

Changes for NEW-2:

- `bedrock` now defaults to `nova-micro`, mapped to `us.amazon.nova-micro-v1:0` and priced from the official AWS page above.
- Added native Nova `messages-v1` InvokeModel payload construction, tool-result ID preservation, tool-call response parsing, and truthful completion/usage reporting. Empty responses and max-token truncations cannot report `done: true`.
- Hugging Face remains explicitly unpriced by default, with the existing per-model override path now explained in `docs/budget-semantics.md`.

Regression tests / local verification:

```text
bun test test/cost-budget-truth.test.ts
34 pass / 0 fail / 127 assertions

bun test test/providers/bedrock-nova.test.ts
3 pass / 0 fail / 12 assertions

bun run typecheck
exit 0 (root + desktop TypeScript)

bun run claim-lint
exit 0 — 20 evidenced claims; model facts in date; v1.2.0-preview.6

bun run boundaries
exit 0 — 819 modules; 1 existing no-orphans warning (src/cost/pricing-types.ts), 0 errors

git diff --check
exit 0
```

A local test initially caught an empty Nova `end_turn` incorrectly being completed; the implementation was corrected before verification. No CI attempt has been made yet for this item. Commit/push and required CI evidence will be added before beginning the next Phase 1 item.

CI for Phase 1.1 (`3518da4dd076a3f7df7e805288ef9c5caaa17e92`, PR #231) completed green before beginning the next fix. Required aggregate checks:

- Quality Gate: https://github.com/ahmadrrrtx/xr/actions/runs/46101953717/job/140847206468
- Cross-Platform gate: https://github.com/ahmadrrrtx/xr/actions/runs/46101953684/job/140849050743
- Supply Chain gate: https://github.com/ahmadrrrtx/xr/actions/runs/46101953677/job/140846359942
- npm Pack Smoke gate: https://github.com/ahmadrrrtx/xr/actions/runs/46101953678/job/140847170306
- Desktop gate (bundles + latest.json + journey): https://github.com/ahmadrrrtx/xr/actions/runs/46101953760/job/140854842751
- Clean-Machine Journey gate: https://github.com/ahmadrrrtx/xr/actions/runs/46101953671/job/140847108119

All six are `pass`; CI run attempt count for NEW-2 remains 0 failed.

### Phase 1.2 — unpriced UX in dashboard and desktop

Inspection showed the CLI already had a true `unpriced` stop path and regression test (`test/cli/coder/routing-and-events.test.ts`, 23/0); the direct B4 test also covers the CLI's unpriced wording. Preview 6's daemon emits `unpriced_stopped` and its governor reason includes the rate path. The dashboard did **not** display canonical `type:error` JSON frames: it threw on them and its catch intentionally ignored JSON payloads, leaving an empty assistant response. Desktop preserved the engine's error detail but used the generic title "The model run failed.".

Fixes:

- The dashboard now renders `unpriced` as "This model has no known price. Pick a priced model or set a rate." plus the engine reason; it also retains budget stops as budget, and status details for unpriced/budget are announced instead of dropped.
- The desktop error card gives `code: unpriced` its own warning title and points to the documented per-model rate declaration path. It does not tell users to raise their budget.
- Added regression tests that execute the served dashboard's formatter and exercise the desktop card copy.

Local verification:

```text
bun test test/daemon/unpriced-chat-ux.test.ts  -> 2 pass / 0 fail / 7 assertions
bun test test/desktop/unpriced-chat-ux.test.ts -> 2 pass / 0 fail / 7 assertions
bun test test/cli/coder/routing-and-events.test.ts -> 23 pass / 0 fail / 50 assertions
bun test test/daemon/phase-c.test.ts -> 26 pass / 0 fail / 77 assertions (including served script syntax parse)
bun run typecheck -> exit 0 (root + desktop TypeScript)
bun run desktop:sink-lint -> exit 0 (510 renderer files, 0 violations)
git diff --check -> exit 0
```

The dashboard formatter was also evaluated against an unpriced message; it returned a literal two-line actionable message and no budget wording.

Phase 1.2 CI on `1aa0abd126565cd74c71b508a8b9dc49de4717ea` completed with the required aggregate checks except the clean-machine journey: Quality Gate, Cross-Platform gate, Supply Chain gate, npm Pack Smoke, and Desktop gate passed. The `Clean-Machine Journey` aggregate failed because `CLI journey — npm on windows-latest` failed at its final post-update `xr status --json` assertion; the exact assertion was `after update, xr status --json exit 1`. The other CLI journey targets passed, including npm on Windows ARM64. The status output contained health-check JSON, but the assertion's 300-character tail omitted the `summary.requiredFailures` and failed-check details. Raw Actions log/artifact retrieval returned EOF from GitHub's signed artifact host, so root cause is not yet confirmed and must not be guessed.

Diagnostic follow-up added `statusFailureDiagnostic()` to include required check IDs and each failed check's detail in the journey failure annotation; regression coverage asserts both fields are preserved. This is diagnostic only, not a behavior fix or CI pass. Local verification with pinned Bun 1.4.2 after `bun install --frozen-lockfile`:

```text
bun test test/journey/journey.test.ts -> 13 pass / 0 fail / 60 assertions
bun run typecheck -> exit 0 (root + desktop)
git diff --check -> exit 0
```

The diagnostic enhancement was committed and pushed as `a5703fddc9baf1570f438ebc561f096facdd9bd2`. Its rerun passed the previously failing `CLI journey — npm on windows-latest` without any behavior change, so the first failure is currently **non-reproducible**; no underlying health-check failure was confirmed. All required checks on `a5703fd` passed, including:

- Quality Gate: https://github.com/ahmadrrrtx/xr/actions/runs/46107648546/job/140865186997
- Cross-Platform gate: https://github.com/ahmadrrrtx/xr/actions/runs/46107648475/job/140866747804
- Supply Chain gate: https://github.com/ahmadrrrtx/xr/actions/runs/46107648544/job/140864082152
- npm Pack Smoke gate: https://github.com/ahmadrrrtx/xr/actions/runs/46107648473/job/140864513960
- Clean-Machine Journey gate: https://github.com/ahmadrrrtx/xr/actions/runs/46107648542/job/140864786356
- Desktop gate (bundles + latest.json + journey): https://github.com/ahmadrrrtx/xr/actions/runs/46107648491/job/140871532552

The Windows x64 npm clean-machine CLI journey passed at https://github.com/ahmadrrrtx/xr/actions/runs/46107648542/job/140863885572. Other CLI/npm install and desktop journeys, all Tauri bundles, security/supply-chain checks, typecheck, core, parity, and gates also passed on this SHA. `Real channel installs of the public version` remains `skipping` at https://github.com/ahmadrrrtx/xr/actions/runs/46107648526/job/140863886332; it is not green evidence and remains required for Phase 4.

Phase 1.2 status: CI-green on `a5703fd`; one transient CI failure was followed by a passing rerun without code-behavior changes. No further Phase 1.2 fix attempt is needed unless the Windows npm status failure reproduces. The evidence log was pushed as `2bbbef6`; its six aggregate gates are also green on the current head (`2bbbef66f0ce906268b7cb28ccaebc8e10d82471`), with only the public real-channel-install job skipped as documented.

### Phase 1.3 — NEW-23 Unix desktop shutdown

Phase 0 and Preview 6's limitations document identify that the desktop shell had no SIGTERM handler; only Tauri `RunEvent::Exit` stops the engine and clears `crash-dirty.json`, so OS logout/shutdown could be classified as an interruption. Implemented a Unix-only signal handler that performs only a lock-free atomic store, plus a normal-thread monitor that asks the Tauri app to exit with code 0. The existing `RunEvent::Exit` cleanup remains the single owner of sidecar stop, shell logging, and dirty-flag removal; forced SIGKILL still correctly remains an interruption. If handler installation itself fails, the shell warns and leaves the marker conservative rather than claiming a clean exit.

Regression coverage:

- Rust unit regression `sigterm_request_is_dispatched_once_to_the_clean_exit_path` verifies that a SIGTERM request is dispatched exactly once through the normal-thread exit action.
- `test/desktop/new23-clean-shutdown.test.ts` checks signal-handler registration, monitor-to-`app.exit(0)` wiring, event-loop cleanup ordering, and that the async handler does not perform exit/logging work.

Local verification (pinned Bun 1.4.2; no local Tauri/Rust build per instruction):

```text
bun test test/desktop -> 718 pass / 0 fail / 11,584 assertions (68 files)
bun run typecheck -> exit 0 (root + desktop)
bun run desktop:sink-lint -> 510 renderer files, 0 violations
bun install --frozen-lockfile -> exit 0
git diff --check -> exit 0
```

The Rust regression test and cross-platform compile are delegated to required CI; no local `cargo`/Tauri build was run. The first CI run on `7e277af` failed at Linux `cargo check` with the user's provided compiler errors: `cannot find value app in this scope` at `app.handle().clone()` and `app.run(...)`. Root cause: the refactored builder chain called `.build(...).expect(...)` without binding its returned `App`.

Correction: bind the built application as `let app = builder...build(...).expect(...)` before installing the SIGTERM monitor and calling `app.run`. Extended the NEW-23 integration regression to assert this binding appears before handler installation, so the old unbound form fails the test. Reverified locally with pinned Bun 1.4.2: desktop directory 718 pass / 0 fail / 11,586 assertions, root+desktop typecheck exit 0, desktop sink lint 510 files / 0 violations, and `git diff --check` exit 0. The Rust/Tauri build remains CI-only.

CI on correction commit `0aa4359` passed `cargo check` but failed `cargo clippy -- -D warnings` (exit 101). The available check annotation names the Clippy step but the signed raw log remains inaccessible from this sandbox, so the precise lint message is not yet confirmed. Follow-up removes two likely warning sources in the new code: it explicitly detaches the signal monitor `JoinHandle` and uses the function-pointer-to-pointer-to-integer cast form recommended for POSIX signal handlers. The Bun integration regression pins both choices. Local verification after this adjustment:

```text
bun test test/desktop -> 718 pass / 0 fail / 11,587 assertions
bun run typecheck -> exit 0 (root + desktop)
git diff --check -> exit 0
```

No local Rust/Tauri build was run. This was the third and final permitted NEW-23 CI-fix attempt.

CI on final NEW-23 commit `21b7798` (`21b7798` is the PR head) completed. Every non-skipped PR check passed, including:

- Quality Gate: https://github.com/ahmadrrrtx/xr/actions/runs/46164408967/job/141039696009
- Cross-Platform gate: https://github.com/ahmadrrrtx/xr/actions/runs/46164409010/job/141042114435
- Supply Chain gate: https://github.com/ahmadrrrtx/xr/actions/runs/46164409262/job/141039283871
- npm Pack Smoke gate: https://github.com/ahmadrrrtx/xr/actions/runs/46164409035/job/141039514764
- Clean-Machine Journey gate: https://github.com/ahmadrrrtx/xr/actions/runs/46164408990/job/141039571757
- Desktop gate (bundles + latest.json + journey): https://github.com/ahmadrrrtx/xr/actions/runs/46164408953/job/141046550371
- Linux `cargo check + clippy`: https://github.com/ahmadrrrtx/xr/actions/runs/46164408953/job/141038704022
- Windows Rust tests: https://github.com/ahmadrrrtx/xr/actions/runs/46164408953/job/141038704028
- Full Linux, Windows, and macOS parity suites passed; all five Linux, Windows x64/ARM64, and macOS x64/ARM64 Tauri bundle jobs passed. `gh pr checks 231 --repo ahmadrrrtx/xr` showed no pending or failing checks at completion.

The public `Real channel installs of the public version` check is still **skipping**, not passing: https://github.com/ahmadrrrtx/xr/actions/runs/46164408958/job/141038649502. Thus NEW-23 CI is green for all executed checks, but public real-channel install evidence remains outstanding and Phase 4 acceptance is not established. The desktop workflow also reports signing/updater provisioning gaps: Apple Developer ID and Windows signing certificates are absent, and no updater public key is configured; the produced macOS build is ad-hoc sealed but not notarized, Windows is unsigned, and updater publication is skipped. These are workflow annotations, not failed checks, and must be addressed or explicitly owner-gated before claiming corresponding release capabilities.

### Phase 2 — NEW-3 npm-mode status failure follow-up

The latest PR #231 Clean-Machine Journey run on code SHA `21b7798` passed the Windows x64 npm journey (`CLI journey — npm on windows-latest`) alongside all other CLI journeys: https://github.com/ahmadrrrtx/xr/actions/runs/46164408990/job/141038649343. The older failure was one `xr status --json` exit 1 immediately after `xr update --yes`; the failed required health check was never captured in its original annotation. The diagnostic enhancement now reports `summary.requiredFailures` and failed-check IDs/details if the status failure recurs; this is diagnostic instrumentation, not a behavior fix. No root cause has been established, and the defect remains **open / not reproduced**, not marked fixed.

Fresh local verification with pinned Bun 1.4.2 (`@oven/bun-linux-x64@1.4.2` installed under `/tmp/xr-bun-1.4.2`):

```text
bun test test/journey/journey.test.ts -> 13 pass / 0 fail / 60 assertions
```

This validates the diagnostic regression test; Linux local testing does not reproduce the historical Windows-only failure. No product behavior change or CI-fix attempt was made for NEW-3.

### Phase 4 prerequisite — public real-channel install dispatch (OWNER-BLOCKED)

The PR-triggered Channel Install workflow runs its structural/Tier 1 checks but intentionally skips `Real channel installs of the public version` on pull requests. I attempted the documented manual dispatch:

```text
gh workflow run channel-install.yml --repo ahmadrrrtx/xr --ref arena/dc530879-xr
```

GitHub returned `HTTP 403: Resource not accessible by integration` for the workflow dispatch endpoint. `gh auth status` confirms the configured GitHub identity, but this integration cannot dispatch the workflow. **OWNER-BLOCKED:** an owner with Actions workflow-dispatch permission must run that command (or dispatch Channel Install Tests from Actions with ref `arena/dc530879-xr`) and provide the run URL/result. This evidence is still required; no public real-channel install is claimed.

### Distribution checkpoint — Preview 6 default install remains unfixed

Fresh pinned-Bun 1.4.2 local gates against current PR source:

```text
bun install --frozen-lockfile -> exit 0
bun run release:check -> pass; development identity 1.2.0-preview.6, install.sh/install.ps1 target public 1.0.0
bun run claim-lint -> pass; no unsupported public claims
bun run channel:check -> pass; 5 stable channel configs target public v1.0.0
```

Live distribution queries on 2026-11-28:

```text
npm view @rrrtx/xr dist-tags --json -> latest=1.0.0, beta=1.2.0-preview.6
npm view @rrrtx/xr@beta version -> 1.2.0-preview.6
GitHub releases -> Latest is v1.1.0; v1.2.0-preview.6 is marked Pre-release
```

`gh release view v1.2.0-preview.6` confirms that the preview release has CLI binaries, SHA256SUMS, source archive, npm tarball, and desktop packages. However, current public defaults still point to v1.0.0 (and GitHub Latest is a v1.1.0 release with no CLI assets, as the Phase 0 record established). Therefore the mission's “working Preview 6 build as default install” acceptance criterion is **not yet met**. Do not move `channels.publicVersion`, npm `latest`, or GitHub Latest in isolation: the claimed channels must be promoted and verified coherently, and the PR’s manual real-channel-install check is owner-blocked by the dispatch 403 above. No distribution setting was changed in this checkpoint.

### Isolated default installer probe (2026-11-28)

Ran the repository's `install.sh` in isolated `HOME=/tmp/xr-phase2-default-install` with `XR_HOME` and `XR_INSTALL_DIR` also confined under that directory:

```text
HOME=/tmp/xr-phase2-default-install XR_HOME=.../.xr XR_INSTALL_DIR=.../.xr-agent bash install.sh --yes --mode=minimal
```

The script selected v1.0.0 (as stamped) and stopped before installation with `Release checksums unavailable — refusing an unverified install. Nothing was installed.` This sandbox has a host allowlist that excludes `release-assets.githubusercontent.com`: `curl -L` to the GitHub release asset receives HTTP 302, then fails TLS to that redirected host (`SSL_ERROR_SYSCALL`). GitHub's release metadata lists `SHA256SUMS` on v1.0.0 and Preview 6, so this local failure is **environment-blocked**, not proof that the public assets are absent. It does confirm the default script resolves to v1.0.0. Clean public installation from release assets must be verified in an allowed CI/owner-run environment; no install success is claimed.

---

# Session: making PR #231 green (2026-12-05)

Branch under test: this session's branch, at base `8d090a28` (main) with PR #231
(`arena/dc530879-xr`, tip `19643941`) merged in as `6c5ce6cd`. The session branch
is fixed, so PR #231's eleven commits (bedrock Nova Micro pricing, unpriced-stop
UX, journey diagnostics, desktop SIGTERM/signal-monitor fixes, Preview 7
evidence) are part of this tree rather than the target of a force-push.

## T1 — recon

`bun install --frozen-lockfile --ignore-scripts` succeeded in all six projects
(root 94 pkgs, desktop 458, cloud 97, tools 164, mobile 470, website 363) on Bun
1.4.2, installed from the `@oven/bun-linux-x64@1.4.2` npm tarball because
`release-assets.githubusercontent.com` is blocked in this sandbox.

`bash scripts/audit-deps.sh . desktop` (the exact command the Truth gate's
`online-dependency-audit` stage runs):

```text
audit-deps: PASS — 35 production packages; 0 non-production findings      (root)
audit-deps: PRODUCTION HIGH in react-router — GHSA-2rq8-3rm6-2w8f
audit-deps: PRODUCTION HIGH in react-router — GHSA-qhgm-jj2j-75wj
audit-deps: FAIL — 2 high/critical production advisories                  (desktop)
```

That reproduces the reported failure locally.

The pinned osv-scanner v2.4.0 binary could **not** be obtained in this sandbox:
`gh release download` and `curl` both fail on `release-assets.githubusercontent.com`
(`EOF` / `SSL_ERROR_SYSCALL`), it is not on npm (404), and `api.osv.dev` is not
reachable either (`000`). OSV evidence therefore comes from CI, and locally from
`bun audit` (same registry advisory database) plus lockfile-graph assertions. It
is recorded here as a sandbox limitation, not as a passing scan.

`bun audit` matrix at recon time (Bun 1.4.2, 2026-12-05):

| project | found | coverage |
|---|---|---|
| root | clean | 100 pkgs |
| desktop | cross-spawn 7.0.6 critical+2 high (eslint); minimatch 11.0.9 low; react-router 7.18.4 2 high | 494 pkgs |
| cloud | clean | 130 pkgs |
| tools | ws 8.22.0 high (puppeteer-core) | 241 pkgs |
| mobile | cross-spawn critical+2 high; glob 11.1.0 2 moderate; minimatch 10.2.6+5.1.9 2 moderate; terser 5.51.2 moderate | 525 pkgs |
| website | cross-spawn critical+2 high; minimatch 10.2.5+3.1.5 2 moderate | 423 pkgs |

Parent tracing was done by reading the lock graph, not `bun pm ls` (which lists
only top-level deps and gives no reverse edges). Result: `cross-spawn` comes from
`eslint` (desktop, website) and `vite-plugin-pwa > workbox-build > glob >
foreground-child` (mobile); `ws` from `puppeteer > puppeteer-core`; `terser` from
`vite` and `@rollup/plugin-terser`; `glob` from `workbox-build@7.4.1` (^11.0.1;
no fixed release in range); `minimatch` from `@eslint/config-array`,
`@typescript-eslint/typescript-estree`, `filelist@1.0.6` (^5.0.1) and eslint 9's
`^3.1.2` chain.

Four more lock graphs are read by the OSV scan but not by bun: `mobile/`,
`website/`, `tools/` and `extensions/vscode/` `package-lock.json`. They carried
the same vulnerable copies and were regenerated with npm in the same pass.

`desktop/src-tauri/Cargo.lock` (602 crates) already carries cookie 0.18.3, zip
9.8.2 and url 2.5.9; bcrypt/snow/curve25519-dalek are absent, so no Rust crate
matched the wave and `Cargo.lock` was not touched.

## T2 — dependency fixes

Production first: `react-router-dom ^7.18.4 -> ^7.18.7` (react-router 7.18.7,
since react-router-dom pins the core to an exact version). Then in-range bumps
only where the parent's range already allowed them (`cross-spawn -> 7.1.2`,
`ws -> 8.23.1`, `terser -> 5.51.4`, `minimatch -> 11.0.10`), and explicit
overrides only where the parent's range contains no fixed release:

```text
mobile       overrides glob 14.0.7 / minimatch 11.0.10 / filelist 2.0.2
website      overrides minimatch 11.0.10  (per-parent brace-expansion pins retired)
vscode       overrides glob 14.0.7 / minimatch 11.0.10
tools        overrides ws 8.23.1
```

`bun.lock` files were regenerated by bun, never hand-edited; the four
`package-lock.json` graphs by npm. Rejected: an earlier `bun update` (bare) that
rewrote 154 manifest ranges and `npm update` that rewrote 671 lines of
`tools/package-lock.json` — both reverted. The `ws` override is what keeps the
npm lock's six-line diff instead of a fourteen-hundred-line churn.

Behaviour checks under the forced majors, all green: mobile `bun run build`
(27 precache entries, so the overridden `globSync` walk really ran), mobile `tsc`,
website `tsc`, website eslint (identical 18 findings before and after — 4
pre-existing `react-hooks` errors), vscode typecheck + 77/77 tests + `.vsix`
packaged.

Clean `bun audit` on all six lock graphs; clean `npm audit` on all four
package-lock graphs except the extension's pre-existing GHSA-xcx6-jx8p-x3h5
(`@azure/msal-node` 5.6.0 under `@vscode/vsce`, already tracked with an expiry in
`extensions/vscode/osv-scanner.toml`).

OSV ignores retired because the findings are now fixed (an unused ignore fails
the scan by design): GHSA-3g3m-2fjr-6pw4 and GHSA-g3hv-75wg-m249 in mobile/,
GHSA-g3hv-75wg-m249 in website/, both ids in extensions/vscode/.
KNOWN_LIMITATIONS row 32 closed rather than renewed.

Fail-before / pass-after, measured both ways:

```text
pre-fix tree:  test/supply-chain/react-router-advisory.test.ts     0 pass 3 fail
               test/supply-chain/dev-toolchain-advisories.test.ts  0 pass 7 fail
this tree:                                                        10 pass 0 fail
```

## T3 — windows-arm64 Bun resolution

Root cause, from the annotations API: `Unable to locate executable file:
C:\Users\<runner>\.bun\bin\bun.exe` on both the bundle and journey legs. No path
was hardcoded in this repo — `oven-sh/setup-bun` has no native arm64 Windows build
and does not leave bun.exe on PATH on `windows-11-arm`. journey.yml and
windows-arm64.yml already solved this; desktop-app.yml had not adopted it.

Fix in both jobs: `if: matrix.runsOn != 'windows-11-arm'` on setup-bun, a
checksum-verified install of `bun-windows-aarch64.zip` from
`bun-v$(cat .bun-version)` onto `$GITHUB_PATH`, and a `Get-Command bun`
diagnostic that fails on a missing binary or `process.arch !== "arm64"` (an
emulated x64 runtime would pass a bare `--version`).

Not weakened: windows-arm64 stays `continue-on-error`, timeouts unchanged (90m
bundle / 45m journey), no inline archive version, `ci:policy` (D4) green.

```text
pre-fix workflow:  test/desktop/windows-arm64-bun-resolution.test.ts  6 fail 4 pass
this tree:                                                           10 pass 0 fail
```

## T4 — a third blocker found while validating

`bun run ci:policy` failed with `quarantine: test/daemon/phase2b.test.ts:
quarantine EXPIRED on 2026-12-01`. Pre-existing on main and masked until now: the
Truth gate aborted at `security:check` before the `CI policy` step ever ran.

Retired rather than renewed, per the entry's own rule (green in 10 consecutive
main runs): 11 consecutive green `test / quarantine` jobs (45599298968,
45462723590, 45084978878, 45072315339, 44928813072, 44922229442, 44914799515,
44911760912, 44906486932, 44902873796, 44898171204) plus 3/3 local runs at 11/11
tests. The renewal path also requires a real issue URL, and this entry carried
the placeholder finding id `XR-LAUNCH-012`.

## Local gate battery

```text
ci:policy OK   release:check OK   channel:check OK   claim-lint OK
placeholder-lint OK   boundaries OK   size-gate OK   baseline:inventory OK
changelog:check OK   platform:parity:check OK   mock-data-lint:source OK
desktop:sink-lint OK   ci-capability-gate OK   api:schema:check OK
client:check OK   api:compat OK   hot-path-lint OK   ownership:check OK
website:marketplace:check OK

bun test test/supply-chain   81 pass 0 fail
bun test test/desktop       728 pass 0 fail      (desktop:coverage floors met)
bun test test/architecture   74 pass 0 fail
bun test test/release       335 pass 0 fail
bun test test/journey        27 pass 0 fail
```

`bun run security:check` stage status on this host: pinned-bun PASS,
release-identity PASS, linux-isolation-effects PASS, behavioral-security PASS,
agent-smoke PASS, **online-dependency-audit PASS** (the reported failure), and
`linux-kernel-isolation BLOCKED` because this sandbox has neither `unshare` nor
`bwrap` — CI runs the "Make the runner capable of real Linux isolation" step,
which is where that stage is satisfied. The overall `NOT READY` verdict is that
one blocked stage, not a test failure.

Sandbox limits that are not code problems: website `next build` cannot reach
Google Fonts (typecheck is clean); osv-scanner and actionlint binaries are
unreachable. All three are CI-verified instead.

## T5 — CI runs (PR #232, from this session branch)

Branch push alone starts nothing: `ci.yml`, `supply-chain.yml` and
`desktop-app.yml` all trigger on `push: [main]` and `pull_request: [main]`, so a
pull request is what makes CI evaluate the work. PR #232 was opened for that
reason; PR #231 itself is not buildable from this session (fixed branch, and its
head `19643941` predates every fix here).

Because the session branch is fixed, this session could not push to
`arena/dc530879-xr`. PR #231's eleven commits were merged in as `6c5ce6cd`, so
its history and authorship are intact and the diff against its tip is only the
fixes below.

### Three fix rounds

| head | run | result | what it proved / found |
|---|---|---|---|
| `69ffc337` | 47490399935 | cancelled by the next push | run 1: `Setup Bun` **skipped** on windows-11-arm and `Install native bun-windows-aarch64` **succeeded**; the new pwsh diagnostic then failed, taking the leg down at its own step |
| `dfca3005` | 47490974094 | **Desktop App fully green** | diagnostic rewritten to bash (matching windows-arm64.yml); **`Windows (arm64) — tauri bundle` success** and **`Desktop journey — windows-arm64 on windows-11-arm` success**, plus all 5 other bundle legs, all 7 other journeys, latest.json, native validation and Desktop gate |
| `f900b043` | 47495244905 | 66 pass / 3 fail | `Truth gate`, `Quality gate`, `Cross-Platform gate`, `Supply Chain gate`, `npm Pack Smoke gate`, `Clean-Machine Journey gate` and Channel Install all pass; one flaked job cascaded |

### Run 2 (`dfca3005`) — the T3 fix, proven

Every desktop job green, including both windows-arm64 legs that the mission
reported as broken:

```text
145592863920  Desktop journey — windows-arm64 on windows-11-arm   => success
145585037315  Windows (arm64) — tauri bundle                      => success
145592863902  Desktop journey — darwin-arm64 on macos-26          => success
145592863949  Desktop journey — darwin-arm64 on macos-15          => success
145592863951  Desktop journey — darwin-x64 on macos-15-intel      => success
145592863953  Desktop journey — linux-x64 on ubuntu-22.04         => success
145592863964  Desktop journey — linux-x64 on ubuntu-24.04         => success
145592863946  Desktop journey — windows-x64 on windows-latest     => success
145585037262  Linux — tauri bundle / 145585037295 Windows / 145585037316 macOS (arm64) / 145585037286 macOS (x64) => success
145593923125  Desktop gate (bundles + latest.json + journey)      => success
```

The macOS legs that had been starved on PR #231 also ran and passed in this
run; no macOS leg needed the one permitted rerun.

### Run 3 (`f900b043`) — 66 pass, 3 fail, one root cause

```text
Rust shell — cargo test on Windows (W-1/W-2 runtime proof)  fail  2m54s
  -> Desktop native validation  fail (aggregate over needs)
  -> Desktop gate               fail (aggregate over needs)
```

`cargo test` on Windows failed in this run only. The same job passed on the
previous commit of this branch (`145583893732`, run 47490974094) and on PR
#231's head (`19643941`) — first occurrence, so this is the one permitted
infra-flake rerun, not a code change.

That rerun was not available to this session: `gh run rerun --failed` returns
`cannot be rerun; its workflow file may be broken`, the per-job rerun API returns
403 `Resource not accessible by integration`, and `gh workflow run` returns 403
on the dispatch endpoint. **Owner action:** re-run the failed jobs of run
47495244905, or push any commit.

Also note the Windows parity failure in run 2's predecessor (`69ffc337`) was a
real, reproducible defect and is fixed in `f900b043`:
`test/perf/render-perf.test.ts` drew a random port from 40000..49999 and hit
`Failed to start server. Is port 49787 in use?`; it now binds `port: 0` and uses
`serve`'s reported `boundPort`, like ten other tests in the repo already do.

## T6 — the two runtime gaps (T5 was green first)

### (a) bin/xr launcher fallback

The Phase 0 signal — `/usr/bin/env: 'bun': No such file or directory` — does not
reproduce on this tree. `bin/xr` (the file npm links) already resolves
`node_modules/@oven/bun-<platform>-<arch>/bin` through `bin/bun-runtime.js`
before consulting PATH, and that was confirmed with a real clean install rather
than a fixture:

```sh
npm pack /home/user/xr                     # rrrtx-xr-1.2.0-preview.6.tgz
npm install ./rrrtx-xr-*.tgz               # PATH deliberately has NO bun
./node_modules/.bin/xr --version  ->  v1.2.0-preview.6 (Preview 6)
```

So the reported failure belongs to the **published** package (npm `latest` is
still 1.0.0) and is closed by republishing, which is owner-gated.

The exception was `bin/xr.cjs`, documented for direct invocation in
`docs/perf/OPERATOR.md` and still PATH-only. On that same clean install it did
reproduce the failure:

```
./node_modules/@rrrtx/xr/bin/xr.cjs --version
-> /usr/bin/env: 'bun': No such file or directory
```

It now imports the same resolver as `bin/xr` instead of reimplementing it, so
the two cannot drift apart again. Re-verified on the same install with no bun on
PATH: exit 0, prints the release identity.

Regression: `test/cli/legacy-launcher-runtime.test.ts` (4 tests, driven through
Node in a fixture install with an empty PATH) — **0 pass / 4 fail** on the old
launcher, **4 pass / 0 fail** on this one. `test/cli` is 267 pass / 0 fail.

### (b) Voice Phase-4 failure injection

Test-only; no defect surfaced, so no `src/` change. `test/voice/download-resilience`
already pinned the downloader internals, but nothing asserted what B1/B2/B19
promise to a user — that a failed model download leaves the daemon alive and the
status honest. `test/voice/download-failure-injection.test.ts` adds that layer
against a local `Bun.serve` fixture and an injected fetch:

| injected fault | asserted |
|---|---|
| HTTP 404 | `error` with the real cause, never `done`, percent < 100 |
| stalled connection | watchdog ends the attempt; does not hang to the deadline |
| sha256 mismatch | 100% transferred but status `error`, never `done` |
| honest payload | `done` at 100% — proves the fixture is not vacuous |
| `POST /api/voice/session {start}` | typed 409 `stt-model-missing` + first-run plan, never 500 |
| `GET /api/voice/status` | still answers, `loaded: false`, pending bytes listed |
| after the failure | the route table behaves identically — not wedged |

7 tests, 0 fail. `test/voice` + `test/voice.test.ts` + `test/cli` = 387 pass /
0 fail, typecheck clean.

An earlier draft of this suite used the wrong seam (`VoiceDownloads.start`, which
is the *bundle* downloader, not `VoiceDownloader.download(entry, onProgress,
fetchFn)`); it failed 4/6 and was rewritten against the real API rather than
adjusted until green.

## Final state — head `54886d53`, run 47500817818 / 47500817804 / 47500817770 / 47500817849 / 47500817806 / 47500817787 / 47500817808

```text
83 pass — 1 skipping (Real channel installs of the public version, skipped on PRs by design)
0 fail
```

Required aggregates, all green:

| aggregate | job |
|---|---|
| Quality Gate | 145615488436 |
| Cross-Platform gate | 145617193326 |
| Supply Chain gate | 145614638842 |
| npm Pack Smoke gate | 145614955513 |
| Desktop gate (bundles + latest.json + journey) | 145621718215 |
| Clean-Machine Journey gate | 145614973084 |
| Channel Install Tests (`channel-install.yml` run 47500817808) | success |

The three originally-reported failures, on this head:

```text
Truth gate (release:check + claim-lint)                 pass  1m42s   job 145614198586
Vulnerability scan (osv-scanner + bun audit)            pass  28s     job 145614198294
Desktop journey — windows-arm64 on windows-11-arm       pass  1m40s   job 145620380937
Windows (arm64) — tauri bundle                          pass  17m13s   job 145615655681
```

The macOS legs that had been starved on PR #231 (`darwin-arm64` on macos-15 and
macos-26, and macOS-homebrew in Channel Install) ran and passed in these runs;
no rerun was needed and no leg was dropped.

Two later reds were mine and are fixed and re-verified: the Windows parity
random-port collision (`f900b043`) and the legacy-launcher fixture that assumed
a POSIX stand-in runtime on Windows (`54886d53`).

Local battery on the same tree: all 19 gate scripts green, `bun audit` clean on
six lock graphs, `npm audit` clean on four package-lock graphs (one pre-existing
dated exception in the extension), `bun test` green across supply-chain (81),
desktop (728), architecture (74), release (335), journey (27), cli (267) and
voice (125). `bun run typecheck` clean.

Sandbox-only limits, each CI-verified instead: osv-scanner and actionlint
binaries unreachable; `unshare`/`bwrap` absent (isolation stage BLOCKED, not
failing); website `next build` cannot reach Google Fonts.

---

# Preview 7 release-prep (branch `arena/551308fd-xr`, from `c0f9376`)

Mission: prepare **1.2.0-preview.7 / "XR Preview 7"** for owner promotion. This lane
prepares; the owner merges, tags and promotes. Nothing in this section merges, tags,
dispatches a workflow, publishes to npm or touches npm settings.

## T0 — Recon (no new red, nothing to fix)

Verified on `main` at `c0f9376c` (merge of PR #232):

| Aggregate | Result |
|---|---|
| Quality Gate | ✓ |
| Cross-Platform gate | ✓ |
| Supply Chain gate | ✓ |
| npm Pack Smoke gate | ✓ |
| Clean-Machine Journey gate | ✓ |
| Desktop gate | ✓ (run 47508548319, all bundle jobs + `Desktop journey — windows-arm64 on windows-11-arm`) |

`Real-Device Matrix` (47512124099) is red and **non-gating**, pre-existing.

Dependency audits, run after `bun install --frozen-lockfile --ignore-scripts` in root
(94 pkgs) and `desktop` (458 pkgs):

```
$ bash scripts/audit-deps.sh . desktop
PASS  .        35 prod packages, 0 findings
PASS  desktop 286 prod packages, 0 findings

$ bun audit   # in . desktop cloud tools mobile website
No vulnerabilities found   (each of the six lock graphs)

$ npm audit   # mobile, website, tools
0 vulnerabilities
```

`extensions/vscode` shows 2 high `@azure/msal-node` findings under `npm audit`; this is the
pre-existing, dated, dev-only exception already tracked in `extensions/vscode/osv-scanner.toml`
(expiry 2027-01-31). Unchanged by this release.

**Honest gap:** the pinned `osv-scanner` v2.4.0 binary could not be obtained in this sandbox.
`curl` against the GitHub release asset and `gh release download` both end in `EOF` on
`release-assets.githubusercontent.com`, and the tool is not on npm or PyPI. The OSV scan is
therefore **unrun here**, and coverage rests on `bun audit` (six lock graphs) plus `npm audit`
(four package-lock graphs) plus the CI Supply Chain gate, which does run it.

T1 (fix new reds) therefore did not apply: nothing new was red.

## T2 — Launcher: already fixed at HEAD, no code change

`bin/xr` resolves the pinned runtime from the package's own `node_modules`
(`locateBundledRuntime(ROOT)`) *before* consulting `PATH`, and both lock-in tests exist:
`test/cli/npm-runtime-launcher.test.ts` and `test/cli/legacy-launcher-runtime.test.ts`.
The fix landed in `3046cebe`. Re-proved end to end rather than trusted:

```
$ npm pack                       # from the repo root
$ cd /tmp/t2check && npm i <tarball>          # PATH stripped of bun
$ ./node_modules/.bin/xr --version
v1.2.0-preview.6 (Preview 6)                  # resolves the bundled runtime, no PATH bun
```

That output says `preview.6` because the pack was taken before restamping. No launcher code
was touched in this lane.

## T3 — Release prep

### T3a Identity

`release.manifest.json`: `identity.version` → `1.2.0-preview.7`, `identity.name` →
"Preview 7", description updated. Unchanged on purpose: `stability` `public-beta`,
`channels.publicVersion` `1.0.0`, all four `withdrawnTags`. Preview 7 is a pre-release lane
release — it must not move npm `latest` or GitHub Latest.

### T3b Stamp and regenerate

```
$ bun run release:stamp
10 surfaces at 1.2.0-preview.7
  package.json, src/core/version.ts, website/src/lib/site.ts, README.md,
  desktop/src-tauri/tauri.conf.json, desktop/src-tauri/Cargo.toml,
  desktop/package.json, desktop/src-tauri/Cargo.lock
  install.sh, install.ps1 — already in sync
$ bun run channel:sync
homebrew, winget (1.0.0), scoop — versions stay 1.0.0
$ bun run api:schema:generate
openapi.json — 303 operations, only the info.version line changed
$ bun run client:generate
daemon-client.generated.ts — no drift
$ bun run size-gate --stamp-docs
docs already in sync with ceiling 177,000 LOC
$ bun run release:check
all 10 surfaces in sync at 1.2.0-preview.7
```

### T3c The Preview 7 page

New `docs/release/1.2.0-preview.7/known-limitations.md`, following the Preview 6 pattern,
stating what actually shipped:

- **NEW-25** — the 2026-12-01..04 advisory wave, fixed rather than excused: 13 advisories,
  `react-router-dom` 7.18.4 → 7.18.7 first because it is a production dependency of the
  desktop renderer, then `cross-spawn` 7.1.2 / `ws` 8.23.1 / `terser` 5.51.4 /
  `minimatch` 11.0.10 on the dev toolchains, explicit `overrides` for the three build-only
  graphs whose parents pin unfixable ranges, and the four OSV ignores those fixes made
  obsolete retired. No ignore added, none extended.
- **NEW-26** — the `windows-11-arm` desktop legs install the native `bun-windows-aarch64`
  release checksum-verified and prove it is genuinely arm64 before use.
- **NEW-27** — the npm launcher resolves the bundled runtime instead of the Bun on `PATH`.
- **NEW-23 closed** — Unix SIGTERM now shuts the desktop shell down deliberately; logging out
  no longer reads as a crash on next launch. The page says plainly that this is Unix-only and
  Windows logoff is unverified.
- **NEW-2 closed** — Bedrock's default is Nova Micro at the official AWS rate, so the preset
  works without an operator-declared rate; Hugging Face is the one preset that still needs one,
  and the unpriced stop now names the `providerEngine.providerCapabilities…` path on both the
  dashboard and the desktop app.

The page states plainly, as Preview 6 did: installers are unsigned on Windows and ad-hoc
sealed on macOS (owner policy), the updater is not provisioned yet, and npm publication
happens through OIDC at owner promotion — it now also records that Preview 7's promotion is
the **first real run** of the npm publish fix (NEW-21).

### T3d Closing entries: only where a test proves the fix

Two entries were eligible and both were checked by running the test before touching prose:

```
$ bun test test/providers/bedrock-nova.test.ts
3 pass / 0 fail     # Nova InvokeModel payloads, tool-use + usage parsing, end_turn-only completion

$ bun test test/desktop/new23-clean-shutdown.test.ts
2 pass / 0 fail     # Unix handler installed; monitor requests Tauri exit before the loop runs
```

`src/providers/presets.ts:470` confirms `defaultModel: "nova-micro"` and
`src/providers/native/bedrock.ts:63` maps it to `us.amazon.nova-micro-v1:0`.
`HARDENING_LOG.md`'s NEW-2 entry is rewritten from "(open)" to the closure record, keeping
the narrower still-true caveat: current Claude models remain reachable only through
inference profiles, which the adapter does not address. That is not a NEW-2 reopen.

Deliberately **left open**: register rows 31 and 32, and the 2026-12-31 glib / proc-macro
`ignoreUntil` expiries in `desktop/src-tauri/osv-scanner.toml`. No expiry was silently
extended and no ignore was added.

### T3e Test baseline, refreshed with a real measurement

This is the first preview since Preview 1 whose baseline is a genuine number rather than a
carried-forward one. The run is the root lane, whole suite in one process, exactly what
`docs/release/TEST-BASELINE.json` records:

```
$ bun test                      # bun 1.4.2, Linux x64
Ran 6004 tests across 592 files. [243.95s]
 5934 pass
 70 skip
 0 fail
 40122 expect() calls
```

`docs/release/TEST-BASELINE.json` written from that output (`commit` `c0f9376c`, `measuredAt`
2026-12-05), and the README gates table moved with it to **5,934 pass / 70 skip / 0 fail across
592 files**, because `claim-lint` fails when the two disagree. `bun run claim-lint` is green on
the new numbers. The 70 skips are the sandbox-boundary suites (`unshare`/`bwrap` and native
sandbox smoke) that skip rather than pass on a host without those mechanisms — they are listed,
never counted as passes.

**One failure had to be understood before it could be dismissed.** The first full run reported
`1 fail`: `test/environment/service.test.ts` → *"never-execute-risky refuses sensitive actions
from voice with a spoken refusal"*, expecting `denied` and receiving `blocked`. It is worth
recording how that was settled, because "it's flaky" would have been wrong in both directions.

- Fails alone (`bun test test/environment/service.test.ts` → 22 pass / 0 fail, so: passes alone).
- Fails when the whole `test/environment/` directory runs in one process; every other file in
  that directory passes on its own.
- Bisected to a pair: `service.test.ts` + `capabilities.test.ts` in one process fails,
  regardless of file order. Nothing else in the directory reproduces it.
- Root cause: `src/control/adapter.ts` holds a process-global capability cache
  (`capsCache`, `CAPS_TTL_MS = 30_000`). `service.ts`'s `capabilityBlock()` → `desktopProvider.
  applicationSupportFor()` reads the **sync** `detectCapabilities()`, whose Linux branch is
  deliberately optimistic (`launcher: true`) until an async probe runs. `capabilities.test.ts`
  runs `probePlaywright()`/`detectEnvironmentCapabilities()`, i.e. the async probe, which pins the
  cache to the honest value. In this sandbox that honest value is `launcher: false` — there is no
  `xdg-open` or `gtk-launch` here — so the capability gate legitimately answers `blocked` before
  the voice gate is ever consulted.
- Proof that the code is right and only the host is wrong: with a stub `xdg-open` on `PATH`,
  the entire directory is `146 pass / 0 fail`. GitHub's Linux runners ship `xdg-open`, which is
  why CI never sees this.
- Also confirmed **not mine**: `git diff origin/main -- test/environment/ src/platform/environment/
  src/control/` is empty. This is the same behaviour HARDENING_LOG.md already logged as NEW-4 in
  an earlier phase ("blocked vs denied when the whole test/environment directory runs in one Bun
  process"), so it is recorded here as a **pre-existing, host-dependent, non-blocking** artifact —
  no code was changed for it, and it is not a Preview 7 regression.

The CI-shaped run below was therefore taken with a stub launcher on `PATH`, which is the honest
equivalent of a GitHub Linux runner.

## T4 — Verify

```
$ bun run ci
… CI_EXIT=0
 5934 pass
 70 skip
 0 fail
Ran 6004 tests across 592 files. [243.89s]
```

Every gate in the chain passed, in order:

| Gate | Result |
|---|---|
| `typecheck` (`tsc --noEmit` + `desktop/tsconfig.json`) | ✓ |
| `bun test` | 5934 / 70 / 0 |
| `release:check` | all 10 surfaces in sync at `1.2.0-preview.7` (Preview 7) |
| `channel:check` | 5 channel stable configs in sync at public v1.0.0; development identity `1.2.0-preview.7` |
| `claim-lint` | ✓ no unsupported claims · 20 evidenced claims · numbers and links single-sourced |
| `placeholder-lint` / `mock-data-lint:source` / `desktop:sink-lint` | ✓ (no raw HTML/eval sinks in the renderer) |
| `platform:parity:check` | 591 test files · linux 591 · darwin 591 · win32 575 |
| `changelog:check` | entry for `1.2.0-preview.7` present (389 commits since root) |
| `baseline:inventory` / `ci-capability-gate` | ✓ |
| `api:schema:check` / `client:check` / `api:compat` | ✓ |
| `boundaries` | ✓ |
| `size-gate` | tree **176,761 LOC of 177,000** (99.9%) — under the ceiling, no waiver raised |
| `hot-path-lint` / `ownership:check` | ✓ `docs/OWNERSHIP.md` in sync · 252 areas owned |
| `website:marketplace:check` | 67 real items (65 skills, 2 plugins) |

The tree ceiling is untouched at 177,000 and no waived giant grew. All changes in this lane are
docs plus stamp output; no production code is modified by it:

```
$ git diff --name-only origin/main
CHANGELOG.md, HARDENING_LOG.md, README.md, WORKING_PREVIEW_LOG.md,
desktop/package.json, desktop/src-tauri/{Cargo.lock,Cargo.toml,tauri.conf.json},
docs/api/openapi.json, docs/release/TEST-BASELINE.json, package.json,
packaging/{homebrew/xr.rb,scoop/xr.json,winget/.../1.0.0/*.locale.en-US.yaml},
release.manifest.json, src/core/version.ts, website/src/lib/site.ts
+ new: docs/release/1.2.0-preview.7/known-limitations.md
```

`release.manifest.json` changed exactly three lines (version, codename, description). An earlier
edit of mine had un-escaped unrelated `\u2014`-style sequences across the file; it was re-encoded
to the file's original `ensure_ascii` form so the release diff stays three lines instead of forty.

### One deliberate omission: no `INVENTORY.md` / `inventory.json` in the preview.7 dir

`bun run baseline:inventory` writes `docs/release/<manifest version>/INVENTORY.md` and
`inventory.json`, and because the manifest now says `1.2.0-preview.7` it emits them into the new
directory. Both were generated and then **deliberately not committed**:

- Only the early line dirs carry them (`1.0.0`, `1.1.0`, plus frozen `3.1.6`/`7.0.1`). No preview
  dir from `1.1.1-rc.1` onward has either file, including previews 1 through 6, which is the
  contemporary pattern this lane follows.
- The generated pair is ~5,500 lines of source-file listings. Putting it in the release diff would
  add that to a PR whose real content is a version stamp and a limitations page, for no reader.
- Nothing gates on their presence: `size-gate` reports the tree at **176,761 LOC either way**
  (the script excludes generated inventory content from the count) and `claim-lint` passes both
  ways. CI regenerates them into its own working tree; they are not committed, so
  `assert-clean-tree.sh` is unaffected.

Recorded here rather than silently dropped: the run was executed, the output existed, and the
decision not to track it is the same decision previews 1–6 made.

### T3f Changelog

Run last, after every other doc change, so the cited hashes are final:

```
$ bun run changelog:generate
[changelog] wrote 1.2.0-preview.7 (389 commits since root) → CHANGELOG.md
$ bun run changelog:check
[changelog] ok — entry for 1.2.0-preview.7 present (389 commits since root)
```

All **389** hashes cited in the new section resolve to real commits on this tree
(checked by `git cat-file -e <hash>^{commit}` for every one, zero unresolved).

## T4 (continued) — CI on the PR head

PR **[#233](https://github.com/ahmadrrrtx/xr/pull/233)**, head `9d11301b`, base `main`. All six
required aggregates green, no rerun needed and nothing flaked:

| Aggregate | Result | Run |
|---|---|---|
| Quality Gate | ✓ (`Truth gate (release:check + claim-lint)`, `Performance`, `Profile gate`, `Mutation gate (T8)`, `Architecture (boundaries + size gate)`) | [47526783230](https://github.com/ahmadrrrtx/xr/actions/runs/47526783230) |
| Cross-Platform gate | ✓ | [47526783219](https://github.com/ahmadrrrtx/xr/actions/runs/47526783219) |
| Supply Chain gate | ✓ | [47526783201](https://github.com/ahmadrrrtx/xr/actions/runs/47526783201) |
| npm Pack Smoke gate | ✓ | [47526783244](https://github.com/ahmadrrrtx/xr/actions/runs/47526783244) |
| Clean-Machine Journey gate | ✓ | [47526783193](https://github.com/ahmadrrrtx/xr/actions/runs/47526783193) |
| Desktop gate | ✓ | [47526783281](https://github.com/ahmadrrrtx/xr/actions/runs/47526783281) |

Channel Install Tests [47526783233](https://github.com/ahmadrrrtx/xr/actions/runs/47526783233) is
green, with **"Real channel installs of the public version" skipped by design on a PR** (it only
runs on `main`/tags). Its other jobs passed: `.deb` build + real `dpkg` install + smoke + remove,
the `windows-arm64` canonical cross-compile fan-in, and the Winget/Scoop and Homebrew stamped-channel
checks.

**No macOS starvation this run**: all four Darwin legs ran on real runners and passed —
`darwin-arm64` on `macos-15` and `macos-26`, `darwin-x64` on `macos-15-intel` — plus
`Desktop journey — windows-arm64 on windows-11-arm`, which is the NEW-26 fix proving itself on CI.

`gh pr view 233`: `OPEN`, `MERGEABLE`, merge state `CLEAN`.

PR: https://github.com/ahmadrrrtx/xr/pull/233 — awaiting owner merge. Per the mission brief this
lane stops here.
