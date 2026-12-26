# JsSandbox Feature Roadmap

### From a RunJS-style scratchpad to a run-centric JavaScript workbench

JsSandbox already matches the core scratchpad loop: instant evaluation, Node.js, Browser and Hybrid runtimes, TypeScript/JSX, npm, snippets, themes and an AI assistant. Matching more of that loop will not make the app memorable.

The opportunity is to own a different unit of work: **the run**.

Most scratchpads treat a snippet as the unit. JsSandbox can treat **one execution** as a first-class object. Every run has code, runtime, output, timing, environment and history. Every feature then becomes a verb on a run: replay it, diff it, test it, benchmark it, explain it, package it, publish it.

> **Positioning:** the local-first JavaScript workbench that shows you what your code did, proves that it works, and lets you share the run.

This is a differentiation document, not a clone checklist. Keep JsSandbox's own identity, implementation and visual language.

---

## How to use this file

- Change `[ ]` to `[x]` when a feature ships, then append the release or PR next to it.
- **Priority:** `P0` next, `P1` strong candidate, `P2` later, `P3` moonshot / park.
- **Effort:** `S` under a week, `M` 1–3 weeks, `L` 1–2 months, `XL` multi-month.
- **Unique:** `1–2` expected/parity, `3` better execution, `4` uncommon, `5` category-defining.
- Ship one `P0` area before opening another. A short, polished differentiator beats ten half-finished panels.
- Delete anything that stops fitting. The roadmap is a menu, not a contract.

## Where the whitespace is

| Capability | Scratchpad baseline | JsSandbox opportunity |
| --- | --- | --- |
| Run history | Output is replaced on the next run | Time Machine, run diff, restore, replay |
| Debugging | Console and `console.log` | Expression timeline, network/DOM inspectors, deterministic replay |
| Verification | Eyeball the output | Built-in tests, benchmarks, runtime matrix |
| Sharing | Copy code or a screenshot | Bug Capsule, standalone HTML, notebook export |
| Projects | One file or one tab at a time | Folder-backed project mode, templates, bundle inspector |
| Safety | Node code runs with full user privileges | Safe Mode, secret redaction, audit log |
| Extensibility | Closed desktop app | CLI, local automation API, plugin API |

## Use cases this unlocks

1. **Bug triage:** import a Bug Capsule, replay the exact run, inspect the trace, diff it against a fix.
2. **Runtime confidence:** run one snippet in Node, Browser and Hybrid and see exactly what differs.
3. **Algorithm choice:** benchmark two implementations in the same table, with p50/p95 and memory.
4. **Teaching and handoff:** turn a conversation into a Chatbook, present it, export it as HTML.
5. **Safe exploration:** run an unfamiliar script with filesystem/network permissions and an audit trail.
6. **Idea to project:** promote a scratchpad into a folder-backed project without rewriting it.

---

## Start here: the first 12

If you only build one wave, build this one. It creates the run-centric foundation and several visible wins.

1. **SIG-01 Run Time Machine** — make every run durable.
2. **SIG-02 Run Diff** — compare two runs or two code versions.
3. **SIG-03 Bug Capsule** — share a reproducible run instead of a screenshot.
4. **SIG-04 Standalone HTML Export** — publish a runnable artifact.
5. **DBG-01 Expression timeline** — see what each top-level expression did.
6. **DBG-02 Logpoints + Magic Comments** — inspect values without editing code.
7. **DBG-03 Console search and filters** — make long output usable.
8. **EXT-01 Command palette** — one entry point for every action.
9. **EXT-02 Quick open** — jump to tabs, files and snippets.
10. **AI-01 Inline diff apply** — review AI changes before they touch the editor.
11. **TRU-01 Secret environment variables** — keep keys out of logs and exports.
12. **UX-12 Crash recovery** — restore unsaved work after a crash or forced restart.

**Status (2026-12-26):** all 12 P0-wave items below are shipped in the Unreleased release, and the Bug Capsule redaction preview also satisfies `SHR-08`. The 12-item Proof wave (`SIG-05`, `SIG-06`, `TST-01/06/09`, `DBG-04/08`, `SHR-01/04`, `API-09`, `UX-06`, `TRU-05`) and the 8-item Growth wave (`AI-02/03/08`, `PRJ-01`, `SHR-03`, `LRN-01`, `UX-05`, `TRU-06`) are shipped as well; 83 roadmap items remain open.

The Proof and Growth waves are complete. The next suggested theme is Chatbook (`SIG-07`, `NB-01/02/03/06`, `AI-04`, `SHR-02`) or the Workbench (`SIG-08`, `PRJ-02/03/05`).

---

## Signature bets

These are the features that would make JsSandbox recognisably its own. Each is written as an MVP, not a final spec.

### Run lifecycle

- [x] **SIG-01 · Run Time Machine** — Never lose a run again. `P0` · `M` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: every completed run is recorded with code, language, runtime, cwd, environment keys, duration, package-manifest hash, console entries and timeline (`useRunHistory`, `RunsPanel`); the last 50 unpinned runs plus all pinned runs persist in `localStorage` (`jssandbox:runs.v1`), with inspect, restore code/output, pin, delete and clear controls.
  - Every execution is a snapshot: code, language, runtime, working directory, environment keys, console events, results, errors, duration and a package-manifest hash.
  - **MVP:** persist the last 50 runs; a "Runs" sidebar with timestamp, runtime and status; select to view exact output; restore code; pin and delete; clear all.
  - **Why it wins:** scratchpads overwrite the previous output. History is the foundation for diff, replay, capsules and coverage.
  - **Technical fit:** renderer state plus a Tauri store; the engine already emits structured events.
  - **Done when:** selecting a run from 20 runs ago shows its exact output and restores its code, and pinned runs survive a restart.

