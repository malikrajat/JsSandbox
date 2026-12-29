# Changelog

All notable changes to JsSandbox are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- **Lab-call instrumentation no longer hijacks user functions** — `test()`,
  `it()` and `bench()` calls now respect local bindings (functions, variables,
  parameters, destructuring, imports, catch/loop bindings, nested scopes) and
  only rewrite calls that resolve to the built-in lab harness.
- **Backup import is safe by default** — AI endpoint/model config, `npmPath`,
  `.npmrc` and the custom update feed from an imported backup are skipped unless
  the user explicitly opts in with a warning; when skipped, this machine's
  existing AI endpoint and sensitive settings are preserved.
- **AI transport hardening** — AI base URLs must use HTTPS except for loopback
  HTTP servers, and AI requests use a no-redirect client so credentials such as
  Anthropic's `x-api-key` are never forwarded to a redirect target.
- **Run-history output race** — batched console entries are now flushed before
  `done`/`error` state transitions, so recorded runs and regression pins always
  capture the final output (verified by the `proof-wave` E2E check).
- **Formatting and CI E2E gate** — added `.prettierrc.json`/`.prettierignore`,
  `npm run format`/`format:check` (included in `npm run lint` and CI),
  normalized source/tests/scripts/workflows, raised the E2E harness startup
  timeout floor to 60 seconds, and wired 12 core Windows E2E checks into CI
  after the smoke build.
- **Bounded console output** — the Rust runner, browser preview and renderer cap
  per-run output (5,000 entries / about 2,000,000 characters) with one
  truncation warning, and the renderer batches incoming entries into 16 ms
  flushes so runaway logging cannot freeze the UI.
- **Safe file and secret persistence** — saves are atomic, the 5 MB size check
  uses UTF-8 bytes, `secrets.json` temp files are created with `0600` on Unix,
  and a corrupt secrets file is reported instead of being overwritten. The run
  cache moved to the private per-user app cache directory with `0700` Unix
  permissions.
- **Process-tree cleanup and UTF-8 streaming** — cancelling/timing out/idling a
  run terminates its child process tree (Windows Job Object, Unix process
  group), and raw stdout/stderr chunks decode UTF-8 incrementally without
  corrupting multibyte characters split across reads.
- **Release hardening** — devtools are debug-only (and the `devtools` Cargo
  feature is no longer enabled in release), the Vite dev-server navigation
  allowance is debug-only, the theme bootstrap is an external script, and
  production builds emit the strict CSP in the HTML meta tag as well as the
  Tauri header.
- **Type declaration path containment** — package names and `types`/`exports`
  targets that escape the package root (including `..` segments, backslashes,
  absolute paths and escaping `/// <reference path>` links) are rejected before
  filesystem access; package specifiers are validated against a strict name
  shape.
- **Imported capsule run validation** — capsule `.run.entries` and
  `.run.timeline` are validated, normalized (kinds, ids, line numbers, finite
  timings), stripped of unknown nested inspect data and capped at 500 entries /
  timeline rows and 2,000,000 characters.
- **Snippet environment hardening** — `sanitize_env` now blocks runtime,
  loader and TLS/CA override variables (`NODE_PATH`,
  `NODE_EXTRA_CA_CERTS`, `LD_PRELOAD`/`LD_LIBRARY_PATH`, `DYLD_*`,
  `SSL_CERT_*`, CA bundle overrides, git TLS overrides and any `JSSANDBOX_*`
  internal name) case-insensitively.
- **Cleanup** — removed the never-emitted `exit` run event and its handlers,
  unused snapshot/recent-file hook helpers, and the stale `3.0.0` export
  filename fallback. Added `docs/RELEASE.md` with release, signing, SBOM and
  platform-validation checklists.
- **Removed unmaintained `chrono`** — update timestamp formatting now uses
  small standard-library helpers; the Rust dependency and its audit allowlist
  entry were removed (only the Linux keyring transitive advisories remain
  allowlisted).

### Security

- **Explicit app-command ACL** — `src-tauri/build.rs` declares the 24 Rust
  commands through Tauri's app manifest, generating `allow-*` permissions; the
  main-window capability grants exactly those commands. Added a security test
  asserting the registered command list, build manifest and capability stay in
  sync.
- **Release automation** — added `npm run sbom` (`scripts/generate-sbom.mjs`)
  producing CycloneDX npm SBOM + `cargo metadata` + tool manifest files, and a
  `v*`-tag release workflow that builds Windows/Linux/macOS installers, uploads
  artifacts with SBOMs, generates `SHA256SUMS` and publishes the GitHub
  release (signing/notarization steps remain documented in `docs/RELEASE.md`).
