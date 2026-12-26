# JsSandbox — Pending Work, Gaps & Consistency Audit

Audit date: 2026-12-26
Scope: `src/`, `src-tauri/src/`, `src-tauri/*.json`, `scripts/`, `docs/`, `README.md`, `ROADMAP.md`, `CHANGELOG.md`, `package.json`, `.github/`.

Notes:
- Original audit was read-only; **P0, P1 and P2 phases were implemented on 2026-12-26**, the open **Phase 4 security hardening items** were implemented on 2026-12-26, **Phase 5 (testing/CI/lint) and Phase 6 (working-tree hygiene)** were completed on 2026-12-26, **Phase 7** implemented the 12-item P0 roadmap wave on 2026-12-26 (see §7), and **Phase 8** implemented the 12-item Proof wave on 2026-12-26; the Bug Capsule redaction preview also satisfies `SHR-08`. **Phase 9** implemented the 8-item Growth wave on 2026-12-26 (`AI-02/03/08`, `PRJ-01`, `SHR-03`, `LRN-01`, `UX-05`, `TRU-06`). Completed items are marked `[x]` with resolution notes below. Remaining open items are the other 83 roadmap items in §7.
- `npm run typecheck`, `npm run lint` (typecheck + instrumentation checks + `cargo fmt --check` + `cargo clippy -- -D warnings`), `npm test` (28 JS tests), `npm run test:rust` (`cargo test --lib`, 25 tests), `npm run check:instrumentation` (10 cases), `npm run build:debug`, and `npm run check -- versions compiler-instrumentation browser roadmap-p0 proof-wave growth-wave` pass. The Phase 4 CSP runtime check still passes (main-window external fetch blocked; browser-preview `eval`, local `fetch` and DOM working).
- There are **no `TODO`, `FIXME`, `HACK` or `XXX` markers** in first-party source.
- Open action checkboxes are left unchecked so this file can be used as the working checklist; `[x]` means resolved, and §8 uses checked boxes only for verified facts.

---

## 1. Snapshot

| Area | Status |
| --- | --- |
| Roadmap backlog (`ROADMAP.md`) | **33 / 116 items shipped, 83 open** — the Phase 7 P0 wave, `SHR-08` (covered by the Bug Capsule redaction preview), the 12-item Phase 8 Proof wave and the 8-item Phase 9 Growth wave are marked done in `ROADMAP.md` and §7; all other roadmap items remain open |
| Type checking / version consistency | Passing (`npm run typecheck`) |
| Unit tests (JS/TS or Rust) | 28 JS tests (6 compiler + 6 Phase 7 library + 10 Proof-wave library + 6 Growth-wave library: privacy/AI payload redaction, run evidence/prompts, file dirty/external decisions, embed HTML/snippet, tour state, accessibility/offline helpers) + 25 Rust tests (`cargo test --lib`); instrumentation regression (`npm run check:instrumentation`, 10 cases) wired separately |
| Lint / format gates | Passing (`npm run fmt:check`, `npm run clippy --all-targets -- -D warnings`, `npm run lint`) |
| E2E checks | 43 `scripts/check-*.mjs` scripts exist, including `check-roadmap-p0.mjs`, `check-proof-wave.mjs` and `check-growth-wave.mjs`; Windows/WebView2 only, wired through `scripts/run-checks.mjs` (`npm run check -- <name>`, `check:all`, `check:packaged`, `check:list`) |
| CI workflows | `.github/workflows/ci.yml` runs Linux typecheck/tests/lint/clippy and a Windows debug build + smoke test; `.github/workflows/gitlab-sync.yml` still mirrors to GitLab |
| Release hygiene | Phase 7, Phase 8 and Phase 9 changes are kept in separate waves; generated engine/Node/build artifacts stay ignored (see §6) |

### Priority key
- **P0** — broken behaviour, data/security risk, or user-visible half-implemented feature.
- **P1** — functional gap, silent failure, or clear documentation/code mismatch.
- **P2** — polish, cleanup, consistency, release hygiene.

---

## 2. Bugs & Half-Implemented Behaviour

### P0

- [x] **Final variable initializer is corrupted by REPL instrumentation** — `src/engine/compiler.ts:133-149`, `src/engine/runner.ts:329-337`, `src/renderer/public/webview.html:377-384`
  - **Fixed (2026-12-26):** `__JSSANDBOX_RESULT__` now returns `value` in both the Node runner (`src/engine/runner.ts`) and web view (`webview.html`), and the final initializer test is covered by `npm run check:instrumentation` (`scripts/check-compiler-instrumentation.mjs`).

- [x] **Magic comments (`//?`) are UI-only; nothing evaluates them** — `src/renderer/src/App.tsx:316-352`, `src/renderer/src/components/MainMenu.tsx:274-279`
  - **Fixed (2026-12-26):** `src/engine/compiler.ts` now parses `//? expression` comments (as well as bare `//?` for expression statements / single-variable declarations), injects line-numbered magic log calls, supports standalone comment lines and single-statement control bodies, and preserves line numbers. `runner.ts`/`webview.html` expose `__JSSANDBOX_MAGIC__`, console events carry an optional `line` through Rust/renderer, and the editor toggle removes comments with expressions too. README, CHANGELOG and ROADMAP (DBG-02 partial) were updated. Covered by `npm run check:instrumentation` (7 magic-comment cases). Gutter logpoint click is still open under DBG-02.

- [x] **Clearing an Anthropic API key also deletes the OpenAI key** — `src-tauri/src/commands.rs:83-93,117-131`, `src-tauri/src/secrets.rs:239-252`, `src-tauri/src/ai.rs:29-35`
  - **Fixed (2026-12-26):** removed the legacy `apiKey` fallback/deletion from `ai_has_key`, `ai_clear_key` and `resolve_api_key`; each provider now only uses its own key name. Added Rust unit test `secrets::tests::provider_keys_use_distinct_names` (`cargo test --lib` passes).
  - Note: legacy 2.x Anthropic keys stored as generic `apiKey` can no longer be distinguished from OpenAI keys; those users may need to re-enter the Anthropic key once.

- [x] **AI auto-apply replaces code with no diff, review or undo** — `src/renderer/src/components/AssistantPanel.tsx:145-210,413-420`, `ROADMAP.md:338`
  - **Fixed (2026-12-26):** auto-apply now defaults to off (new `.v2` storage key; opt-in only), responses are applied only on explicit Replace code/Append by default, and every AI replace/append snapshots the previous code with an **Undo last edit** button in the assistant (`AssistantPanel` + `App.tsx`). README and CHANGELOG document the behaviour. Full inline diff/per-hunk apply remains open under `AI-01`.

### P1

- [x] **Hybrid preview is not cleared by Clear / Cancel** — `src/renderer/src/hooks/useRunner.ts:373-388`
  - **Fixed (2026-12-26):** `clear()` and `cancel()` now call `setHybridHtml('')`; `cancel()` awaits the backend cancel then clears the snapshot.

- [x] **Browser preview keeps the previous DOM when the next compile fails** — `src/renderer/src/hooks/useRunner.ts:282-318,320-328`
  - **Fixed (2026-12-26):** both the compile-throw catch and the `!compiled.ok` branch now call `reloadPreview()` so the iframe reloads blank instead of showing the prior DOM.

- [x] **Silent `run_start` rejection: oversized snippets / runner-start failures show nothing** — `src/renderer/src/App.tsx:644-695` (catch at `679-681`), `src-tauri/src/runner.rs:73-75`, `src-tauri/src/commands.rs:27-33`
  - **Fixed (2026-12-26):** added `reportError(title, text)` to `useRunner` (appends an error console entry and sets error state); `execute()` catch now calls it and shows an error toast for invoke/`run_start` failures.

