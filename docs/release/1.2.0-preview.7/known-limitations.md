# XR Preview 7 — known limitations

Version `1.2.0-preview.7` · public beta · called **XR Preview 7** everywhere a person reads it.

Preview 7 continues the `1.2.0-preview` line; the [Preview 1 page](../1.2.0-preview.1/known-limitations.md)
explains why that line is not 0.x. Like Previews 4, 5 and 6 it is a stabilization release: it fixes
defects and security findings, each with a regression test, and adds no features.

It is Preview 6 plus four changes:

- **The 2026-12-01..04 advisory wave, fixed rather than excused** (NEW-25). Thirteen advisories landed
  against packages already in the lock graphs — including two HIGH in `react-router`, which is a real
  production dependency of the desktop renderer, and a CRITICAL Windows command injection in
  `cross-spawn`. Every one had a fix, so no OSV ignore was added and none was extended. Production was
  fixed first (`react-router-dom` 7.18.4 → 7.18.7); the dev-only toolchains followed
  (`cross-spawn` 7.1.2, `ws` 8.23.1, `terser` 5.51.4, `minimatch` 11.0.10), and three build-only
  graphs needed explicit `overrides` because their parents pin ranges with no fixed release. The four
  OSV ignores those fixes made obsolete were retired. `bun audit` is clean on all six lock graphs.
- **The Windows ARM64 desktop legs resolve Bun again** (NEW-26). The bundle and journey jobs on
  `windows-11-arm` failed at their first Bun call with `Unable to locate executable file:
  C:\Users\<runner>\.bun\bin\bun.exe`. `oven-sh/setup-bun` has no native arm64 Windows build and
  leaves nothing on PATH there; the legs now install the native `bun-windows-aarch64` release
  checksum-verified and prove the resolved runtime is genuinely arm64 before using it.
- **The npm launcher resolves the bundled runtime instead of the Bun on `PATH`** (NEW-27). A clean
  `npm install` with no Bun installed used to die with `/usr/bin/env: 'bun': No such file or directory`
  even though the `@oven/bun-*` platform packages ship as optional dependencies. `bin/xr` now resolves
  the pinned runtime from the package's own `node_modules` first; the legacy `bin/xr.cjs` shares that
  resolver instead of re-implementing it.
- **NEW-23 is closed: the desktop app quits cleanly on a system shutdown signal.** On Unix, SIGTERM now
  shuts the shell down deliberately instead of looking like a crash on next launch; the earlier note
  that logging out counted as a crash is retired on Linux and macOS.
- **Bedrock Nova Micro is the AWS default again, and is priced** (NEW-2). The Bedrock default had pointed
  at a retired Claude id; it now maps to Nova Micro with the official AWS rate, so the preset is usable
  without an operator-declared rate. Unpriced stops are also actionable on every surface now: the
  dashboard and desktop both show which model is unpriced and the exact
  `providerEngine.providerCapabilities...` path to price it, instead of a dead end.

This page lists what does **not** work in Preview 7. The authoritative register with owners,
expiry dates and evidence links is
[`docs/security/KNOWN_LIMITATIONS.md`](../../security/KNOWN_LIMITATIONS.md).

## Distribution

- **GitHub pre-release only, and only after owner promotion.** The `v1.2.0-preview.7` tag builds the
  release, signs its checksums with cosign (keyless) and verifies it as a private draft; the desktop
  workflow attaches its installers to the same draft. It becomes a public GitHub pre-release only when
  the owner promotes it. Promotion also publishes the npm package under the `beta` dist-tag
  (`npm install @rrrtx/xr@beta`) and the Docker image as `ghcr.io/ahmadrrrtx/xr:1.2.0-preview.7` and `:beta`.
  It never moves a `latest` tag: `npm install @rrrtx/xr`, Homebrew, WinGet, Scoop and the bootstrap
  installers keep installing `1.0.0`, and the npm registry still carries the retired `3.x` versions.
- **Preview 7's promotion is the first real test of the npm publish fix (NEW-21).** The npm step was
  reworked to use a separate prefix with a version guard, but that change has never run on a real tag:
  Previews 4 and 5 failed at the supply-chain gate before reaching npm, and Preview 6's npm step is what
  NEW-21 recorded. If the promotion's npm job fails, the GitHub pre-release and Docker image still
  publish — only the `beta` dist-tag would lag.
- **Desktop installers are unsigned.** There is no code-signing certificate (owner decision: no budget
  for one). Check a download against the cosign-signed `DESKTOP-SHA256SUMS` first; the commands are in
  [`DESKTOP_SIGNING.md`](../DESKTOP_SIGNING.md) ("Installing an unsigned preview"). The cosign
  signature on the checksums is not an OS code signature.
  - **Windows:** SmartScreen shows "Windows protected your PC" and "Unknown publisher". Click
    **More info**, then **Run anyway**.
  - **macOS:** the app is ad-hoc sealed, not notarized. On macOS 15 and later, open it once, then go to
    System Settings → Privacy & Security and click **Open Anyway**. On macOS 14 and earlier,
    Control-click the app and choose **Open**. In Terminal, after the checksum matched:
    `xattr -dr com.apple.quarantine /Applications/XR.app`.
  - **Linux:** packages are never OS-signed; the checksum and its cosign signature are the check.
- **On Debian and Ubuntu, the CLI and desktop `.deb` packages replace each other.** Both use the package
  name `xr` (the desktop bundler derives it from the product name "XR"), so installing one removes the other
  (NEW-20). To have both, install the desktop app from its `.deb`, `.rpm` or AppImage and the CLI as the
  standalone binary (`xr-linux-x64` or `xr-linux-arm64`).