- **Dependencies and CI** — upgraded `monaco-editor` to 0.58.0 and overrode
  `dompurify` to 3.5.2 (`npm audit` clean); `cargo audit` passes with a
  documented allowlist for unmaintained warnings (`.cargo/audit.toml`); CI
  actions are pinned by commit SHA and the workflow adds Linux/Windows/macOS
  coverage plus a dependency-audit job.
- **Least-privilege renderer capability** — the main window is now granted only
  event listen/unlisten and dialog confirm permissions instead of the broad
  core/dialog/notification/opener defaults. The preview iframe's command
  boundary is covered by the `preview-isolation` check.
- **Preview iframe isolation on Windows (F-01)** — vendored `wry` 0.58.2 with a
  documented patch (`src-tauri/vendor/wry/PATCH.md`) that guards
  main-frame-only document-created scripts and the `window.ipc` bridge with
  `window.top === window`. Sandboxed preview iframes no longer receive
  `__TAURI_INTERNALS__`, `ipc`, or `isTauri`; `preview-isolation` now enforces
  their absence in addition to blocking IPC side effects.

## [4.0.0] - 2026-12-26

### Highlights

- **Three major roadmap waves (32 features):** Phase 7 P0, Phase 8 Proof and
  Phase 9 Growth bring a Run Time Machine with Run Diff, Bug Capsules, a Test &
  Benchmark Lab, Runtime Matrix, output snapshots and regression pins,
  environment profiles, the Command Palette and Quick Open, guided tours,
  accessibility and offline guarantees, and sharing/export workflows.
- **AI that works from real run evidence:** Explain this run, Fix with AI plus
  verified reruns, inline diff apply with undo, and a privacy guard that redacts
  secrets and previews the exact payload before anything is sent.
- **Files, backups and resilience:** file-backed tabs on disk with dirty
  tracking, auto-save and external-change detection, full data export/import,
  crash recovery, and a unit-test, lint, check-runner and CI foundation.

### Added

- **Phase 9 Growth wave (8 features):**
  - **Explain this run (AI-02)** — Console **Explain run**, the assistant chip,
    Actions menu and command palette send structured run evidence (status,
    runtime, duration, code, console output, timeline, marker, tests and
    benchmarks) and display the explanation in the assistant.
  - **Fix from error + verify (AI-03)** — **Fix with AI** on the error explainer
    and in the command palette requests a complete patch, shows it as an inline
    diff, and after accepting/applying reruns the snippet with a verified or
    still-failing banner and the resulting error.
  - **Privacy guard (AI-08)** — every AI request is redacted before sending:
    enabled Secret environment values and common token patterns (provider API
    keys, GitHub/AWS/Slack/Google keys, JWTs, Authorization headers, quoted
    credential assignments) become `[REDACTED]`; the assistant shows findings,
    offers **Preview payload**, and opens the exact redacted JSON payload for
    confirmation whenever secrets are detected. API keys remain backend-only.
  - **Multi-file tabs on disk (PRJ-01)** — file-backed tabs track dirty state
    with a tab dot, opt-in **Auto-save files** debounces writes, and external
    disk changes are detected on focus/visibility and polling (clean tabs reload
    automatically; dirty tabs confirm before discarding local edits). Closing a
    dirty file tab warns even when close confirmation is off.
  - **Embed snippet/iframe (SHR-03)** — Tools → Embed Snippet builds a
    self-contained sandboxed `<iframe srcdoc>` document for the compiled browser
    snippet with no external requests; the dialog previews it live with captured
    console output and copies the embed code (also in the command palette).
  - **Guided tours (LRN-01)** — a six-step interactive tour highlights the
    editor, Run, Console toolbar, Run history, AI assistant and menu/palette;
    fresh profiles see a dismissible status-bar **Take a tour** invite and
    Help → Take a Guided Tour / the command palette start it anytime.
  - **High contrast and reduced motion (UX-05)** — Settings → Appearance adds
    persisting **High contrast** and **Reduce motion** toggles applied through
    root data attributes and CSS overrides (including focus outlines and
    forced-colors support alongside the OS `prefers-reduced-motion` handling).
  - **Offline indicator and guarantees (TRU-06)** — `useOnlineStatus` drives a
    status-bar Online/Offline chip that opens an offline guarantees dialog;
    AI drawer/settings, NPM panel and Settings show offline notices; automatic
    update checks skip the network while offline and manual checks explain why.