- [x] **Type-declaration load errors are invisible and stale declarations remain** — `src/renderer/src/hooks/usePackageTypes.ts:101-131`, `src/renderer/src/components/StatusBar.tsx:46-56,83-93`
  - **Fixed (2026-12-26):** `clearAll()` disposes loaded Monaco extra libs on error and cwd change; the StatusBar Types chip now shows loading (`Types …`) and error (`Types error`, `.has-error`) states with the error message in its tooltip. Added `typeLoading`/`typeError` props from `App.tsx`.

- [x] **Subpath conditional `exports` types are not resolved** — `src-tauri/src/types_service.rs:258-279,281-317`
  - **Fixed (2026-12-26):** split `resolve_export_conditions()` (condition priority `types`, `import`, `require`, `node`, `browser`, `default`) from `export_target(package, subpath)` supporting root exports, `.` entries, condition-only root objects and exact `./subpath` keys. Added 2 Rust tests covering root + subpath conditional exports and condition-object roots.

- [x] **Hybrid runtime is mislabeled as Node.js in snippets** — `src/renderer/src/components/SnippetLibrary.tsx:114-116,152-154`
  - **Fixed (2026-12-26):** metadata now uses `RUNTIME_LABELS[activeTab.runtime]`; snippet cards show Browser and hybrid (`language-hybrid`) badges; snippet search matches runtime names; added `.language-hybrid` CSS.

- [x] **Cancelled/failed npm operations wipe the package list in the UI** — `src-tauri/src/packages.rs:176-209`, `src/renderer/src/components/PackagesPanel.tsx:82-93`
  - **Fixed (2026-12-26):** cancelled and error finishes now call `state.list(&request.cwd)` instead of returning `Vec::new()`, so the Done event carries the current installed package list.

- [x] **Migration marker is written even when the import is skipped** — `src-tauri/src/lib.rs:119-140`, `src-tauri/src/migration.rs:13-25`
  - **Fixed (2026-12-26):** existing 3.x data is explicitly treated as settled permanently; the initialization script now always writes the `jssandbox:migrated-electron-v1` localStorage marker on first migration pass even when skipping because 3.x settings exist. README and CHANGELOG now document both markers (`.electron-migration-v1` + localStorage) and the settled-data behavior.

- [x] **Settings text contradicts actual behaviour: “Remind me later”** — `src/renderer/src/components/SettingsDialog.tsx:810-815` vs `src/renderer/src/App.tsx:544-552` / `README.md:272`
  - **Fixed (2026-12-26):** Settings → Advanced note now says “suppress the prompt for 24 hours”, matching the code and README.

- [x] **Theme palette UI disagrees with active theme in System mode** — `src/renderer/src/components/SettingsDialog.tsx:506-563`, `src/renderer/src/App.tsx:218-227`
  - **Fixed (2026-12-26):** `SettingsDialog` now receives `effectiveTheme` from `App` and highlights/checks the effective palette card (e.g. Daylight in light System mode) instead of the stored dark palette.

### P2

- [x] **`Show Undefined` shows every undefined expression result, not just the final value** — `src/renderer/src/components/SettingsDialog.tsx:748-752`, `src/engine/runner.ts:329-337`, `src/renderer/public/webview.html:377-384`
  - **Fixed (2026-12-26):** setting description now reads “Show top-level expression results even when their value is undefined.”

- [x] **`console.table` is not a table** — `src/engine/runner.ts:149-150`, `src/renderer/public/webview.html:215-217`
  - **Fixed (2026-12-26):** implemented aligned Unicode table formatting in both the Node runner and browser webview, supporting arrays, objects, `Map` rows, primitive arrays and an optional property-column list. Verified at runtime in a debug build (table rendered with `(index)`/columns).

- [x] **Stale Electron terminology and cleanup in renderer/AI error paths** — `src/renderer/src/components/AiSettingsPanel.tsx:73,111,177,205`, `src/renderer/src/components/AssistantPanel.tsx:213,284`
  - **Fixed (2026-12-26):** removed the dead `Error invoking remote method` regexes and updated copy to “Rust backend (Tauri)”; AI settings and assistant guide explicitly note requests go to the configured provider.

- [x] **AI Settings stale model list after removing a key** — `src/renderer/src/components/AiSettingsPanel.tsx:53-94,139-152,260-272`
  - **Fixed (2026-12-26):** when `providerReady` becomes false or provider/base URL changes, the model list/error/loading state is cleared and the fetch effect exits early.

- [x] **Linux update asset selection ignores `.rpm`** — `src-tauri/src/updates.rs:216-223` vs `README.md:168`, `src-tauri/tauri.linux.conf.json`
  - **Fixed (2026-12-26):** added `(?i)\.rpm$` to the Linux asset patterns.

- [x] **`format.ts` no-op newline replace** — `src/renderer/src/lib/format.ts:44`
  - **Fixed (2026-12-26):** removed the no-op `.replace(/\n$/, '\n')` and return Prettier's result directly.

- [x] **Unused/legacy Rust surface** — `src-tauri/src/runner.rs:40-42,157-166`, `src-tauri/src/commands.rs:221-291`, `src-tauri/src/models.rs:343-361`, `src-tauri/src/state.rs:27`
  - **Fixed (2026-12-26):** removed `RunnerInner.generation` and its atomic; pruned `MenuAction` to the four used actions (`quit`, `minimize`, `toggleFullScreen`, `bringToFront`) in `models.rs`, `commands.rs` and `shared/types.ts`, removing the duplicate native About dialog; removed `ELECTRON_*` from `BLOCKED_ENV` and Electron/out-main terms from the runner stack filter.

- [x] **Cross-platform shortcut tooltips hard-code `Ctrl`** — `src/renderer/src/components/Toolbar.tsx:136`, `src/renderer/src/components/TabStrip.tsx:126`, `src/renderer/src/components/ActivityBar.tsx:25,43`
  - **Fixed (2026-12-26):** `Toolbar` uses `isMac` for its tooltip; `TabStrip` and `ActivityBar` now receive `isMac` from `App` and show `⌘T`/`⌘I` on macOS.

- [x] **Editor diagnostics count excludes ignored codes only in the lens, not in AI context** — `src/renderer/src/components/EditorPane.tsx:35,262`, `src/renderer/src/App.tsx:1000-1046`
  - **Fixed (2026-12-26):** exported `IGNORED_INLINE_CODES` and `markerCode` from `EditorPane`, and `readEditorDiagnostics` now applies the same ignore set, skips `owner === 'jssandbox'` model markers to avoid duplicating the dedicated runtime marker, and formats diagnostics consistently.

---

## 3. Documentation vs. Code Inconsistencies

### P1

- [x] **Wrong format shortcut in README** — `README.md:332-342` (line 338) vs `src/renderer/src/App.tsx:772-777` and `src/renderer/src/components/MainMenu.tsx:288-293`
  - **Fixed (2026-12-26)** during the P0 docs pass: README now lists `Alt+Shift+F` for Format and `Ctrl/Cmd+Alt+F` for Find and Replace.

- [x] **README shortcut table is incomplete** — `README.md:330-343` vs `src/renderer/src/App.tsx:752-922` and `src/renderer/src/components/MainMenu.tsx:210-397`
  - **Fixed (2026-12-26)** during the P0 docs pass: added Open/Save/Save As/Close/Reopen/Snippets/Clear/Stop/Minimize/font-size/fullscreen/comment/replace/magic-comment shortcuts.

- [x] **“Runtime errors are isolated per top-level expression” overstates coverage** — `README.md:49-51,427-430`, `src/engine/compiler.ts:83-163`
  - **Fixed (2026-12-26):** README Execution bullet, How it works and Limitations now state precisely that top-level expression statements (and console calls) are isolated, while declarations, loops and other top-level statements stop the run on throw.