- [x] **SIG-02 · Run Diff** — See exactly what changed between two runs. `P0` · `M` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Run history → Run diff compares two runs or the current editor (`RunsPanel`, `lib/diff.ts`), showing side-by-side code and output diffs with highlighted added/removed lines, a timing delta and a copy summary.
  - Compare two runs, or the current editor against a saved run.
  - **MVP:** pick two runs; side-by-side code and output diff; highlight added/removed console lines, result changes and timing delta; copy a summary.
  - **Why it wins:** most tools only show the latest output. Diffing executions is a real debugging workflow.
  - **Technical fit:** Monaco diff editor or a text-diff library; normalize ANSI codes and timestamps.
  - **Done when:** changing one expression shows precisely which output line changed.

- [x] **SIG-03 · Bug Capsule** — Share a bug as a reproducible run, not a screenshot. `P0` · `M` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Tools → Export Bug Capsule previews a `.jssandbox` JSON payload with app/runtime/platform versions, settings, workspace `package.json`/lockfile, redacted environment keys, code, recorded output/timeline and reproduction notes (`lib/capsule.ts`, `BugCapsuleDialog`); import parses it, shows a summary, and either opens the tab with its recorded output or replays the run (`CapsuleImportDialog`).
  - Contents: code, app/runtime versions, platform, relevant settings, `package.json`/lockfile, environment keys with redacted values, console/events, optional network and audit trace, and reproduction notes.
  - **MVP:** export a `.jssandbox` JSON/zip with a redaction preview; import opens a tab and optionally replays the run.
  - **Why it wins:** turns a bug report into an executable artifact. Works offline and needs no account.
  - **Technical fit:** Tauri file dialog and zip support; reuse app info and existing run events.
  - **Done when:** a capsule exported on one machine imports on another and reproduces the same output/error without leaking secrets.

### Publishing

- [x] **SIG-04 · Standalone HTML Export** — Turn a browser run or notebook into one runnable HTML file. `P0` · `M` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Tools → Export Standalone HTML compiles the current snippet through the browser bundle path and inlines it into a self-contained offline HTML file (`lib/exportHtml.ts`) with Preview, Code and Output toggles and console/result capture; after saving it reveals the file in the folder (`revealPath`).
  - **MVP:** bundle the current Browser snippet with esbuild, inline it into a self-contained HTML file, include a code/output toggle, and offer download or reveal-in-folder.
  - **Why it wins:** scratchpads are destinations; JsSandbox can produce publishable artifacts for docs, demos and bug reports.
  - **Technical fit:** reuse the existing browser bundle path and an HTML template.
  - **Done when:** the exported file opens offline in a normal browser and produces the same output.

- [x] **SIG-05 · Test & Benchmark Lab** — Stop eyeballing output. `P0` · `L` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Node.js and Browser runners expose inline `test()`/`it()`/`describe()`/`expect()` and `bench()` harnesses that emit structured lab events; the Console Tests and Bench tabs show pass/fail rows with expected vs actual, gutter markers on failing/passing lines, Run all, Run current (cursor line), Watch mode, benchmark ops/sec/p50/p95/memory tables, saved baselines and copyable Markdown reports (`engine/runner.ts`, `webview.html`, `compiler.ts`, `LabPanel`, `lib/lab.ts`).
  - Inline `test()` / `expect()` with pass/fail gutter markers and a test panel; run current, run all and watch mode.
  - Inline `bench()` with warmup, iterations, ops/sec, p50/p95, memory and a comparison table for two or more implementations.
  - **MVP:** Node runtime first; Browser runtime second; structured results in the panel and a copyable Markdown report.
  - **Why it wins:** scratchpads are for trying code; a built-in test/bench loop makes JsSandbox a verification tool.
  - **Technical fit:** a small engine harness that emits structured test/benchmark events; Node `perf_hooks`; Browser `performance`.
  - **Done when:** a failing test marks the exact line and shows expected vs actual, and two algorithms can be compared in one table.

- [x] **SIG-06 · Runtime Matrix** — Run one snippet in Node, Browser and Hybrid, then see what differs. `P1` · `L` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: **Run runtime matrix** (command palette, Actions menu) runs the active snippet sequentially in isolated Node.js, Browser and Hybrid runtimes, records each run in Run history, shows status/output/duration cards, static capability warnings for DOM/Node/require/built-ins, a two-runtime output diff and a copyable Markdown report (`RuntimeMatrixDialog`, `lib/headlessRun.ts`, `lib/matrix.ts`).
  - **MVP:** a "Run matrix" action; sequential execution; a matrix of status, output, error and duration per runtime; a diff view; capability warnings such as `document` or `fs` being unavailable.
  - **Why it wins:** existing tools make you switch runtimes manually. Side-by-side comparison is a new workflow.
  - **Technical fit:** the three runtimes already exist; run them sequentially and aggregate events.
  - **Done when:** a snippet using both `document` and `process` shows exactly which runtime supports each and why the others failed.