- New Growth-wave library tests for privacy/AI payload redaction, run
  evidence prompts, file dirty/external-change decisions, embed HTML/snippet
  generation, tour state and accessibility/offline helpers (28 JS tests total),
  plus `scripts/check-growth-wave.mjs` end-to-end coverage (mock AI server and
  temp file).
- **Phase 8 Proof wave (12 features):**
  - **Test & Benchmark Lab (SIG-05)** — inline `test()`/`it()`/`describe()`/
    `expect()` and `bench()` harnesses in Node.js and Browser; Console Tests and
    Bench tabs with pass/fail gutter markers, expected-vs-actual failures, Run
    all, Run current (cursor line), Watch mode, ops/sec/p50/p95/memory tables,
    saved baselines and copyable Markdown reports.
  - **Runtime Matrix (SIG-06)** — sequential isolated Node.js, Browser and
    Hybrid runs with status/output/duration cards, static capability warnings,
    two-runtime output diff, Markdown report and Run history recording.
  - **Snapshot testing (TST-01)** — one expected-output snapshot per tab with a
    Console status chip, side-by-side diff on change, intentional Update,
    restore-code and delete actions.
  - **Regression pins (TST-06)** — Run history's Regression pins tab re-checks
    one or all pinned input/output pairs in isolation with the active
    environment profile and shows pass/fail diffs.
  - **Benchmark baselines (TST-09)** — save named baselines with runtime,
    app/Node version and platform; compare ops/sec deltas across runs.
  - **Error explainer (DBG-04)** — offline rule-based cause, likely fixes, docs
    link and runnable suggestion (copy or open in a new tab) on Console errors.
  - **Value inspector 2.0 (DBG-08)** — expandable value graphs with circular
    references, `Map`/`Set`/typed arrays/`ArrayBuffer`/DOM nodes, truncation
    badges, custom formatters and secret-redaction support.
  - **Shareable `.jssandbox` snapshot (SHR-01)** — version-2 snapshots include
    workspace tabs, a validated settings subset, environment profiles/variables
    (secrets always `[REDACTED]`) and optional output; export toggles sections
    with a live preview, and import can restore tabs, settings, non-secret
    environment and recorded output or replay.
  - **Copy run as Markdown (SHR-04)** — Console **Copy MD** and Run history
    **Copy as Markdown** produce a paste-ready block with code, output, runtime,
    timing, workspace, environment keys, optional timeline and lab results.
  - **Environment profiles (API-09)** — named profiles with variables and a Base
    URL exposed as `API_BASE_URL`; switch the active profile from Settings, the
    status-bar chip or the command palette before the next run.
  - **Accessibility & keyboard audit (UX-06)** — modal/palette focus traps with
    focus restore, roving-tabindex tabs with arrow/Home/End/F2 keys,
    `Ctrl/Cmd+Tab` and `Ctrl/Cmd+1..9` tab switching, skip link, labelled
    controls and visible focus outlines.
  - **Full data export/import (TRU-05)** — Settings → Data exports every
    `jssandbox:` local-storage entry into one `jssandbox-backup` JSON archive;
    import validates, shows a summary dialog, replaces local keys and reloads.
- New Proof-wave library tests for value inspection/redaction, lab helpers and
  Markdown reports, run Markdown, error rules, runtime capabilities, regression
  pins, snapshots, backup archives and version-2 capsules (22 JS tests total),
  plus `scripts/check-proof-wave.mjs` end-to-end coverage.