- [x] **README profile stats contradict each other and `developer.ts`** — `README.md:595,625-626`, `src/renderer/src/developer.ts:24,31-34`
  - **Fixed (2026-12-26):** README author section now says 15+ years, 30+ open-source libraries and 150+ technical articles, matching the website table and `developer.ts`.

- [x] **README typos: `atlesgit` instead of `atlasgit`** — `README.md:544,605`
  - **Fixed (2026-12-26):** corrected both AtlasGit links/badges to `atlasgit.rajatmalik.dev` and `github.com/malikrajat/atlasgit-web`; removed the duplicate earlier `## Author` section so only one remains (with the Developer & hire note moved into it).

### P2

- [x] **CHANGELOG `[Unreleased]` says “Nothing yet” despite working-tree changes** — `CHANGELOG.md:8-10`
  - **Fixed (2026-12-26):** `[Unreleased]` now documents the Sponsor feature, P0/P1/P2 fixes, magic comments, console.table, README/security cleanup; README Sponsor section links the new `docs/sponsor.png` screenshot.

- [x] **CHANGELOG wording about the Node.js “sidecar” and idle shutdown** — `CHANGELOG.md:60-62,107-108`, `README.md:39,351-353`, `src-tauri/src/runner.rs:369-427`
  - **Fixed (2026-12-26):** CHANGELOG and README now describe per-run Node.js child processes launched from the bundled sidecar binary and the 60-second idle shutdown after the snippet's finished message; README Limitations includes the async cutoff and browser behavior.

- [x] **README “Built-in React” claim contradicts the compiler hint** — `README.md:59-60` vs `src/engine/compiler.ts:298-303`
  - **Fixed (2026-12-26):** compiler hint now explains the bundled React runtime, workspace overrides (`npm install react react-dom`) and checking bundled engine resources (`npm run build:engine`); added a regression case in `check-compiler-instrumentation.mjs`.

- [x] **About dialog AI feature copy understates providers** — `src/renderer/src/components/AboutDialog.tsx:40-43` vs `README.md:94-104`, `src/renderer/src/types.ts:135-638`
  - **Fixed (2026-12-26):** About copy now says “Bring your own key for 40+ OpenAI- and Anthropic-compatible providers.”

- [x] **README security wording vs capability/CSP reality** — `README.md:365-368`, `src-tauri/tauri.conf.json:13-16`, `src/renderer/index.html:5-9`
  - **Fixed (2026-12-26):** README Security section now accurately describes capability-scoped plugin/core permissions, custom commands registered in `lib.rs`, the HTML meta CSP (`app.security.csp` is `null`), browser preview CSP/sandbox, secrets fallback disclosure and AI provider data flow. (The `csp: null` documentation was superseded later the same day by the Phase 4 Tauri CSP enforcement below.)

- [x] **README limitations miss known behavioural limits** — `README.md:419-441`
  - **Fixed (2026-12-26):** added limitations for the 60 s Node async cutoff, magic-comment evaluation timing, exact-path export maps (no wildcard), temp `.npmrc` relative-path caveat, and lack of update signature/checksum verification. (The update limitation was replaced in Phase 4 by HTTPS + published SHA-256 verification and the checksum-is-not-a-signature caveat.)

- [x] **Settings “Reset all settings” lives in Editor and preserves npm settings** — `src/renderer/src/components/SettingsDialog.tsx:353-365`
  - **Fixed (2026-12-26):** moved the button to General and renamed it “Reset preferences (keeps npm settings)” with a tooltip listing scope (editor/formatting/appearance/advanced; keeps npm path/.npmrc, tabs, env, snippets, AI).

- [x] **README says checks drive “the real Tauri window through the WebView2 debugging protocol”** — `README.md:394-396`, `scripts/tauri-harness.mjs`
  - **Fixed (2026-12-26):** README now states the checks are Windows-only, require built executable + generated resources (`npm run bootstrap`, `npm run build:debug`/`build`), and only `smoke` is wired in `package.json`.

---

## 4. Security, Privacy & Trust Gaps

- [x] **Update installer download is executed without signature or checksum verification** — `src-tauri/src/updates.rs`, `src-tauri/src/models.rs`, `src/shared/types.ts`, `src/renderer/src/components/UpdatePrompt.tsx`, `src/renderer/src/components/SettingsDialog.tsx`, `README.md`
  - **Fixed (2026-12-26):** update feeds, release assets and downloads must use HTTPS; an explicit `JSSANDBOX_ALLOW_INSECURE_UPDATES=1` override exists only for local testing (mock check scripts set it). The shared HTTP client refuses HTTPS-to-HTTP redirects. SHA-256 checksums are read from JSON feed `sha256`/`checksum`, GitHub asset `digest`, or release checksum assets/manifests (`<asset>.sha256(.txt)`, `.sha256sum`, `.checksum(.txt)`, `SHA256SUMS.txt`, `checksums.txt`). `autoInstall` is enabled only for Windows `.exe` assets with HTTPS + a valid checksum; otherwise the prompt opens the download in the browser. `download_update` requires a valid 64-hex SHA-256, hashes the streamed installer, removes mismatches and refuses to launch unverified files. Added 6 Rust unit tests covering normalization, URL security, checksum parsing and asset selection; updated `docs/update-feed.example.json`/README plus update mock checks. (Checksum trust still relies on the HTTPS feed/release source; this is documented.)

- [x] **Secrets can silently fall back to plaintext** — `src-tauri/src/secrets.rs:140-166,194-218`, `README.md:102-104,326-328`
  - **Disclosed and hardened (2026-12-26):** README Security section and AI key settings explain the local `secrets.json` fallback when DPAPI/keyring is unavailable, including Unix user-only permissions. Added `JSSANDBOX_REQUIRE_SECURE_SECRETS=1` (documented in README and AI settings) which fails closed on key writes and ignores plaintext records when secure storage is unavailable, plus a boolean-flag parsing test (`cargo test --lib` passes).

- [x] **No privacy guard / secret redaction before AI requests** — `src/renderer/src/components/AssistantPanel.tsx:153-193`, `ROADMAP.md:248`
  - **Documented (2026-12-26):** README Security, AI settings and assistant empty state initially stated that the current tab code/diagnostics were sent directly to the configured provider.
  - **Resolved further in Phase 9 (2026-12-26):** `AI-08` Privacy guard now detects secrets and enabled Secret environment values, redacts them before every AI request (chat, explain run, fix error) and shows the exact redacted JSON payload for review (`lib/privacy.ts`, `AiPayloadPreviewDialog`, `AssistantPanel`).

- [x] **Node download in bootstrap has no checksum check** — `scripts/prepare-node.mjs`
  - **Fixed (2026-12-26):** `downloadNode()` now downloads `https://nodejs.org/dist/v{version}/SHASUMS256.txt` (cached per run), requires an entry for the exact `node-v{version}-{platform}-{arch}` archive filename, verifies the archive SHA-256 before extraction/copy, and deletes both a mismatched archive and its extraction cache. Unsupported architectures are rejected explicitly and downloads have timeouts. Exported helpers were syntax-checked and the mismatch path was verified against the real nodejs.org checksum file.