### Understanding and growth

- [ ] **SIG-07 · Chatbook** — A conversation that becomes a runnable notebook. `P1` · `XL` · `Unique 5/5`
  - Mix Markdown explanations and runnable code cells; each AI answer can add a prose cell plus a code cell; outputs stay attached to their cell.
  - **MVP:** "Turn chat into notebook" from the AI drawer; edit/reorder/delete cells; run cell, run above, run all; save and export.
  - **Why it wins:** AI chat and notebooks are usually separate. Chatbook keeps the explanation, code and output together and makes the conversation reproducible.
  - **Technical fit:** a notebook document model plus parsing fenced code blocks; later, structured tool calls for reliable cells.
  - **Done when:** a three-turn chat becomes a six-cell notebook that runs top-to-bottom, survives restart and exports to HTML.

- [ ] **SIG-08 · Project Mode** — Grow a scratchpad into a folder-backed project without leaving the app. `P2` · `XL` · `Unique 4/5`
  - **MVP:** open a folder; file tree; create/rename/delete; open files in tabs; choose an entry point; run it; resolve relative imports; read `package.json`.
  - **Why it wins:** scratchpads stop at one file. Project Mode bridges experimentation and the real codebase.
  - **Technical fit:** Tauri filesystem commands, a file watcher, esbuild's existing working-directory resolution; tabs already support `filePath`.
  - **Done when:** a two-file project with a relative import runs and saves changes back to disk.

### Trust and platform

- [ ] **SIG-09 · Safe Mode** — Explore untrusted snippets without giving them the whole machine. `P2` · `XL` · `Unique 5/5`
  - **MVP:** opt-in per run; filesystem read/write allow-list; network origin allow-list; block `child_process` and workers; CPU/memory/time caps; a clear prompt on violation; audit log.
  - **Why it wins:** most desktop playgrounds run Node with full user privileges. A permission model is a trust differentiator.
  - **Technical fit:** Node's permission model where available, plus preload guards for network; Rust supervisor for limits.
  - **Done when:** a snippet that tries to read the user's home directory is blocked with a clear prompt, while an allowed folder works normally.

- [ ] **SIG-10 · CLI** — Run the same snippets and tests from a terminal or CI. `P2` · `L` · `Unique 5/5`
  - **MVP:** `jssandbox run <file>`, `jssandbox test <file>`, `jssandbox bench <file>`, `--runtime`, JSON output and meaningful exit codes.
  - **Why it wins:** scratchpad work becomes automatable and reviewable. It also makes the run model useful outside the desktop UI.
  - **Technical fit:** reuse the existing compiler and runner; package a Node CLI.
  - **Done when:** a snippet that passes in the app passes in CI with the same output and exit code.

- [ ] **SIG-11 · Plugin API** — Let users add commands, panels, transformers, exporters and themes without forking. `P3` · `XL` · `Unique 5/5`
  - **MVP:** typed manifest; sandboxed worker; hooks for commands, code transforms, exporters and theme tokens; local plugin folder; enable/disable and reload.
  - **Why it wins:** open-source extensibility is something a closed scratchpad cannot match.
  - **Technical fit:** worker plus message bus; capability-scoped API; never expose Tauri commands directly.
  - **Done when:** a sample plugin adds a "Sort selected lines" command and a custom exporter.

---

## Backlog by area

### A. Execution and debugging

- [x] **DBG-01 · Expression timeline** — See each top-level expression's status, duration, output and error; click a row to jump to its line. `P0` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: compiler instrumentation emits `__JSSANDBOX_TIMELINE__` records (line, status, duration, output) for Node.js, Browser and hybrid runs; the Console Timeline tab (`ConsolePane`) lists rows and clicking one reveals/focuses the editor line.
- [x] **DBG-02 · Logpoints + Magic Comments** — Click the gutter to log any expression, and support a comment form such as `//? value` without editing `console.log`. `P0` · `S` · `Unique 2/5` (parity, high value) · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: `//? expression` and bare `//?` magic comments evaluate across Node.js, Browser and hybrid runs; the editor adds gutter logpoint glyphs and clicking a line's gutter toggles a `//?` comment without editing `console.log` statements (`EditorPane`, `compiler.ts`).
- [x] **DBG-03 · Console search and filters** — Filter by text, regex, level, runtime or run; pin entries; group repeated logs; clear one group. `P0` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Console toolbar (`ConsolePane`) provides text/regex and level filters over the current run's output, entry pinning, repeated-log grouping, clear-group, copy, line jump and timeline/console switching; earlier runs are inspected in Run history/Run diff.
- [x] **DBG-04 · Error explainer** — Plain-language cause, likely fix, relevant docs link and a "try this" snippet; offline rules first, optional AI second. `P1` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: error entries in the Console expose **Explain this error**, opening an offline rule-based card with cause, likely fixes, MDN/Node docs link and a runnable suggestion that can be copied or opened in a new tab (`lib/errorExplainer.ts`, `ErrorExplainerCard`, `ConsolePane`); rules cover nullish property reads, undefined identifiers, const assignment, recursion, JSON, syntax, modules, DOM/Node globals, network and constructor errors.
- [ ] **DBG-05 · Async inspector** — Visualize pending promises, timers, intervals and event-loop phases; click a pending task to see its creation stack. `P1` · `L` · `Unique 5/5`
- [ ] **DBG-06 · Network inspector** — Capture every `fetch`/XHR/WebSocket from a run with URL, status, headers, body, size and timing; replay a request. `P1` · `L` · `Unique 4/5`
- [ ] **DBG-07 · DOM inspector + element picker** — Hover/select an element in the preview, inspect computed styles, edit live and copy a selector. `P1` · `M` · `Unique 4/5`
- [x] **DBG-08 · Value inspector 2.0** — Expandable object graph with circular references, `Map`/`Set`/typed arrays, lazy loading and custom formatters. `P1` · `M` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: console logs and results carry a bounded, JSON-safe value graph (`shared/inspect.ts`, duplicated for the Browser runner) rendered by `ValueInspector` as expandable branches on demand, with circular-reference leaves, `Map`/`Set`/typed-array/ArrayBuffer/DOM/Error/Date/RegExp/Promise nodes, truncation badges and custom formatters via `Symbol.for('jssandbox.inspect')` or Node's `util.inspect.custom`; secret redaction also walks the graph.
- [ ] **DBG-09 · Step debugger** — Breakpoints, step in/over/out, call stack, scopes, watches and hover evaluation. `P2` · `XL` · `Unique 4/5`
- [ ] **DBG-10 · Exception breakpoints** — Pause on caught or uncaught exceptions and inspect state before the stack unwinds. `P2` · `L` · `Unique 4/5`
- [ ] **DBG-11 · Coverage map** — Line and branch coverage for the current run; highlight uncovered lines; export a report. `P2` · `L` · `Unique 4/5`
- [ ] **DBG-12 · Deterministic replay** — Freeze `Date`, `Math.random`, crypto and network responses; set a seed; replay a run exactly. `P2` · `L` · `Unique 5/5`
- [ ] **DBG-13 · Performance profile** — CPU flame chart, slowest expressions, frame timing and memory growth for a run. `P3` · `XL` · `Unique 5/5`