- **Phase 7 P0 roadmap wave (12 features):**
  - **Run Time Machine (SIG-01)** — every completed run records code,
    language, runtime, cwd, environment keys, duration, package-manifest hash,
    console entries and timeline; the last 50 unpinned runs plus all pinned runs
    persist locally, with a Run history panel (`Ctrl/Cmd+Shift+H`, activity bar
    or Tools menu) for inspecting, restoring code/output, pinning, deleting and
    clearing runs.
  - **Run Diff (SIG-02)** — compare two runs or the current editor side-by-side
    for code and output diffs, timing delta and a copyable summary.
  - **Bug Capsules (SIG-03)** — export a `.jssandbox` JSON capsule with app,
    runtime and platform info, settings, workspace manifest/lockfile,
    redacted environment keys, code, recorded run/timeline and reproduction
    notes after reviewing the redaction preview; import opens the tab with its
    recorded output or replays the run.
  - **Share preview and redaction (SHR-08)** — the Bug Capsule dialog shows the
    exact redacted `.jssandbox` payload (with reproduction notes) for review
    before saving; future share/export actions reuse this review step.
  - **Standalone HTML Export (SIG-04)** — bundle the browser snippet with
    esbuild into one self-contained offline HTML file with Preview, Code and
    Output views, then reveal the saved file.
  - **Expression timeline (DBG-01)** — compiler instrumentation reports each
    top-level expression's line, status, duration and output across Node.js,
    Browser and hybrid runs; the Console Timeline tab lists them and jumps to
    the clicked line.
  - **Logpoints (DBG-02)** — clicking an editor gutter glyph toggles a `//?`
    magic comment on that line and shows a logpoint marker alongside the
    existing magic-comment support.
  - **Console search and filters (DBG-03)** — filter the current output by text
    or regex and level, pin entries, group repeated logs and clear one group,
    with clickable line links and copy actions.
  - **Command palette and Quick Open (EXT-01, EXT-02)** — `Ctrl/Cmd+Shift+P`
    or `F1` fuzzy-searches commands, settings, themes, snippets and actions;
    `Ctrl/Cmd+P` quick-opens tabs, recent files and snippets.
  - **Inline AI diff apply (AI-01)** — assistant code responses show a line
    diff with per-hunk Accept/Reject, whole-response Replace/Append, opt-in
    auto-apply and Undo last edit.
  - **Secret environment variables (TRU-01)** — per-variable **Secret** toggle
    masks values in Settings and redacts them from live output/timeline capture,
    run history and bug capsules; standalone HTML exports omit environment
    values.
  - **Crash recovery (UX-12)** — a debounced local snapshot restores tabs and
    the active tab's last output/timeline after a crash or forced restart.
- New library tests for line diff/hunk apply, secret redaction, standalone HTML
  output, bug capsule parsing and fuzzy matching (11 JS tests total), plus a
  Rust `reveal_path`/workspace-preview/file-path IPC surface (`file_read_path`,
  `workspace_preview`, `reveal_path`).
- JavaScript/TypeScript unit test suite (`npm test` via the Node test runner,
  covering compiler success/hints/lenient fallback), expanded Rust unit tests
  (version/repository helpers, type-specifier and package-resolution helpers,
  package spec validation, environment sanitization, and LevelDB migration
  parsing), an E2E check runner (`npm run check -- <name>`, `check:all`,
  `check:packaged`, `check:list`), Rust `fmt`/`clippy` gates, and a GitHub
  Actions CI workflow for Linux checks and Windows build/smoke.
- Sponsor buttons in the title bar, Help menu and About dialog, plus
  `.github/FUNDING.yml` and README Sponsor section.
- `//? expression` magic comments now log the expression value at that line in
  Node.js, Browser and hybrid runs; a bare `//?` logs the line's expression or
  declared variable.
- **Undo last edit** in the AI assistant restores the code from before the last
  AI replace/append.
- `console.table` in Node.js, Browser and hybrid runtimes now renders an aligned
  table (including selected property columns) instead of a plain object dump.

### Changed

- Updated the version to **4.0.0** across npm, Cargo, Tauri, installers, update
  feed examples and the About screen.
- The assistant can now explain the current run or fix an error using the
  captured run evidence, and every request goes through the privacy guard with
  an optional exact payload preview; offline state is shown in the status bar
  and network-dependent panels.
- Settings → Appearance adds High contrast and Reduce motion; Settings →
  General adds Auto-save files; file-backed tabs show dirty markers and react to
  external disk changes.
- README documents the Growth-wave workflows, privacy guard scope, offline
  guarantees, embed limitations and local-storage behavior.
- Compiler instrumentation now rewrites direct `test()`/`it()`/`bench()` calls
  with their source line numbers so Run current and gutter markers target the
  exact declaration; the Node.js and Browser runners emit structured lab events
  and structured console value graphs.
- Console entries with object/collection values render the expandable value
  inspector instead of a flat text line; primitive logs keep the existing text
  rendering. Error entries gain an **Explain this error** action.
- Environment variables are now managed through named profiles; the active
  profile's variables are mirrored to the existing `jssandbox:env.v1` key for
  compatibility, and the status bar shows the active profile selector.
- `.jssandbox` exports are version 2 when produced by this release (version-1
  capsules still import); the export dialog adds section toggles and the import
  dialog adds **Restore snapshot**.
- README documents the Proof-wave workflows, shortcuts, accessibility behavior,
  new local-storage keys and limitations.
- Compiler instrumentation now also emits expression timeline records with
  per-expression duration and error text for Node.js, Browser and hybrid runs;
  the instrumentation check suite covers the timeline path (10 cases).
- README documents the Phase 7 P0 workflows, new shortcuts, secret-redaction
  scope and local-storage limitations for run history/crash recovery and
  capsules.