- [x] **Tauri config CSP is disabled; only HTML meta CSP applies** — `src-tauri/tauri.conf.json`, `src/renderer/index.html`, `src-tauri/src/lib.rs`, `README.md`
  - **Fixed (2026-12-26):** `app.security.csp` is now a strict production policy (`default-src 'self'; script-src 'self'` with Tauri-injected hashes; `style-src 'self' 'unsafe-inline'`; `connect-src 'self' ipc: http://ipc.localhost`; `worker-src`/`child-src` `'self' blob:`; `frame-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'none'`). `devCsp` adds inline dev scripts and only the local Vite HMR socket; `dangerousDisableAssetCspModification: ["style-src"]` keeps inline style behavior consistent. The `index.html` meta CSP was narrowed from `http: https: ws:` wildcards, and `on_web_resource_request` in `lib.rs` explicitly applies the sandboxed `webview.html` permissive CSP to the browser-preview response instead of inheriting the main-window policy. Verified in the debug build: main-window external `fetch` is blocked by `connect-src`; browser preview `new Function` eval, local `fetch` and DOM rendering work; Node runtime and Tauri app commands work.

- [x] **Browser preview CSP allows broad network/eval** — `src/renderer/public/webview.html:6-9`
  - **Documented (2026-12-26):** README Security section explains the browser preview's permissive CSP (`connect-src *`, `unsafe-eval`) as an intentional sandbox-only trust boundary; the iframe lacks `allow-same-origin` (verified OK). The permissive policy is now scoped to `webview.html` alone by the main window CSP change above.

---

## 5. Testing, CI & Maintainability Gaps

- [x] **No unit tests at all** — repository-wide
  - **Fixed (2026-12-26):** added `npm test` (`scripts/run-tests.mjs` using the Node test runner; `tests/compiler.test.mjs` now has 6 cases covering JavaScript/TypeScript compilation, lab call line rewriting, resolvable JSX/React, the missing-React hint, the browser Node-builtin hint, and the lenient unbundled fallback for runtime-only const-assignment errors; Phase 7 added `tests/lib.test.mjs` with 6 cases for line diff/hunk apply, secret redaction, standalone HTML export, bug capsule parsing and fuzzy scoring; Phase 8 added `tests/proof.test.mjs` with 10 cases for value inspection/redaction, lab helpers, run Markdown, error rules, runtime matrix, regression pins, snapshots, backup archives and version-2 capsules; Phase 9 added `tests/growth.test.mjs` with 6 cases for privacy/AI payload redaction, run evidence prompts, file dirty/external-change decisions, embed HTML/snippet generation, tour state and accessibility/offline helpers). Expanded the Rust suite from 10 to 25 tests: `updates` (`compare_versions`, `normalize_repository` plus existing checksum/URL tests), `types_service` (`extract_specifiers`, package/subpath parsing, `export_target`, `locate_package_types`, `resolve_types_entry`), `packages` (`validate_spec`), `runner` (`sanitize_env`), `migration` (LevelDB varint/log/decode/write-batch parsing and one-time Electron import), and `secrets`. Added `npm run test:rust` and `npm run test:all`.

- [x] **E2E check scripts are not wired into npm scripts or CI** — `package.json:18-43`, `scripts/check-*.mjs`, `.github/workflows/`
  - **Fixed (2026-12-26):** added `scripts/run-checks.mjs` with `npm run check -- <names...>`, `npm run check:all` (non-packaged suite), `npm run check:packaged` (release build), and `npm run check:list`; the runner resolves bare or `check-*` names, preflights the required executable, runs checks sequentially and summarizes failures. README Development documents the commands and check index. Added `.github/workflows/ci.yml`: a Linux job runs `npm run typecheck`, `npm test`, `npm run test:rust`, `npm run check:instrumentation`, `npm run fmt:check` and `npm run clippy`; a Windows job runs `npm run smoke` (debug build + smoke). The Windows-only E2E suite remains a manual runner and is not yet part of CI.

- [x] **E2E checks are Windows-only** — `scripts/tauri-harness.mjs`, `scripts/check-packaged-*.mjs` etc.
  - **Documented (2026-12-26):** README now states clearly that the `scripts/check-*.mjs` suite covers Windows/WebView2 only and Linux/macOS remain unverified by automated checks. Cross-platform E2E implementation is still future work.

- [x] **No Rust lint/format gate** — `src-tauri/`
  - **Fixed (2026-12-26):** added `npm run fmt`, `npm run fmt:check`, `npm run clippy` (`cargo clippy --all-targets -- -D warnings`) and `npm run lint` (typecheck + instrumentation + fmt check + clippy). Formatted the Rust tree with `cargo fmt`, fixed the one new `manual_contains` clippy warning in `updates.rs`, and removed the final `#[allow(dead_code)]` by dropping the unused `UpdateDownloadRequest.version` field from Rust, shared types and the renderer call. Both format and clippy gates pass.

- [x] **Legacy/no-op items to clean up**
  - **Fixed (2026-12-26):** removed `format.ts` no-op newline replace; removed stale `eslint-disable-next-line` in `TabStrip.tsx`; removed unused `language` dependency/prop from `usePackageTypes`; `loadedFiles` cleanup on cwd/error was added in P1.

- [x] **Smoke/packaged check scripts depend on generated artifacts ignored by git** — `.gitignore:1-6`
  - **Documented (2026-12-26):** README Development section now says the checks need a built debug/release executable and generated engine/Node resources (`npm run bootstrap`, `npm run build:debug`/`build`).

---

## 6. Release / Working-Tree Hygiene

- [x] **Commit or split the uncommitted working-tree changes**
  - **Fixed (2026-12-26):** the accumulated Sponsor + P0–P4 changes (including `.github/FUNDING.yml`, `docs/sponsor.png`, `scripts/check-compiler-instrumentation.mjs`, README/CHANGELOG and `AUDIT_CHECKLIST.md`) were committed as `8f03354` (`Apply audit P0-P4 fixes, sponsor UI, and documentation`). The Phase 5 tests/lint/CI changes and this checklist update are committed separately in the Phase 5/6 follow-up commit. Working tree is clean; no build artifacts are staged.
  - Validation before committing: `npm run lint` (typecheck, instrumentation checks, `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`), `npm run test:all` (5 JS tests + 25 Rust tests), `npm run check -- versions compiler-instrumentation browser`, and `npm run build:debug` (Phase 4 verification) all pass.

- [x] **Add a CHANGELOG entry for the Sponsor feature and README updates** — `CHANGELOG.md:8-10`
  - **Fixed (2026-12-26):** `[Unreleased]` now includes Sponsor UI/FUNDING/README entries plus P0–P2 fixes and changes.

- [x] **Add a screenshot for the Sponsor UI / About page** (definition of done) — `ROADMAP.md:321-332`, `docs/`
  - **Fixed (2026-12-26):** captured `docs/sponsor.png` from the rebuilt debug app and linked it in README Sponsor section.

- [x] **Add the Sponsor feature to README keyboard/shortcut or feature list only if intended** — currently README documents it in the Sponsor section; code matches (title bar, Help menu, About page). No action needed unless UI changes.

- [x] **README duplicate/formatting cleanup** — duplicate `## Author` (`README.md:443,621`), missing blank line before `---` in some added table sections, trailing extra blank lines in Sponsor section.
  - **Fixed (2026-12-26):** duplicate `## Author` removed in P1 docs pass; missing blank line before `---` after the HabitPilot table row fixed; Sponsor section trailing spacing cleaned when the sponsor screenshot was added.

- [x] **Phase 7 P0-wave changes committed and verified**
  - **Done (2026-12-26):** implemented and committed the 12 P0 roadmap items (`SIG-01..04`, `DBG-01..03`, `EXT-01/02`, `AI-01`, `TRU-01`, `UX-12`), their Rust IPC surface (`file_read_path`, `workspace_preview`, `reveal_path`, timeline events), focused JS/Rust tests and docs (README, CHANGELOG, `ROADMAP.md`, this checklist) as the Phase 7 commit. Working tree is clean; generated engine/Node/build artifacts stay ignored.
  - Validation: `npm run typecheck`, `npm test` (11 tests), `npm run test:rust` (25 tests), `npm run check:instrumentation` (10 cases), `npm run lint`, `npm run build:debug`, `npm run check -- versions compiler-instrumentation browser roadmap-p0` and `npm run smoke` pass; `check-roadmap-p0.mjs` drives the debug app through secret redaction, crash recovery, timeline, run history/restore/pin/diff, console filters/grouping, capsule preview, quick open and gutter logpoint click.