### B. Notebook and documentation

- [ ] **NB-01 · Notebook mode** — Mix Markdown and runnable cells, reorder cells and keep output attached to each cell. `P1` · `L` · `Unique 5/5`
- [ ] **NB-02 · Cell controls** — Run cell, run above, run all, cancel and clear; dependency-aware ordering. `P1` · `M` · `Unique 4/5`
- [ ] **NB-03 · Notebook export** — Markdown, standalone HTML, PDF and a JSON notebook format. `P1` · `M` · `Unique 4/5`
- [ ] **NB-04 · Executable Markdown** — Run fenced code blocks inside a README or notes file with a per-block button. `P2` · `M` · `Unique 4/5`
- [ ] **NB-05 · Data cells** — Render arrays/objects as a sortable table, JSON tree or simple chart without leaving the notebook. `P2` · `M` · `Unique 4/5`
- [ ] **NB-06 · Presentation mode** — Full-screen, large type, step through cells, hide the desktop chrome. `P2` · `M` · `Unique 3/5`
- [ ] **NB-07 · Cell snapshots** — Pin expected output per cell; show a diff and pass/fail when it changes. `P2` · `M` · `Unique 4/5`
- [ ] **NB-08 · Notebook templates** — API exploration, data cleanup, algorithm notes, React prototype and teaching pack. `P2` · `S` · `Unique 3/5`
- [ ] **NB-09 · Comments and annotations** — Notes on a line or cell for teaching and code review. `P3` · `M` · `Unique 3/5`

### C. Testing and benchmarks

- [x] **TST-01 · Snapshot testing** — Save output snapshots, diff on change and update intentionally. `P1` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: one expected-output snapshot per tab persists in `jssandbox:snapshots.v1`; the Console snapshot chip and Snapshots panel compare the latest run output, show a side-by-side diff when it changes, and offer explicit Save / Update snapshot, restore snapshot code and delete actions (`useSnapshots`, `SnapshotsPanel`, `lib/snapshot.ts`).
- [ ] **TST-02 · AI test generation** — Generate edge cases from the selection or a run, review as a diff, then run immediately. `P1` · `M` · `Unique 4/5`
- [ ] **TST-03 · Property-based testing** — Integrate a fast-check-style runner with shrinking and a minimal counterexample. `P2` · `M` · `Unique 4/5`
- [ ] **TST-04 · API contract tests** — Validate JSON responses against a schema or TypeScript type and show the exact mismatch. `P2` · `M` · `Unique 4/5`
- [ ] **TST-05 · Test matrix** — Run the same tests in Node, Browser and Hybrid and compare pass/fail. `P2` · `L` · `Unique 5/5`
- [x] **TST-06 · Regression pins** — Pin input/output pairs for quick re-checks after a dependency or runtime change. `P1` · `S` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Run history's **Regression pins** tab lists pinned runs and adds **Re-check** / **Re-check all pins**; each pin reruns in isolation with the active environment profile, compares status and normalized output, and shows pass/fail with expected-vs-actual diff (`RunsPanel`, `lib/regression.ts`, `lib/headlessRun.ts`).
- [ ] **TST-07 · Coverage report** — Per-file/snippet coverage summary and a CI-friendly export. `P2` · `M` · `Unique 4/5`
- [ ] **TST-08 · Mutation testing lite** — Flip operators and literals to see whether tests catch the change. `P3` · `XL` · `Unique 5/5`
- [x] **TST-09 · Benchmark baselines** — Save baselines and compare across runs, machines or dependency versions. `P1` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: the Bench tab saves named baselines with runtime, app/Node version, platform and benchmark rows in `jssandbox:bench-baselines.v1`; selecting a baseline shows ops/sec deltas per benchmark with improved/regressed/same styling (`useBenchBaselines`, `LabPanel`, `lib/lab.ts`).
- [ ] **TST-10 · Test tags and filtering** — Tag tests as unit/integration/slow and run subsets. `P2` · `S` · `Unique 3/5`