- README updated with accurate shortcuts, runtime-isolation wording, profile
  stats, AtlasGit links, security/limitations notes and Windows-only E2E check
  scope.
- Settings preferences reset button moved to General and renamed to clarify it
  keeps npm path/.npmrc, workspace tabs, env vars, snippets and AI settings.
- Stale Electron wording removed from AI error handling and UI copy; legacy
  unused `menu_action` variants and runner generation counter removed.
- Shortcut tooltips use the platform modifier on macOS; AI diagnostics context
  ignores the same lint codes as the inline Error Lens and no longer duplicates
  the runtime marker.
- README and CHANGELOG clarify per-run Node.js child processes and the 60-second
  post-completion idle cutoff; update copy clarifies `.rpm` asset support.

### Security

- AI requests now pass through a privacy guard that redacts enabled Secret
  environment values and common token patterns before sending, shows redaction
  findings, and opens the exact redacted JSON payload for confirmation when
  secrets are detected (also available from **Preview payload**). Redaction is
  best-effort pattern/substring and not a guarantee against encoded or unknown
  secret formats; review the payload before sending sensitive material.
- Secret redaction now also walks structured value-inspector graphs, and
  version-2 `.jssandbox` snapshots always write secret environment values as
  `[REDACTED]` (secret placeholders import disabled unless a matching local
  secret exists). Full data backups intentionally include local plaintext data
  (including non-secret environment values and `.npmrc`) and exclude OS-keychain
  AI keys; the import dialog warns before replacing local data.
- Secret environment variables (TRU-01) are redacted at output and timeline
  capture time (enabled secret values of 3+ characters), from run history and
  bug capsules, and capsule environment maps always write `[REDACTED]`.
  Standalone HTML exports omit environment values. Values remain local
  plaintext and reach snippets at runtime; redaction is best-effort
  substring replacement and does not cover transformed output or AI requests.
- Update downloads now require HTTPS (an explicit
  `JSSANDBOX_ALLOW_INSECURE_UPDATES=1` local-testing override permits plain
  HTTP), and Windows auto-installation requires and verifies a published SHA-256
  checksum from the JSON feed (`sha256`/`checksum`), GitHub asset `digest`, or a
  release checksum asset/manifest before launching the installer. Releases
  without a checksum open in the default browser instead.
- `src-tauri/tauri.conf.json` now sets Tauri's main-window CSP (`csp`/`devCsp`)
  with a narrowed `connect-src` (app origin, Tauri IPC and only the local Vite
  HMR socket in development); the sandboxed browser preview keeps its own
  permissive CSP through a per-response override.
- `npm run prepare:node` now verifies the downloaded Node.js archive against
  nodejs.org's `SHASUMS256.txt` SHA-256 entry before extraction.
- Setting `JSSANDBOX_REQUIRE_SECURE_SECRETS=1` makes AI key storage fail closed
  instead of falling back to plaintext `secrets.json` when DPAPI/keyring storage
  is unavailable.

### Fixed

- The final single-variable declaration in a snippet keeps its value instead of
  being overwritten with `undefined` by REPL instrumentation.
- Clearing an Anthropic API key no longer removes the OpenAI key, and a saved
  OpenAI key is no longer treated as an Anthropic key.
- AI edits are no longer applied automatically by default: auto-apply is opt-in
  and every applied AI edit can be undone from the assistant.
- Browser previews reload to a blank state after a compile error; Clear and
  Cancel also clear the hybrid preview snapshot.
- Type-declaration load failures are shown in the status bar and stale
  declaration libraries are disposed on error or workspace change.
- Subpath conditional `exports` in package.json now resolve their `types`
  condition (root exports, subpaths and condition objects).
- Cancelled or failed npm operations preserve the installed package list.
- Snippet metadata and badges distinguish the hybrid runtime from Node.js and
  Browser, and snippet search matches runtime names.
- The Settings → Advanced update note now matches the 24-hour “Remind me later”
  behavior, and the theme palette highlights the effective theme in System mode.
- Electron 2.x migration treats existing 3.x data as settled permanently and
  writes matching completion markers; README and CHANGELOG clarify both markers.
- AI Settings model list clears when the selected provider has no key; Linux
  update asset selection now includes `.rpm` packages.
- `Show Undefined` setting description, About AI provider copy and compiler
  React-resolution hint now match actual behavior; `formatSnippet` no-op newline
  replacement removed.

## [3.0.0] - 2026-12-13

### Highlights

- JsSandbox 3.0.0 is a full desktop-shell migration from Electron to **Tauri 2**
  with the same React interface, Monaco editor, themes, menus, shortcuts and
  workflows.