- [x] **Phase 8 Proof-wave changes implemented and verified**
  - **Done (2026-12-26):** implemented the 12 Proof-wave roadmap items (`SIG-05`, `SIG-06`, `TST-01/06/09`, `DBG-04/08`, `SHR-01/04`, `API-09`, `UX-06`, `TRU-05`): inline test/benchmark harnesses and lab panels, runtime matrix, snapshots, regression re-checks, benchmark baselines, offline error explainer, expandable value inspector, version-2 `.jssandbox` workspace snapshots with restore, Markdown run copy, environment profiles, focus traps/roving tabs/shortcuts, and full data backup export/import with a summary dialog. Added Rust runner lab/inspect event plumbing, 11 new JS tests, `scripts/check-proof-wave.mjs`, and README/CHANGELOG/ROADMAP/checklist updates.
  - Validation: `npm run typecheck`, `npm test` (22 tests), `npm run test:rust` (25 tests), `npm run check:instrumentation` (10 cases), `npm run lint`, `npm run build:debug`, `npm run check -- proof-wave` (debug executable) and existing debug-build E2E checks (`browser`, `roadmap-p0`, `features`, `settings-parity`, `settings-behavior`, `persistence`, `menu-actions`, `parity`, `editor`) pass.

- [x] **Phase 9 Growth-wave changes implemented and verified**
  - **Done (2026-12-26):** implemented the 8 Growth-wave roadmap items (`AI-02`, `AI-03`, `AI-08`, `PRJ-01`, `SHR-03`, `LRN-01`, `UX-05`, `TRU-06`): structured AI explain-run/fix-error prompts, privacy redaction plus exact payload preview, dirty/autosave/external-change multi-file tabs, self-contained embed snippet dialog, six-step guided tour with first-run invite, high-contrast/reduced-motion settings with CSS overrides, and an offline status chip/guarantees dialog with network labels and update skip. Added 6 library tests, `scripts/check-growth-wave.mjs` (mock AI server + temp file), README/CHANGELOG/ROADMAP/checklist updates.
  - Validation: `npm run typecheck`, `npm test` (28 tests), `npm run test:rust` (25 tests), `npm run check:instrumentation` (10 cases), `npm run lint`, `npm run build:debug`, `npm run check -- growth-wave` and existing debug/release E2E checks (`versions`, `compiler-instrumentation`, `browser`, `roadmap-p0`, `proof-wave`, `features`, `settings-parity`, `settings-behavior`, `persistence`, `menu-actions`, `parity`, `editor`) pass.

---

## 7. ROADMAP Backlog — 83 of 116 Items Open

`ROADMAP.md` now marks the 12-item Phase 7 P0 wave, `SHR-08` (covered by the Bug Capsule redaction preview), the 12-item Phase 8 Proof wave and the 8-item Phase 9 Growth wave shipped (2026-12-26), leaving 83 items unchecked; partial groundwork for still-open items is noted in parentheses. This is the full checklist index; details live in `ROADMAP.md`.

### Signature bets (11)
- [x] `SIG-01` Run Time Machine — **Done (Phase 7, 2026-12-26):** run snapshots persisted in `localStorage` (`jssandbox:runs.v1`, last 50 unpinned + pinned); Run history panel restores code/output, pins, deletes and clears (`useRunHistory`, `RunsPanel`, `App.tsx`).
- [x] `SIG-02` Run Diff — **Done (Phase 7, 2026-12-26):** side-by-side code/output diff for two runs or current editor, timing delta and copy summary (`RunsPanel`, `lib/diff.ts`).
- [x] `SIG-03` Bug Capsule — **Done (Phase 7, 2026-12-26):** `.jssandbox` JSON export with redaction preview, workspace manifest/lockfile, recorded run/timeline and notes; import opens tab with recorded output or replays the run (`lib/capsule.ts`, `BugCapsuleDialog`, `CapsuleImportDialog`).
- [x] `SIG-04` Standalone HTML Export — **Done (Phase 7, 2026-12-26):** browser bundle inlined into one offline HTML file with Preview/Code/Output toggles, save and reveal (`lib/exportHtml.ts`, `App.tsx`, `reveal_path`).
- [x] `SIG-05` Test & Benchmark Lab — **Done (Phase 8, 2026-12-26):** inline `test()`/`it()`/`describe()`/`expect()` and `bench()` harnesses in Node.js and Browser; Console Tests/Bench tabs with gutter markers, expected-vs-actual failures, Run all/current, Watch, benchmark tables, baselines and Markdown reports (`engine/runner.ts`, `webview.html`, `compiler.ts`, `LabPanel`, `lib/lab.ts`).
- [x] `SIG-06` Runtime Matrix — **Done (Phase 8, 2026-12-26):** sequential isolated Node.js/Browser/Hybrid runs, status/output/duration cards, capability warnings, output diff, Markdown report and Run history recording (`RuntimeMatrixDialog`, `lib/headlessRun.ts`, `lib/matrix.ts`).
- [ ] `SIG-07` Chatbook
- [ ] `SIG-08` Project Mode *(partial groundwork: tabs have `filePath`, dirty state, opt-in autosave and external-change detection; no folder tree, create/rename/delete or project entry point)*
- [ ] `SIG-09` Safe Mode
- [ ] `SIG-10` CLI
- [ ] `SIG-11` Plugin API

### A. Execution and debugging (13)
- [x] `DBG-01` Expression timeline — **Done (Phase 7, 2026-12-26):** instrumentation emits line/status/duration/output per top-level expression across Node.js, Browser and hybrid; Console Timeline tab jumps to the clicked line (`compiler.ts`, `runner.ts`, `webview.html`, `ConsolePane`).
- [x] `DBG-02` Logpoints + Magic Comments — **Done (Phase 7, 2026-12-26):** `//?` magic comments evaluate across all runtimes and clicking the editor gutter toggles a logpoint `//?` comment with gutter glyph markers (`EditorPane`).
- [x] `DBG-03` Console search and filters — **Done (Phase 7, 2026-12-26):** text/regex and level filters, pinning, repeated-log grouping, clear-group, copy and line jump for current-run output (`ConsolePane`); earlier runs are browsed in Run history/Run diff.
- [x] `DBG-04` Error explainer — **Done (Phase 8, 2026-12-26):** offline rule-based cause, likely fixes, docs link and runnable suggestion (copy or open in a new tab) on Console error entries (`lib/errorExplainer.ts`, `ErrorExplainerCard`, `ConsolePane`).
- [ ] `DBG-05` Async inspector
- [ ] `DBG-06` Network inspector
- [ ] `DBG-07` DOM inspector + element picker
- [x] `DBG-08` Value inspector 2.0 — **Done (Phase 8, 2026-12-26):** bounded value graphs with expandable branches, circular-reference leaves, Map/Set/typed arrays/ArrayBuffer/DOM/Error/Date/RegExp/Promise nodes, truncation badges, custom formatters and graph-aware secret redaction (`shared/inspect.ts`, `ValueInspector`, `runner.ts`, `webview.html`, `lib/redact.ts`).
- [ ] `DBG-09` Step debugger
- [ ] `DBG-10` Exception breakpoints
- [ ] `DBG-11` Coverage map
- [ ] `DBG-12` Deterministic replay
- [ ] `DBG-13` Performance profile