### D. Data and APIs

- [ ] **API-01 · Request builder** — Method, URL, headers, body and auth; save requests into collections. `P1` · `L` · `Unique 4/5`
- [ ] **API-02 · Response explorer** — JSON tree, headers, cookies, timing and copy-as-fetch/TypeScript/Zod. `P1` · `M` · `Unique 4/5`
- [ ] **API-03 · cURL import/export** — Paste a cURL command to populate the request, or export the current request as cURL. `P1` · `S` · `Unique 3/5`
- [ ] **API-04 · JSON/CSV workbench** — Import, view as a table, transform with JavaScript and export. `P1` · `M` · `Unique 4/5`
- [ ] **API-05 · GraphQL explorer** — Schema introspection, query editor, variables and response viewer. `P2` · `L` · `Unique 4/5`
- [ ] **API-06 · WebSocket/SSE console** — Connect, send messages, stream frames and reconnect automatically. `P2` · `M` · `Unique 4/5`
- [ ] **API-07 · Local mock server** — Define routes, fixtures, latency and status codes, then run snippets against it. `P2` · `L` · `Unique 5/5`
- [ ] **API-08 · SQLite playground** — Query a local SQLite database, show results in a table and import/export data. `P3` · `XL` · `Unique 5/5`
- [x] **API-09 · Environment profiles** — Dev/staging/prod variables and base URLs, switchable per run. `P1` · `M` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Settings → Environment manages named profiles with their own variables and Base URL (exposed as `API_BASE_URL` unless overridden), persisted in `jssandbox:env-profiles.v1` with the active profile mirrored to `jssandbox:env.v1`; switch profiles from Settings, the status-bar profile selector or the command palette before the next run (`useEnvVars`, `SettingsDialog`, `StatusBar`).
- [ ] **API-10 · Response-to-type generator** — Turn a JSON response into TypeScript interfaces or a Zod schema. `P1` · `S` · `Unique 4/5`

### E. Projects and packages

- [x] **PRJ-01 · Multi-file tabs on disk** — Dirty state, autosave, external change detection and save-as. `P1` · `L` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: file-backed tabs track a saved snapshot for dirty indicators in tabs, Save writes update it, an opt-in **Auto-save files** setting debounces writes, and polling plus window focus/visibility checks detect external disk changes (reload clean tabs, confirm before discarding dirty edits). `savedCode` persists with the tab state (`lib/files.ts`, `useTabs`, `TabStrip`, `App.tsx`).
- [ ] **PRJ-02 · Project templates** — React, Vue, Svelte, Node API, CLI, canvas and TypeScript library starters. `P1` · `M` · `Unique 4/5`
- [ ] **PRJ-03 · `package.json` / `tsconfig` awareness** — Scripts, path aliases, module resolution and compiler options. `P1` · `L` · `Unique 4/5` *(partial: workspace preview reads `package.json` + lockfiles and the npm panel reads dependency metadata; no script runner, path aliases or tsconfig compiler options)*
- [ ] **PRJ-04 · Bundle and dependency inspector** — Import graph, bundle sizes and tree-shaking impact for the current snippet. `P2` · `L` · `Unique 5/5`
- [ ] **PRJ-05 · Package explorer** — Search npm, compare versions, see size, types and browser/Node compatibility before installing. `P1` · `M` · `Unique 4/5`
- [ ] **PRJ-06 · npm audit and license report** — Vulnerabilities, install scripts, licenses and outdated packages in one view. `P2` · `M` · `Unique 4/5`
- [ ] **PRJ-07 · Git panel** — Status, diff, stage and commit for the current project. `P2` · `L` · `Unique 3/5`
- [ ] **PRJ-08 · Workspace profiles** — Separate work, personal and teaching sandboxes with quick switching. `P2` · `M` · `Unique 3/5`
- [ ] **PRJ-09 · Portable mode** — App and data on a USB drive with no install traces. `P2` · `M` · `Unique 5/5`
- [ ] **PRJ-10 · Recent workspaces and pins** — Reopen a workspace with its full state and pin favorites. `P1` · `S` · `Unique 2/5` *(partial: single persisted `cwd` plus recent files in Quick Open; no workspace list/full-state restore or workspace pins)*
- [ ] **PRJ-11 · Drag/drop files and folders** — Drop into the window to open or import. `P2` · `S` · `Unique 2/5`
- [ ] **PRJ-12 · File watcher + run on change** — Re-run the entry point or tests when a file changes. `P1` · `M` · `Unique 3/5`

### F. Sharing, teaching and collaboration