- The installer is substantially smaller because Tauri uses the operating
  system webview instead of shipping Chromium.
- Node.js snippets, Browser snippets and the Browser & Node.js hybrid runtime
  all continue to work, without requiring Node.js to be installed for snippets.
- Existing 2.x workspaces are imported on first launch, including tabs,
  snippets, settings, environment variables, layout and update state.

### Added

- A Rust/Tauri backend for windows, menus, file dialogs, external links,
  package management, AI requests, updates, notifications, secrets and type
  declaration resolution.
- Bundled **Node.js**, **esbuild**, TypeScript and React sidecar/runtime
  resources, so Node.js, JSX, TSX and npm imports work in a fresh installation.
- First-launch migration from the Electron 2.x local-storage profile. It reads
  both the LevelDB write-ahead log and compacted tables, copies only
  `jssandbox:*` keys, and never overwrites existing 3.x data.
- Native close-tab confirmation through the Tauri dialog plugin, preserving the
  existing `Confirm Close` setting.
- Windows toast notifications with click-to-focus and click-to-open the update
  prompt, plus native notification click handling on macOS and Linux.
- Platform-specific Tauri configuration and capabilities for Windows, macOS and
  Linux, with Tauri-generated application icons, `.icns`, `.ico` and PNG assets.
- A dedicated Windows installer with a bundled WebView2 bootstrapper, plus
  `npm run dist:win:offline` for a fully offline WebView2 installer.
- Desktop and Start Menu shortcuts, so JsSandbox is available from the Windows
  home screen and Start menu immediately after installation.
- Bundled Node.js license in the packaged resources.
- Full WebView2 version reporting in the About panel and status bar, sourced
  from the installed WebView2 runtime.
- Additional navigation and new-window guards that open external links in the
  default browser instead of navigating or spawning untrusted app windows.
- Tauri-aware Playwright checks and a shared `tauri-harness.mjs` used by the
  existing feature, packaged-app and smoke-test suite.

### Changed

- Migrated the desktop shell from Electron to Tauri 2 while keeping the visual
  design, layout, typography, themes and in-app application menu unchanged.
- Replaced the Electron main process with a Rust backend and the preload bridge
  with typed Tauri commands and events.
- Replaced Electron utility processes with per-run Node.js child processes
  launched from the bundled Node.js sidecar binary while preserving console
  streaming, REPL results, source maps, top-level await, timeout, stop and
  async output.
- Moved packaging from electron-builder to Tauri NSIS, DMG, AppImage, deb and
  rpm bundles.
- Moved the npm package manager, AI provider handling, update service, DPAPI
  secrets and type service into the Rust backend without changing their
  renderer-facing behaviour.
- The app now bundles its own Node.js runtime for snippets. A system Node.js/npm
  installation is still detected for in-app npm installs, as in 2.x.
- Window geometry is matched to Electron: a 1380 × 880 outer window with the
  same 1364 × 841 content area on Windows, and the original 940 × 560 minimum.
- Disabled WebView2 spell checking, default context menus and browser
  accelerator keys where they would otherwise differ from the Electron shell.
- Updated the version to **3.0.0** across npm, Cargo, Tauri, installers and the
  About screen.

### Fixed

- Fixed duplicate React keys in the console when multiple run events were
  batched into one render. Console entry IDs are now allocated before the
  state update.
- Fixed type declaration resolution for paths containing `..` segments. This
  removes duplicate virtual declaration files, false Monaco type errors and
  premature type-bundle truncation for packages such as Zod.
- Fixed hybrid-runtime startup latency by bundling happy-dom into the runner
  instead of resolving thousands of files at runtime.
- Fixed the Windows executable metadata so the file description, product name,
  product version and company name all report Rajat Malik / JsSandbox correctly.