### B. Notebook and documentation (9)
- [ ] `NB-01` Notebook mode
- [ ] `NB-02` Cell controls
- [ ] `NB-03` Notebook export
- [ ] `NB-04` Executable Markdown
- [ ] `NB-05` Data cells
- [ ] `NB-06` Presentation mode
- [ ] `NB-07` Cell snapshots
- [ ] `NB-08` Notebook templates
- [ ] `NB-09` Comments and annotations

### C. Testing and benchmarks (10)
- [x] `TST-01` Snapshot testing — **Done (Phase 8, 2026-12-26):** one expected-output snapshot per tab, Console status chip, side-by-side diff on change, intentional Update, restore code and delete (`useSnapshots`, `SnapshotsPanel`, `lib/snapshot.ts`).
- [ ] `TST-02` AI test generation
- [ ] `TST-03` Property-based testing
- [ ] `TST-04` API contract tests
- [ ] `TST-05` Test matrix
- [x] `TST-06` Regression pins — **Done (Phase 8, 2026-12-26):** Run history's Regression pins tab re-checks one or all pinned input/output pairs in isolation with the active environment profile and shows pass/fail diffs (`RunsPanel`, `lib/regression.ts`, `lib/headlessRun.ts`).
- [ ] `TST-07` Coverage report
- [ ] `TST-08` Mutation testing lite
- [x] `TST-09` Benchmark baselines — **Done (Phase 8, 2026-12-26):** named baselines with runtime/app/Node/platform metadata and per-benchmark ops/sec deltas (`useBenchBaselines`, `LabPanel`, `lib/lab.ts`).
- [ ] `TST-10` Test tags and filtering

### D. Data and APIs (10)
- [ ] `API-01` Request builder
- [ ] `API-02` Response explorer
- [ ] `API-03` cURL import/export
- [ ] `API-04` JSON/CSV workbench
- [ ] `API-05` GraphQL explorer
- [ ] `API-06` WebSocket/SSE console
- [ ] `API-07` Local mock server
- [ ] `API-08` SQLite playground
- [x] `API-09` Environment profiles — **Done (Phase 8, 2026-12-26):** named profiles with variables and Base URL (`API_BASE_URL`), switchable from Settings, the status-bar chip or command palette before the next run (`useEnvVars`, `SettingsDialog`, `StatusBar`).
- [ ] `API-10` Response-to-type generator

### E. Projects and packages (12)
- [x] `PRJ-01` Multi-file tabs on disk — **Done (Phase 9, 2026-12-26):** file-backed tabs track `savedCode` for dirty indicators, Save/Save As update it, opt-in **Auto-save files** debounces writes and focus/visibility polling detects external edits (silent reload for clean tabs, confirmation before discarding dirty local edits) (`lib/files.ts`, `useTabs`, `TabStrip`, `SettingsDialog`, `App.tsx`).
- [ ] `PRJ-02` Project templates
- [ ] `PRJ-03` package.json / tsconfig awareness *(partial: workspace preview reads `package.json` + lockfiles and the npm panel reads dependency metadata; no script runner, path aliases, compiler options)*
- [ ] `PRJ-04` Bundle and dependency inspector
- [ ] `PRJ-05` Package explorer
- [ ] `PRJ-06` npm audit and license report
- [ ] `PRJ-07` Git panel
- [ ] `PRJ-08` Workspace profiles
- [ ] `PRJ-09` Portable mode
- [ ] `PRJ-10` Recent workspaces and pins *(partial: single persisted cwd plus recent files in Quick Open; no workspace list/full-state restore or workspace pins)*
- [ ] `PRJ-11` Drag/drop files and folders *(drag-drop explicitly disabled in `lib.rs:154`)*
- [ ] `PRJ-12` File watcher + run on change

### F. Sharing, teaching and collaboration (9)
- [x] `SHR-01` Shareable `.jssandbox` snapshot — **Done (Phase 8, 2026-12-26):** version-2 snapshots add workspace tabs, validated settings subset, environment profiles/variables (secrets `[REDACTED]`) and optional output; export toggles sections with live preview and import restores tabs/settings/non-secret environment/recorded output or replays (`lib/capsule.ts`, `BugCapsuleDialog`, `CapsuleImportDialog`). Notebook mode does not exist yet.
- [ ] `SHR-02` Gist/GitHub export
- [x] `SHR-03` Embed snippet/iframe — **Done (Phase 9, 2026-12-26):** Tools/palette **Generate embed code** compiles the snippet for Browser and builds a self-contained sandboxed `<iframe srcdoc>` embed document with preview, console capture and no external requests; `EmbedDialog` shows a live preview, output and copyable code (`lib/embed.ts`, `EmbedDialog`, `App.tsx`).
- [x] `SHR-04` Copy run as Markdown — **Done (Phase 8, 2026-12-26):** Console **Copy MD** and Run history **Copy as Markdown** produce code, output, runtime, timing, workspace, environment keys, optional timeline and lab results with secrets redacted (`lib/markdown.ts`, `ConsolePane`, `RunsPanel`).
- [ ] `SHR-05` Screenshot/GIF capture
- [ ] `SHR-06` Local network live share
- [ ] `SHR-07` Import from CodePen/JSFiddle/StackBlitz
- [x] `SHR-08` Share preview and redaction — **Done (Phase 7 overlap, 2026-12-26):** the Bug Capsule dialog renders the exact `.jssandbox` JSON payload after redaction with editable reproduction notes and explicit Save/Cancel before writing (`BugCapsuleDialog`, `lib/redact.ts`); future share/export actions should reuse this review step.
- [ ] `SHR-09` Teaching pack export

### G. AI that is different (10)
- [x] `AI-01` Inline diff apply — **Done (Phase 7, 2026-12-26):** assistant code responses render an inline line diff with per-hunk Accept/Reject, Replace/Append, opt-in auto-apply and Undo last edit (`AssistantPanel`, `lib/diff.ts`, `App.tsx`).
- [x] `AI-02` Explain this run — **Done (Phase 9, 2026-12-26):** Console **Explain run**, assistant chip, Actions menu and palette build structured evidence (status, runtime, duration, code, output, timeline, marker, tests, benchmarks) and ask the assistant to explain what happened (`lib/runContext.ts`, `App.tsx`, `AssistantPanel`).
- [x] `AI-03` Fix from error + verify — **Done (Phase 9, 2026-12-26):** Error explainer **Fix with AI** and palette send the error/run evidence through the privacy guard; returned patch renders as inline diff and applying it reruns the snippet with a passed/failed verification banner in the assistant (`lib/runContext.ts`, `ErrorExplainerCard`, `AssistantPanel`, `App.tsx`).
- [ ] `AI-04` Generate tests + run
- [ ] `AI-05` Local model manager
- [ ] `AI-06` Streaming responses + stop *(explicitly a current limitation)*
- [ ] `AI-07` Context picker *(partial: include-code/errors checkbox only)*
- [x] `AI-08` Privacy guard — **Done (Phase 9, 2026-12-26):** every AI request runs through `lib/privacy.ts` before `aiChat`, redacting enabled Secret env values and common token patterns; the assistant shows findings, offers **Preview payload** and opens an exact redacted JSON payload preview for confirmation when secrets are detected (`AiPayloadPreviewDialog`, `AssistantPanel`, `App.tsx`). API keys remain backend-only.
- [ ] `AI-09` Prompt library *(partial: suggestion chips only)*
- [ ] `AI-10` Conversation history *(partial: in-memory only, lost on reload)*