- [x] **SHR-01 · Shareable `.jssandbox` snapshot** — Code/notebook, settings subset, redacted environment and optional output in one file. `P1` · `M` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: `.jssandbox` version 2 adds workspace `tabs`/active tab, a validated 14-field settings subset, environment profiles/variables (secret values always `[REDACTED]`) and optional output/timeline; the export dialog toggles settings, environment, workspace tabs and output with a live redaction preview, while import offers Open tab only, Restore snapshot (tabs, settings, non-secret environment, recorded output) or Restore & replay (`lib/capsule.ts`, `BugCapsuleDialog`, `CapsuleImportDialog`, `App.tsx`). Notebook mode does not exist yet.
- [ ] **SHR-02 · Gist/GitHub export** — Push a snippet, notebook or project to a gist or repository. `P2` · `M` · `Unique 3/5`
- [x] **SHR-03 · Embed snippet/iframe** — Generate a read-only, runnable embed for docs, blogs or a portfolio. `P2` · `L` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Tools → Embed Snippet / command palette compiles the current snippet for the browser and generates a self-contained sandboxed iframe (`srcdoc` HTML with preview, console capture and `[RESULT]` hooks, no external requests); the dialog shows a live preview, captured console output and copyable embed code (`lib/embed.ts`, `EmbedDialog`, `App.tsx`).
- [x] **SHR-04 · Copy run as Markdown** — Code, output, runtime and timing in one paste-ready block. `P1` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: **Copy MD** in the Console toolbar and **Copy as Markdown** in Run history produce a paste-ready block with fenced code, output, runtime, language, status, duration, workspace, environment keys, optional timeline and lab results; secrets are redacted before copying (`lib/markdown.ts`, `ConsolePane`, `RunsPanel`).
- [ ] **SHR-05 · Screenshot/GIF capture** — Capture the preview or workspace, with optional annotations. `P2` · `M` · `Unique 3/5`
- [ ] **SHR-06 · Local network live share** — Pair with another machine on the LAN without an account. `P3` · `XL` · `Unique 5/5`
- [ ] **SHR-07 · Import from CodePen/JSFiddle/StackBlitz** — Paste a URL and import the code. `P3` · `M` · `Unique 3/5`
- [x] **SHR-08 · Share preview and redaction** — Inspect exactly what will be exported before sharing. `P1` · `S` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: the Bug Capsule dialog renders the exact `.jssandbox` JSON payload after redaction with editable reproduction notes and explicit Save/Cancel before any file is written (`BugCapsuleDialog`, `App.tsx`, `lib/redact.ts`). Future share/export actions should reuse the same review step.
- [ ] **SHR-09 · Teaching pack export** — Exercises, solutions and tests in one archive. `P2` · `M` · `Unique 4/5`

### G. AI that is different

- [x] **AI-01 · Inline diff apply** — AI changes appear as a diff with accept/reject per hunk and undo. `P0` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: assistant code responses render an inline line diff with per-hunk **Accept hunk** / **Reject** controls, whole-response Replace/Append actions, opt-in auto-apply and **Undo last edit** (`AssistantPanel`, `lib/diff.ts`, `App.tsx`).
- [x] **AI-02 · Explain this run** — Use the trace, output and error, not only the code, to explain what happened. `P1` · `M` · `Unique 5/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Console **Explain run**, the AI drawer's **Explain this run** chip, menu and palette build a structured evidence prompt (status, runtime, duration, code, console output, timeline, marker, tests, benchmarks) and send it through the privacy guard; the reply appears in the assistant (`lib/runContext.ts`, `handleExplainRun`).
- [x] **AI-03 · Fix from error + verify** — Propose a patch, rerun it and show whether the error is gone. `P1` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: the error explainer and palette offer **Fix with AI**, which sends the run evidence and error text through the privacy guard; returned code appears as an inline diff and accepting/applying it reruns the snippet, showing a passed/failed verification banner in the assistant with the resulting error if still failing (`lib/runContext.ts`, `AssistantPanel`, `App.tsx`).
- [ ] **AI-04 · Generate tests + run** — Produce edge-case tests from a selection or run and execute them immediately. `P1` · `M` · `Unique 4/5`
- [ ] **AI-05 · Local model manager** — Detect Ollama/LM Studio, show model sizes and an offline badge. `P2` · `M` · `Unique 3/5`
- [ ] **AI-06 · Streaming responses + stop** — Stream tokens and allow cancellation. `P1` · `M` · `Unique 2/5` (parity, UX)
- [ ] **AI-07 · Context picker** — Include files, snippets, errors and types; show a token estimate. `P1` · `M` · `Unique 4/5`
- [x] **AI-08 · Privacy guard** — Detect secrets, redact them before sending and preview the exact payload. `P1` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: every AI request (chat, explain run, fix error) runs through `lib/privacy.ts` before `aiChat`, redacting enabled Secret environment values and common token patterns (provider keys, GitHub/AWS/Slack/Google/JWT/Authorization headers/credential assignments); the assistant shows redaction counts, offers **Preview payload** and automatically opens an exact JSON payload preview for confirmation whenever redactions occur (`AiPayloadPreviewDialog`, `AssistantPanel`). API keys are never included in payloads.
- [ ] **AI-09 · Prompt library** — Reusable prompts for refactor, explain, regex, SQL and tests. `P2` · `S` · `Unique 3/5`
- [ ] **AI-10 · Conversation history** — Persist per tab/notebook, search and fork a conversation. `P2` · `S` · `Unique 3/5`

### H. Extensibility and automation

- [x] **EXT-01 · Command palette** — Fuzzy-search commands, settings, snippets and actions from one place. `P0` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: `Ctrl/Cmd+Shift+P` or `F1` opens `CommandPalette`, fuzzy-searching run/file/edit/navigation/view/tools/share commands, settings sections, themes, saved snippets and About (`lib/fuzzy.ts`, Tools menu, activity bar).
- [x] **EXT-02 · Quick open** — `Ctrl+P` for tabs, files and snippets. `P0` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: `Ctrl/Cmd+P` opens `QuickOpen` to fuzzy-jump to open tabs, saved snippets, recently opened files and open/browse actions; recent files persist in `localStorage` (`useRecentFiles`).
- [ ] **EXT-03 · GitHub Action / CI recipe** — A documented way to run JsSandbox snippets and tests in CI. `P2` · `M` · `Unique 4/5`
- [ ] **EXT-04 · User scripts/macros** — Save JavaScript macros that transform or run the current code. `P2` · `M` · `Unique 4/5`
- [ ] **EXT-05 · URL scheme/deep links** — `jssandbox://run?...` to open code from a browser or another tool. `P2` · `M` · `Unique 4/5`
- [ ] **EXT-06 · Local automation API** — A localhost endpoint that runs snippets and returns JSON for scripts and editors. `P3` · `L` · `Unique 5/5`
- [ ] **EXT-07 · Scheduled snippets** — Run a snippet on an interval or cron and notify on change. `P3` · `L` · `Unique 4/5`
- [ ] **EXT-08 · Keybinding editor** — Remap shortcuts and import VS Code keybindings. `P2` · `M` · `Unique 3/5`
- [ ] **EXT-09 · Custom runtime adapters** — Deno, Bun, Python or WASM adapters behind a clear runtime selector. `P3` · `XL` · `Unique 5/5`