- **No automatic upgrade from 1.0.0.** The updater never moves anyone down a version, and Preview 7
  is a pre-release, so installing it is a deliberate choice. Back up `~/.xr` first.
- **The live check of the public channels is red.** `bun run channel:live` fails because the retired
  npm versions 3.0.0, 3.0.1, 3.0.2, 3.0.3 and 3.1.5 carry deprecation messages that point to `@beta`
  instead of `@latest`. Correcting them needs the package owner's npm credentials
  (`bun run npm:ghosts -- --print-commands` prints the commands).

## Desktop: quitting and crash recovery

- **Closing the window keeps XR running in the tray.** To quit, use **Quit XR** in the tray menu.
- **Fixed in Preview 7 (NEW-23): logging out no longer looks like a crash on Linux and macOS.** The shell now
  handles SIGTERM, records a clean shutdown and exits deliberately, so the next launch does not offer the
  recovery screen for a session that ended normally. The recovery screen itself is unchanged and still appears
  after a genuine crash: choose **Resume where I left off**, or **Start without the engine** for that one launch;
  **Start engine** in the banner (or Settings → Diagnostics → **Restart**) brings the engine back at any time.
- **Windows shutdown-signal handling is still not covered.** The SIGTERM fix is Unix-only; a Windows logoff
  with XR in the tray has not been verified on real hardware.

## Desktop uninstall data

Preview 7 is intended to remove the installed desktop binaries and registration on uninstall
while preserving the desktop engine home (`~/.xr-desktop`, or `XR_DESKTOP_HOME` when set).
The Windows installer workflow tests this with an isolated sentinel; this does not assert that
OS-managed settings or keychain credentials are deleted or preserved. Current installer
lifecycle evidence remains pending until a matching build runs successfully.

## Agent command execution

- **Windows and macOS: sandbox only for agent shell.** The canonical shell requires a wired isolated
  execution backend; the compatibility host fallback is blocked even if hardened mode is off. Docker/
  Podman availability is not by itself proof that a particular command is isolated. macOS Seatbelt is
  experimental; Windows AppContainer is disabled pending per-execution SID/ACL lifecycle verification.
- **Computer control is unavailable on Windows and macOS.** Direct OS automation, screenshot capture
  and system-control tools are not wired to an isolated backend and refuse rather than execute with
  host authority. Linux behavior is unchanged; this is not a claim that every other possible
  subprocess is sandboxed.
- **Windows command execution is Experimental** unless the Windows-runner evidence in the readiness
  report says otherwise.
- **Linux** uses the kernel namespace sandbox (`unshare`). Where `bwrap` is absent, the
  bwrap-based tests skip rather than pass; skips are listed, never counted as passes.

## Models and providers

- **One hosted preset still ships without a price fact: Hugging Face.** XR refuses to run a model it
  cannot price (unpriced is never free) and stops with its own `unpriced` state, never as a budget stop.
  **AWS Bedrock is priced again as of Preview 7** (NEW-2): its default is Nova Micro with the official
  AWS rate, so the preset works out of the box. Hugging Face still has no single price because the
  router bills each routed provider's own rate, so it needs an operator-declared rate under
  `providerEngine.providerCapabilities.<provider>.models.<model>.cost`. The refusal and the
  unpriced-stop surfaces name that path, and as of Preview 7 the dashboard and the desktop app show it
  directly instead of leaving a dead end. Other Bedrock models — current Claude models in particular —
  remain reachable only through inference profiles, which the Bedrock adapter does not address yet.
  See `docs/budget-semantics.md`.
- **A shell-exported API key is not used by default.** The secret broker ignores ambient
  `process.env`; use `xr onboarding`, or set `XR_SECRETS_ENV_COMPAT=1` to opt into shell-profile
  keys (with a boot warning).
- **Live provider quality is only lightly verified.** Preview 1 included one real provider run
  (Groq) as part of its release checks; Preview 7 adds none. That is a smoke test, not a quality claim.

## Updates on Windows

- **One npm update failure on Windows is not explained yet.** In one CI journey on a windows-latest
  runner, `xr status --json` exited 1 right after `xr update --yes` on an npm install. It has not
  recurred in later runs, and its cause is unknown (logged as NEW-3, npm mode, in the hardening log).

## Platforms

Linux x64 and Windows x64 are the targets; macOS is best-effort. Per-platform tiers are in
[`docs/release/SUPPORT_MATRIX.md`](../SUPPORT_MATRIX.md).

## MicroVM isolation

Firecracker and Kata are **detection hooks only**. Orchestration is not implemented; when a backend
is absent the policy fails closed. No page of this release may present them as working.

## Not verified in this release

Recorded as NOT RUN rather than assumed:

- Windows installer install/uninstall, tray behaviour and global hotkeys on a real Windows machine.
- macOS native run on a real Mac, including the Gatekeeper "Open Anyway" path for the ad-hoc sealed app.
- Voice input with a real microphone.
- Computer-control and vision agent on Windows.
- Any performance or quality comparison against another agent on the same task and model.
- Any run on physical hardware: the desktop and CLI journeys of this release ran on CI runners only.

The readiness report states, per item, what was verified, with which command, and what was not.

## Code health (recorded, deliberately not changed)

- **`src/state/workspace-store.ts` is 2,518 lines** (its size waiver allows 2,550). It is the largest
  module in the tree, and it owns the audit chain, the workspace database and the migration path.
  The stabilization pass kept it from growing rather than refactoring it.

## Chat history

- **No archived-chats list.** Archiving a conversation would hide it with no way back — both
  session queries filter `archived = 0`, and an archived list needs a Rust query change — so the
  Archive action and its "coming soon" button stay withdrawn. Deleting a session remains available
  and asks first.