### H. Extensibility and automation (9)
- [x] `EXT-01` Command palette — **Done (Phase 7, 2026-12-26):** `Ctrl/Cmd+Shift+P`/`F1` fuzzy-search commands, settings sections, themes, saved snippets and actions (`CommandPalette`, `lib/fuzzy.ts`, Tools menu, activity bar).
- [x] `EXT-02` Quick open — **Done (Phase 7, 2026-12-26):** `Ctrl/Cmd+P` fuzzy-opens tabs, saved snippets, recently opened files and open/browse actions (`QuickOpen`, `useRecentFiles`).
- [ ] `EXT-03` GitHub Action / CI recipe
- [ ] `EXT-04` User scripts/macros
- [ ] `EXT-05` URL scheme/deep links
- [ ] `EXT-06` Local automation API
- [ ] `EXT-07` Scheduled snippets
- [ ] `EXT-08` Keybinding editor
- [ ] `EXT-09` Custom runtime adapters

### I. UX, accessibility and platform (12)
- [ ] `UX-01` Zen/focus mode
- [ ] `UX-02` Split editor / tab groups
- [ ] `UX-03` Detachable panels / multi-window
- [ ] `UX-04` Custom layouts
- [x] `UX-05` High contrast and reduced motion — **Done (Phase 9, 2026-12-26):** Appearance settings add persisting **High contrast** and **Reduce motion** toggles mapped to root data attributes; CSS overrides contrast variables/focus outlines/forced-colors and honours OS `prefers-reduced-motion` (`lib/accessibility.ts`, `useSettings`, `SettingsDialog`, `styles.css`, `App.tsx`).
- [x] `UX-06` Screen reader and keyboard audit — **Done (Phase 8, 2026-12-26):** focus traps with focus restore in Modal/Command Palette/Quick Open, roving-tabindex tabs with arrow/Home/End/F2 keys, `Ctrl/Cmd+Tab` and `Ctrl/Cmd+1..9` tab switching, skip link, labelled controls and visible focus outlines (`useFocusTrap`, `Modal`, `TabStrip`, `CommandPalette`, `QuickOpen`, `App.tsx`, `styles.css`).
- [ ] `UX-07` Localization
- [ ] `UX-08` VS Code theme/font import
- [ ] `UX-09` Tray and global hotkey
- [ ] `UX-10` Breadcrumbs and symbol outline
- [ ] `UX-11` Inline color picker/image preview
- [x] `UX-12` Crash recovery — **Done (Phase 7, 2026-12-26):** tabs persist and a debounced active-tab output/timeline snapshot (`jssandbox:crash-session.v1`) restores after reload when tab and code match (`App.tsx`, `useRunner.restoreSnapshot`); no notebook mode exists yet.

### J. Trust and local-first (6)
- [x] `TRU-01` Secret environment variables — **Done (Phase 7, 2026-12-26):** per-variable Secret toggle masks the UI input; enabled secret values (3+ chars) are redacted in live output/timeline, run history and bug capsules; capsule env values are always `[REDACTED]` and standalone HTML omits env values (`lib/redact.ts`, `SettingsDialog`, `useEnvVars`, `App.tsx`). Values remain local plaintext at rest and reach snippets at runtime (documented in README).
- [ ] `TRU-02` Audit log
- [ ] `TRU-03` Package safety check
- [ ] `TRU-04` Encrypted workspace vault
- [x] `TRU-05` Full data export/import — **Done (Phase 8, 2026-12-26):** Settings → Data exports every `jssandbox:` local-storage entry into one `jssandbox-backup` JSON archive; import validates, shows a summary confirmation dialog, replaces local keys and reloads (`lib/backup.ts`, `BackupImportDialog`, `SettingsDialog`, `App.tsx`). AI keys stay in the OS keychain.
- [x] `TRU-06` Offline indicator and guarantees — **Done (Phase 9, 2026-12-26):** status-bar Online/Offline chip opens an offline guarantees dialog listing offline capabilities and network dependencies; AI drawer/settings, NPM panel and Settings show offline labels; update checks skip network with a clear message while local work remains available (`lib/offline.ts`, `useOnlineStatus`, `StatusBar`, `OfflineInfoDialog`, `AssistantPanel`, `SettingsDialog`, `PackagesPanel`, `AiSettingsPanel`).

### K. Learning and community (5)
- [x] `LRN-01` Guided tours — **Done (Phase 9, 2026-12-26):** six-step interactive tour highlighting editor, Run, Console toolbar, Run history, AI assistant and menu/palette; first-run status-bar **Take a tour** invite plus Help menu/palette entry; completion/dismissal persists in `jssandbox:tours.v1` (`lib/tours.ts`, `GuidedTour`, `StatusBar`, `App.tsx`).
- [ ] `LRN-02` JS Gym / daily challenge
- [ ] `LRN-03` Algorithm visualizer
- [ ] `LRN-04` Concept cards
- [ ] `LRN-05` Snippet gallery

### Definition of done (per roadmap)
- [ ] Happy path and empty/loading/error states designed
- [ ] Keyboard accessible, visible focus, sensible shortcuts
- [ ] Works offline or clearly labels network dependency
- [ ] Persists and restores across restart
- [ ] Secrets redacted in logs, capsules and exports
- [ ] Covered by smoke or focused unit test
- [ ] README and CHANGELOG updated
- [ ] Screenshot or GIF captured for release notes

---

## 8. Verified OK (no action needed)

- [x] `npm run typecheck` passes (includes version consistency across `package.json`, `package-lock.json`, `tauri.conf.json`, `Cargo.toml`, `Cargo.lock`, `README.md`, `LICENSE`, `docs/update-feed.example.json`, engine manifest).
- [x] All 20 themes declared in `types.ts` exist in `monaco-setup.ts` (via presets or CSS-derived themes) and `styles.css`; `isLightTheme` matches Daylight only.
- [x] All README image/file references exist in `docs/` (screenshots, `update-feed.example.json`).
- [x] 45 AI provider presets exist (README claim “more than 40” is accurate).
- [x] External link scheme validation (`http/https/mailto`) is consistent in `files.rs`, `lib.rs` and update notifications.
- [x] Browser preview iframe has `sandbox` without `allow-same-origin`, matching README privacy statement.
- [x] 3.0.0 version is consistent across project metadata.
- [x] Sponsor UI in the working tree matches README claims (title bar, Help → Sponsor, About page), `.github/FUNDING.yml` exists, and `docs/sponsor.png` is linked from README.
- [x] P2 runtime smoke in the rebuilt debug app confirmed `console.table` renders a table, `//?` magic comments log values, final variable initializers retain their value in async callbacks, and the Sponsor screenshot renders.
- [x] Phase 4 checks: `cargo test --lib` passes 10 tests (update URL/checksum parsing, asset selection, conditional exports, provider keys, env flags); `scripts/prepare-node.mjs` passes `node --check` and rejects a deliberately corrupted archive against nodejs.org `SHASUMS256.txt`; `scripts/check-*.mjs` HTTP mock update feeds set the explicit insecure-update override and include checksums/digests.
- [x] Phase 4 CSP runtime check in the rebuilt debug app: main-window external `fetch('https://example.com/')` is blocked by the `connect-src` CSP, while the browser preview runs `new Function('return 40 + 2')()`, fetches a local HTTP server, renders DOM, and the Node runtime plus Tauri app commands still work.
- [x] Phase 5/7/8/9 local checks: `npm run lint` passes (typecheck + 10 instrumentation cases + `cargo fmt --check` + `cargo clippy --all-targets -- -D warnings`); `npm test` passes 28 JS tests (compiler + Phase 7/8/9 library helpers); `npm run test:rust` passes 25 Rust tests; `npm run check:list` lists 43 checks and `npm run check -- versions compiler-instrumentation browser roadmap-p0 proof-wave growth-wave` passes through the runner; `npm run smoke` passes (debug build + smoke script). The GitHub Actions workflow mirrors these local checks plus `npm run smoke` on Windows; it has been validated by file review and local equivalent commands, not yet by a remote Actions run.
- [x] Phase 7 P0-wave runtime check (`scripts/check-roadmap-p0.mjs`) in the rebuilt debug app: secret env value is shown as `[REDACTED]` in console output and absent from `jssandbox:runs.v1`; reload restores the code and output (crash recovery); Timeline lists expression rows; Run history restores code, persists a pin and shows diff columns; Console search/regex filter, repeated-log grouping and clear-group work; Bug Capsule preview redacts env values; Quick Open lists results; clicking the editor gutter toggles a `//?` logpoint. Unit tests cover line diff/hunk apply, redaction, standalone HTML template, capsule parsing and fuzzy scoring. The standalone HTML output was also opened offline in Edge (headless): Preview rendered the DOM, Output captured the console log and result, Code view displayed the source, and no network requests were made.
- [x] Phase 8 Proof-wave runtime check (`scripts/check-proof-wave.mjs`) in the rebuilt debug app: Node and Browser lab tests/benchmarks produce pass/fail rows, expected-vs-actual output, gutter markers, Run current filtering, benchmark tables and saved baselines; snapshots save, diff and update; the error explainer opens with a runnable suggestion; the value inspector expands circular/Map/Set/typed-array values; the runtime matrix completes all three runtimes, records runs and diffs outputs; regression pins re-check in isolation and pass; environment profiles switch base URLs/variables per run; Copy MD produces a Markdown block; a version-2 `.jssandbox` workspace snapshot saves, imports and restores tabs/settings/non-secret environment; focus trap, focus restore, roving tabs and visible focus pass; full backup export/import restores data after a summary dialog and reload. Unit tests cover the new libraries and graph redaction.
- [x] Phase 9 Growth-wave runtime check (`scripts/check-growth-wave.mjs`) in the rebuilt debug app: online/offline chip and guarantees dialog, offline banners in AI settings/NPM and update messaging; high-contrast/reduced-motion toggles update persisted settings and root data attributes/CSS variables; guided tour skip/finish persist; embed dialog renders a live sandboxed preview and self-contained iframe code; privacy guard detects fake provider key + Secret env value, redacts them from the exact payload preview and mock-server request; Explain run sends full run evidence and renders a mock explanation; Fix with AI renders inline diff, applies the patch, reruns and shows `Fix verified`; file-backed tab reloads an external disk change, shows dirty state after local edits, auto-saves when enabled and clears dirty state; full unit coverage added for the new libraries. The debug checks listed above plus `growth-wave` all pass.