### I. UX, accessibility and platform

- [ ] **UX-01 · Zen/focus mode** — Hide chrome, center the editor and optionally enable typewriter scrolling. `P1` · `S` · `Unique 3/5`
- [ ] **UX-02 · Split editor / tab groups** — Edit two snippets side-by-side. `P1` · `L` · `Unique 3/5`
- [ ] **UX-03 · Detachable panels / multi-window** — Move console or preview to a second monitor. `P3` · `L` · `Unique 4/5`
- [ ] **UX-04 · Custom layouts** — Save and restore panel arrangements per workspace. `P2` · `M` · `Unique 3/5`
- [x] **UX-05 · High contrast and reduced motion** — Accessible themes and respect OS preferences. `P1` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Settings → Appearance adds **High contrast** (stronger text, border, focus and status colors via CSS variables, plus `forced-colors` support) and **Reduce motion** toggles; both persist with settings and apply `data-high-contrast` / `data-reduce-motion` on the root alongside the existing OS `prefers-reduced-motion` and `forced-colors` media handling (`lib/accessibility.ts`, `useSettings`, `styles.css`).
- [x] **UX-06 · Screen reader and keyboard audit** — Labels, focus order and shortcuts for every action. `P1` · `M` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: `useFocusTrap` traps Tab/Shift+Tab inside every Modal, Command Palette and Quick Open, closes on Escape and restores focus to the trigger; TabStrip uses roving tabindex with Arrow/Home/End/F2/Enter handling; `Ctrl/Cmd+Tab` and `Ctrl/Cmd+1..9` switch tabs; a skip link, labelled controls, `aria-expanded`/`role=tab` states and visible `:focus-visible` outlines cover new and existing actions (`Modal`, `TabStrip`, `CommandPalette`, `QuickOpen`, `App.tsx`, `styles.css`).
- [ ] **UX-07 · Localization** — i18n infrastructure with an initial set of languages. `P3` · `L` · `Unique 3/5`
- [ ] **UX-08 · VS Code theme/font import** — Import a theme or font family without a rebuild. `P2` · `M` · `Unique 3/5`
- [ ] **UX-09 · Tray and global hotkey** — Open a quick scratchpad from anywhere. `P2` · `M` · `Unique 3/5`
- [ ] **UX-10 · Breadcrumbs and symbol outline** — Navigate large files by function/class. `P2` · `M` · `Unique 3/5`
- [ ] **UX-11 · Inline color picker/image preview** — For CSS colors and data URLs. `P3` · `M` · `Unique 2/5`
- [x] **UX-12 · Crash recovery** — Restore unsaved tabs, notebooks and outputs after a crash or forced restart. `P1` · `S` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: tabs persist through `useTabs`; a debounced crash snapshot (`jssandbox:crash-session.v1`) stores the active tab, code, console entries, timeline, status, duration and marker, and restores them on reload when the tab and code still match (`App.tsx`, `useRunner.restoreSnapshot`). Notebook mode does not exist yet.

### J. Trust and local-first