- Fixed packaged resource paths on Windows by normalizing Tauri’s verbatim
  `\\?\` paths before passing them to Node.js and esbuild.
- Fixed non-Windows AI key storage so a keyring failure falls back to a readable
  local record instead of an empty encrypted value.
- Fixed notification clicks on macOS and Linux so they focus the main window and
  reopen the update prompt.
- Fixed new-window and external-navigation handling to keep links out of the
  application webview.

### Performance

- Reduced installer size by using the system webview and Tauri NSIS bundling.
- Reduced hybrid runtime startup by shipping happy-dom as part of the runner
  bundle.
- Moved type declaration walking off the async command thread so the Tauri
  event loop stays responsive while Monaco type data is loaded.
- Packaged esbuild as a Tauri sidecar so compiles use the bundled binary without
  resolving an npm package at runtime.
- Kept the 60-second idle shutdown after the Node.js snippet's finished message
  and the five-minute npm timeout to avoid orphaned processes.

### Security

- Kept Windows DPAPI encryption for AI keys and added OS keyring storage for
  macOS and Linux.
- Kept the browser runtime in a sandboxed iframe with no Node.js access.
- Kept npm install scripts disabled by default and opt-in.
- Added Tauri capability scoping for the main window instead of exposing a
  generic filesystem or shell bridge.
- Kept external-link validation restricted to `http:`, `https:` and `mailto:`.

### Removed

- Removed Electron, electron-vite, electron-builder, the Electron main process,
  the preload bridge, the Electron utility runner and the `release/win-unpacked`
  packaging layout.
- Removed the old macOS esbuild-universal helper in favour of the unified
  Node.js/esbuild sidecar preparation script.

### Migration

- The first 3.x launch imports Electron 2.x `jssandbox:*` local-storage keys
  when no 3.x settings exist yet; existing 3.x data is treated as settled and
  left untouched.
- Completion is recorded by both the `.electron-migration-v1` app-data marker
  and the `jssandbox:migrated-electron-v1` localStorage flag, preventing
  re-importing after the user clears local storage.
- The existing `%APPDATA%\JsSandbox\secrets.json` DPAPI file is read directly,
  so saved AI keys continue to work.
- The working directory, split layout, theme, snippets, tabs and update
  reminder/skip state are preserved where present.

## [2.0.0] - 2026-12-04

This is the first public 2.x release of JsSandbox. Because no earlier changelog
was maintained, this entry documents the complete feature set shipped in 2.0.0
alongside the changes that define the release.

### Highlights

- A from-scratch, MIT-licensed desktop JavaScript playground with no account,
  subscription, license key or locked tier.
- JavaScript, TypeScript, JSX and TSX execution through esbuild.
- Three runtimes: Node.js, a sandboxed browser and a Node.js + DOM hybrid.
- Package-aware Monaco editing with inline Error Lens diagnostics.
- In-app npm package management with automatic type declarations.
- Optional bring-your-own-key AI assistant supporting more than 40 providers.
- Built-in GitHub Releases and custom JSON feed update checks.

### Added

#### Workspace and workflow

- Multiple tabs with independent code, language, runtime and output.
- Open, save and save-as from the File menu, with automatic language detection
  and reopening of recently closed tabs.
- Snippet library for saving, searching and reopening reusable code.
- Persistent workspace that restores tabs, snippets, themes, settings,
  environment variables, code and layout across restarts.
- Working-directory picker so imports resolve from any project.
- Resizable editor/output and console/preview splits, with double-click reset.
- Shared workspace logo and matching window, menu and taskbar icon.
- Nested application menu with grouped commands, keyboard shortcuts and active
  option check marks, plus an activity bar and status bar.
- Developer and hire panel with profile, services, contact links and references.
- In-app update prompt with **Update now**, **Remind me later** and
  **Skip this version**, including native operating-system notifications.

#### Execution

- Instant evaluation with auto-run, plus manual execution using
  `Ctrl+Enter` / `Cmd+Enter` or `Ctrl+R` / `Cmd+R`.
- JavaScript, TypeScript, JSX and TSX transpilation with esbuild.
- Top-level `await` and async output that continues streaming after the initial
  evaluation completes.
- Node.js runtime in a dedicated Electron utility process.
- Browser runtime in a sandboxed web view with a live DOM and canvas preview.
- Node.js + browser hybrid runtime with Node APIs, a DOM and a rendered DOM
  snapshot preview.
- Prettier formatting with configurable print width, quotes, semicolons,
  trailing commas, bracket spacing and arrow parentheses.
- Vim key bindings and configurable editor behaviour.
- Runaway protection with a 20-second timeout, stop and clear controls.
- REPL-style results with a line label for every top-level expression.
- Resilient execution that keeps earlier output visible and continues running
  independent top-level expressions after a runtime error.

#### Editor and language tooling

- Monaco editor with autocomplete, syntax diagnostics, type checking, bracket
  colours and TypeScript tooling.
- Package-aware autocomplete and type checking, including transitive type
  references from installed npm packages.
- Error Lens-style inline diagnostics, gutter markers and hover details that
  update live while typing.
- Twenty themes: JsSandbox Dark, Daylight, Dracula, Midnight, Graphite, Bespin,
  Blackboard, ColorCode, Duotone Dark, Lesser Dark, Lucario, Material, Monokai,
  Neo, Tomorrow Night Bright, Visual Studio, Ayu, One Dark, Shades of Purple
  and SynthWave '84.
- Editor settings for line wrap, Vim keys, bracket closing, ligatures, line
  numbers, invisibles, active line, autocomplete, linting, hover information,
  signatures, minimap and tab size.
- Appearance settings for theme, font family, font size, single-tab tab bar,
  activity bar, status bar and workspace layout.
- Per-tab language and runtime selectors in the status bar.

#### Packages and environment

- In-app npm package manager for installing and removing packages in the current
  workspace, with live npm output.
- Optional install scripts, disabled by default.
- Custom `.npmrc` support for registry, SSL and authentication settings.
- Direct npm imports in snippets, bundled with esbuild.
- Environment variables shared between Node.js and Browser snippets.
- Bundled React runtime so JSX works in an empty workspace, while a workspace
  React installation takes precedence.

#### Console and diagnostics

- `console.log`, `info`, `warn`, `error`, `debug` and `trace`, plus groups,
  counters, timers, tables and object inspection.
- Copy individual entries, clear output and see the final result inline.
- Compile and runtime errors with source-mapped locations and editor markers.

#### AI assistant

- Bring-your-own-key support for more than 40 cloud, local and custom providers,
  including OpenAI, Anthropic, Gemini, Mistral, Groq, OpenRouter, DeepSeek, xAI,
  Together, Fireworks, Perplexity, Cohere, Ollama, LM Studio and vLLM.
- Connection testing before use.
- Current code as context, snippet generation, and replace or append actions.
- API keys stored per provider with Windows DPAPI protection or the operating
  system's secure storage, used only in the main process.

#### Updates and distribution

- Automatic update checks on launch and every four hours while the app is open.
- GitHub Releases support for the repository configured in `package.json`, with
  `JSSANDBOX_UPDATE_REPO` and `JSSANDBOX_GITHUB_TOKEN` overrides.
- Custom JSON update feeds through `JSSANDBOX_UPDATE_FEED` or the Advanced
  settings panel.
- Windows NSIS installer plus macOS DMG and Linux AppImage build targets.
- Platform-specific packaging commands: `npm run dist:win` for Windows x64,
  `npm run dist:linux` for AppImage, deb and rpm packages, and `npm run dist:mac`
  for a universal DMG covering Intel and Apple Silicon. The macOS build installs
  both the x64 and arm64 esbuild binaries automatically.

### Changed

- The application version is now **2.0.0** across the app metadata, installer
  naming, update feed examples and documentation.
- Update checks select the newest non-prerelease release and the matching
  platform asset.
- Reminder and skip preferences are remembered per release version.
- The About dialog reports the current app version together with Electron,
  Node.js and Chromium versions.

### Fixed

- Runtime errors no longer discard output produced earlier in the same run.
- Independent top-level expressions continue executing after another expression
  throws.
- Asynchronous console output and results keep streaming after the initial
  evaluation finishes.
- Inline diagnostics clear automatically once the underlying code is corrected.
- Compile and runtime errors map back to the correct editor line.

### Security

- Renderer processes use `contextIsolation`, have no Node.js integration and
  expose only a narrow IPC bridge.
- Browser snippets run in a sandboxed iframe without Node.js access.
- npm install scripts are opt-in.
- AI credentials remain in the main process and are never sent back to the
  renderer after saving.
- Node.js snippets intentionally run with the full privileges of the local user;
  JsSandbox is a development tool, not a security boundary for hostile code.

### Upgrade notes

- No manual migration is required. Existing tabs, snippets, themes, settings and
  environment variables are preserved.
- The Windows installer and update assets are named with the new version, for
  example `JsSandbox-2.0.0-Setup.exe`.
- Existing build artifacts in `release/` were produced for 0.6.0. Rebuild with
  `npm run dist` to generate 2.0.0 installers and update metadata.
- The **Browser & Node.js** preview is a rendered DOM snapshot, not an
  interactive Chromium view. Use the Browser runtime for interaction, canvas and
  WebGL.

## [1.0.0] - 2025-01-18

- Initial repository setup, MIT license and project documentation.

[Unreleased]: https://github.com/malikrajat/JsSandbox/compare/v4.0.0...HEAD
[4.0.0]: https://github.com/malikrajat/JsSandbox/releases/tag/v4.0.0
[3.0.0]: https://github.com/malikrajat/JsSandbox/releases/tag/v3.0.0
[2.0.0]: https://github.com/malikrajat/JsSandbox/releases/tag/v2.0.0
[1.0.0]: https://github.com/malikrajat/JsSandbox/releases/tag/v1.0.0