---

## Suggested execution order

1. **P0 bugs — completed 2026-12-26**: final-variable instrumentation, magic comment evaluation, AI key namespace collision, AI auto-apply opt-in + undo.
2. **P1 correctness/silent failures + docs — completed 2026-12-26**: hybrid preview clear, browser preview on compile error, run-start error surface, package-types error UI/stale libs, subpath conditional exports, package list on cancel/failure, hybrid labels, migration markers, Settings 24h note, System-mode palette highlight, README error-isolation/stats/AtlasGit fixes.
3. **P2 polish/consistency/docs/release — completed 2026-12-26**: console.table, Show Undefined/React hint/About copy, AI model list reset, Linux rpm, format.ts, legacy Rust cleanup, platform tooltips, diagnostics dedupe, README security/limitations/checks wording, Settings reset move, CHANGELOG Sponsor entries, sponsor screenshot and README cleanup.
   - Verified with `npm run typecheck`, `npm run check:instrumentation` (9 cases), `cargo test --lib` (3 tests), `npm run build:debug`, and a Playwright runtime smoke (magic comment + table + final-initializer value + sponsor screenshot).
4. **Security hardening (Phase 4) — completed 2026-12-26**: HTTPS-only update feeds/downloads + SHA-256 verification, opt-in fail-closed secrets (`JSSANDBOX_REQUIRE_SECURE_SECRETS=1`), Node.js download checksum verification via `SHASUMS256.txt`, and Tauri CSP enforcement with a scoped browser-preview exception.
   - Verified with `npm run typecheck`, `npm run check:instrumentation` (9 cases), `cargo test --lib` (10 tests), `npm run build:debug`, and the runtime CSP check above.
5. **Tests, lint & CI (Phase 5) — completed 2026-12-26**: added JS compiler tests (`npm test`), expanded Rust tests to 25, added `lint`/`fmt:check`/`clippy` gates, wired the 40 `check-*.mjs` scripts through `scripts/run-checks.mjs` (`check`, `check:all`, `check:packaged`, `check:list`), and added `.github/workflows/ci.yml` (Linux checks + Windows smoke).
   - Verified with `npm run lint`, `npm run test:all`, `npm run check:list`, `npm run check -- versions compiler-instrumentation browser`, `npm run build:debug`, and `npm run smoke`.
6. **Release hygiene (Phase 6) — completed 2026-12-26**: committed the P0–P4 working tree as `8f03354`, committed Phase 5/6 changes separately, and left no uncommitted source changes or generated artifacts.
7. **Roadmap P0 wave (Phase 7) — completed 2026-12-26**: implemented `SIG-01..04`, `DBG-01..03`, `EXT-01/02`, `AI-01`, `TRU-01` and `UX-12` with Rust IPC support, focused unit tests, an E2E roadmap check, and README/CHANGELOG/ROADMAP/checklist updates. Follow-up overlap audit (2026-12-26) marked `SHR-08` as satisfied by the Bug Capsule redaction preview and annotated remaining partial groundwork (`SHR-01`, `SHR-03`, `SHR-04`, `TST-06`, `DBG-04`, `AI-08`, `PRJ-03`, `PRJ-10`, `UX-05`, `UX-06`).
   - Verified with `npm run typecheck`, `npm run test:all` (11 JS + 25 Rust tests), `npm run check:instrumentation` (10 cases), `npm run lint`, `npm run build:debug`, `npm run check -- versions compiler-instrumentation browser roadmap-p0` and `npm run smoke`.
8. **Proof wave (Phase 8) — completed 2026-12-26**: implemented `SIG-05`, `SIG-06`, `TST-01/06/09`, `DBG-04/08`, `SHR-01/04`, `API-09`, `UX-06` and `TRU-05` with Rust runner event plumbing, 11 new JS tests, `scripts/check-proof-wave.mjs`, and README/CHANGELOG/ROADMAP/checklist updates.
   - Verified with `npm run typecheck`, `npm test` (22 tests), `npm run test:rust` (25 tests), `npm run check:instrumentation` (10 cases), `npm run lint`, `npm run build:debug`, `npm run check -- proof-wave`, and the existing debug-build E2E checks (`browser`, `roadmap-p0`, `features`, `settings-parity`, `settings-behavior`, `persistence`, `menu-actions`, `parity`, `editor`).
9. **Growth wave (Phase 9) — completed 2026-12-26**: implemented `AI-02`, `AI-03`, `AI-08`, `PRJ-01`, `SHR-03`, `LRN-01`, `UX-05` and `TRU-06` with 6 new JS tests, `scripts/check-growth-wave.mjs`, and README/CHANGELOG/ROADMAP/checklist updates.
   - Verified with `npm run typecheck`, `npm test` (28 tests), `npm run test:rust` (25 tests), `npm run check:instrumentation` (10 cases), `npm run lint`, `npm run build:debug`, `npm run check -- growth-wave` and the existing exe E2E suite checks (`versions`, `compiler-instrumentation`, `browser`, `roadmap-p0`, `proof-wave`, `features`, `settings-parity`, `settings-behavior`, `persistence`, `menu-actions`, `parity`, `editor`).
10. **Roadmap remaining (open)**: 83 of 116 roadmap items remain unchecked; the next suggested theme is Chatbook (`SIG-07`, `NB-01/02/03/06`, `AI-04`, `SHR-02`) or the Workbench (`SIG-08`, `PRJ-02/03/05`).