- [x] **TRU-01 · Secret environment variables** — Mark a value as secret; mask it in the UI, logs, capsules and exports. `P0` · `M` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: environment rows have a **Secret** toggle that masks the input; enabled secret values (3+ chars) are redacted at output/timeline capture, in run history and timelines, and in bug capsule code/output (`lib/redact.ts`); capsule environment values are always `[REDACTED]` and standalone HTML exports omit environment values. Values remain local plaintext in app storage and reach snippets at runtime (documented).
- [ ] **TRU-02 · Audit log** — Timestamped record of runs, file writes, network calls and package installs. `P2` · `M` · `Unique 4/5`
- [ ] **TRU-03 · Package safety check** — Audit, install scripts, vulnerabilities and licenses before install. `P2` · `M` · `Unique 4/5`
- [ ] **TRU-04 · Encrypted workspace vault** — Encrypt snippets/notebooks at rest with the OS keychain. `P3` · `L` · `Unique 4/5`
- [x] **TRU-05 · Full data export/import** — Back up and restore everything in one archive; no lock-in. `P1` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: Settings → Data (and the command palette/Tools menu) exports every `jssandbox:` localStorage entry — tabs, snippets, environment profiles, runs/pins, snapshots, benchmark baselines, settings, recent files and more — into one `jssandbox-backup` JSON archive; import validates the archive, shows a summary confirmation dialog, replaces local JsSandbox keys and reloads (`lib/backup.ts`, `BackupImportDialog`, `SettingsDialog`, `App.tsx`). AI keys remain in the OS keychain and are excluded.
- [x] **TRU-06 · Offline indicator and guarantees** — Clearly mark network-dependent features and never block local work on a connection. `P2` · `S` · `Unique 4/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: `useOnlineStatus` tracks online/offline events; a Status Bar chip opens an **Offline & local-first guarantees** dialog listing what works offline and what needs a connection (also in Help/palette); AI drawer, AI settings, NPM panel and Settings show offline notices while keeping local work available, and automatic/manual update checks skip the network with a clear message offline (`lib/offline.ts`, `StatusBar`, `OfflineInfoDialog`, `AssistantPanel`, `SettingsDialog`, `PackagesPanel`, `AiSettingsPanel`, `App.tsx`).

### K. Learning and community

- [x] **LRN-01 · Guided tours** — First-run and feature tours that point at the real UI. `P1` · `S` · `Unique 3/5` · **Shipped (Unreleased, 2026-12-26)**
  - Implementation: a six-step interactive guided tour highlights the editor, Run, Console toolbar, Run history, AI assistant and menu/command palette; first-run profiles see a dismissible **Take a tour** chip in the status bar, and Help → **Take a Guided Tour** / the command palette start it anytime. Completion/dismissal persists in `jssandbox:tours.v1` (`lib/tours.ts`, `GuidedTour`, `App.tsx`).
- [ ] **LRN-02 · JS Gym / daily challenge** — Bite-size challenges with tests, streaks and shareable results. `P2` · `L` · `Unique 4/5`
- [ ] **LRN-03 · Algorithm visualizer** — Step through sorting/recursion with the run timeline. `P3` · `XL` · `Unique 5/5`
- [ ] **LRN-04 · Concept cards** — Event loop, closures, prototypes and async with runnable examples. `P3` · `M` · `Unique 4/5`
- [ ] **LRN-05 · Snippet gallery** — A local/community gallery with import via file or URL. `P3` · `L` · `Unique 3/5`

---

## Suggested release themes

| Theme | Goal | Candidate features |
| --- | --- | --- |
| **3.1 — Time Machine** | Make runs durable and shareable | `SIG-01`, `SIG-02`, `SIG-03`, `SIG-04`, `DBG-01/02/03`, `EXT-01/02`, `AI-01`, `TRU-01`, `UX-12` |
| **3.2 — Proof** | Make runs verifiable | `SIG-05`, `SIG-06`, `TST-01/06/09`, `DBG-06/08`, `API-01/04` |
| **3.3 — Chatbook** | Make runs explainable | `SIG-07`, `NB-01/02/03/06`, `AI-02/03/04`, `SHR-01/04` |
| **3.4 — Workbench** | Make runs grow into projects | `SIG-08`, `PRJ-01/02/03/05`, `API-09`, `SHR-02` |
| **4.0 — Platform** | Make runs automatable and extensible | `SIG-09/10/11`, `EXT-05/06/09`, `TRU-02/03` |

## Decision filter

Before adding a feature, ask:

- Does it make a run easier to understand, prove, replay, share or grow?
- Does it work offline, or is the network dependency explicit and optional?
- Would it be hard to copy without the run history and data model?
- Can it be explained in one sentence to a new user?
- Does it avoid turning JsSandbox into a generic IDE?
- Can it ship as a small, polished MVP rather than a permanent beta panel?

If the answer is mostly no, park it.

## Definition of done

Copy this into each feature issue:

- [ ] Happy path and empty/loading/error states are designed.
- [ ] Keyboard accessible, with visible focus and sensible shortcuts.
- [ ] Works offline, or clearly labels the network dependency.
- [ ] Persists and restores correctly across restart.
- [ ] Secrets are redacted in logs, capsules and exports.
- [ ] Covered by a smoke test or a focused unit test.
- [ ] README and CHANGELOG updated.
- [ ] Screenshot or GIF captured for the release notes.

## Anti-goals

- **Do not become a generic IDE.** Project Mode and debugging should serve the run workflow, not compete with VS Code.
- **Do not require an account or cloud service.** Local-first is the moat.
- **Do not ship AI features without diff, undo and verification.** A wrong patch must be easy to reject.
- **Do not clone every RunJS feature.** Close parity gaps quietly, then invest in the run-centric workflow.
- **Do not hide execution behaviour.** If a feature changes code, runtime, environment or network access, show it.
- **Do not add a permanent beta panel.** Ship a small complete workflow or leave it in the roadmap.
