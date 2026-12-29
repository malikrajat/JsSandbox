# JsSandbox

[![Sponsor JsSandbox on GitHub](https://img.shields.io/badge/Sponsor%20JsSandbox-%E2%9D%A4-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/malikrajat)

**Version 4.0.0** — a free, open-source JavaScript playground for your desktop.

JsSandbox is a from-scratch, MIT-licensed scratchpad where JavaScript, TypeScript,
JSX, and TSX run as you type. It is not affiliated with, copied from, or built on
top of any commercial application. There is no subscription, license key, or
locked tier. See [CHANGELOG.md](CHANGELOG.md) for the release history.

Version 3 is a complete migration from Electron to **Tauri 2**. The React
interface, Monaco editor, themes, shortcuts, menus and workflows are unchanged,
while the desktop shell, packaging, updates and platform integration now run on
Tauri. See [Migrating from 2.x](#migrating-from-2x) for the details.

![JsSandbox screenshot](docs/screenshot.png)

## Everything included

### Workspace
- **Multiple tabs** with independent code, language, runtime, and output.
- **Open, save and save-as** from the File menu, with automatic
  language detection and re-open for closed tabs.
- **Snippet library** for saving and reopening reusable pieces.
- **Persistent workspace** — tabs, snippets, themes, settings, environment
  variables, code, and layout survive restarts.
- **Crash recovery** — tabs plus the active tab's last output snapshot are
  restored after a crash or forced restart.
- **File-backed tabs on disk** — open, save and save-as files in tabs with
  dirty markers when local edits differ from disk, an opt-in **Auto-save files**
  setting, and external change detection on window focus/visibility and polling
  (clean tabs reload from disk; dirty tabs ask before discarding local edits).
- **Run Time Machine** — the last 50 unpinned runs (and every pinned run) are
  kept locally with timestamp, runtime, status, duration, environment keys,
  package-manifest hash, console output and expression timeline. Open **Run
  history** to inspect a run, restore its code and output, pin/delete runs, or
  compare runs.
- **Run Diff** — compare two runs, or the current editor against a saved run,
  with side-by-side code and output diffs, a timing delta and a copyable
  summary.
- **Test & Benchmark Lab** — inline `test()` / `expect()` and `bench()` run in
  Node.js and Browser, with pass/fail gutter markers, expected-vs-actual
  failures, Run all / Run current / Watch mode, ops/sec and p50/p95/memory
  tables, saved benchmark baselines and copyable Markdown reports.
- **Runtime Matrix** — run one snippet sequentially in Node.js, Browser and
  Browser & Node.js, compare status, output, duration and capability warnings,
  diff any two runtimes and copy a Markdown report; each matrix run is recorded
  in Run history.
- **Output snapshots and regression pins** — save expected output per tab, see
  a diff when a later run changes it and update intentionally; pin runs as
  input/output regression checks and re-check one or all pins in one click.
- **Environment profiles** — keep separate dev/staging/prod variable sets and
  base URLs, switch the active profile from Settings, the status bar or the
  command palette before the next run.
- **Command palette and Quick Open** — fuzzy-search commands, settings, themes
  and saved snippets with `Ctrl/Cmd+Shift+P` (or `F1`), and jump to tabs, recent
  files and snippets with `Ctrl/Cmd+P`.
- **Shareable `.jssandbox` snapshots, Markdown and backups** — export a bug
  capsule or a version-2 workspace snapshot with tabs, a settings subset,
  redacted environment profiles and optional output, then restore it on import;
  copy any run as Markdown; export/import every local JsSandbox data set as one
  JSON backup archive; generate a self-contained iframe **embed snippet** for
  docs, blogs or portfolios with a live preview.
- **Guided tours** — a first-run **Take a tour** status-bar invite plus
  **Help → Take a Guided Tour** / command palette start a six-step tour pointing
  at the editor, Run, Console, Run history, AI assistant and menu/palette.
- **Offline indicator and guarantees** — a status-bar Online/Offline chip opens
  a dialog listing what works offline and what needs a connection; AI, npm and
  settings show offline labels and local work never waits on a connection.
- **Keyboard and screen-reader polish** — modal focus traps with focus restore,
  roving-tabindex tabs with arrow/Home/End/F2 keys, `Ctrl/Cmd+Tab` and
  `Ctrl/Cmd+1..9` tab switching, a skip link, labelled controls and visible
  focus outlines.
- **High contrast and reduced motion** — **Settings → Appearance** toggles
  high-contrast colors/focus outlines and reduced motion; the OS
  `prefers-reduced-motion` and forced-colors preferences are also honoured.
- **Working directory picker** so imports resolve from any project.
- **Resizable editor/output and console/preview splits.**
- **Workspace logo and matching app/taskbar icon** shared by the window, menu and About screen.
- **In-app update prompts** with download, remind-later and skip-version choices, plus an operating system notification when a newer release is found.

### Execution
- **Instant evaluation** with auto-run, or manual execution with
  `Ctrl+Enter` / `Cmd+Enter` or `Ctrl+R` / `Cmd+R`.
- **JavaScript, TypeScript, JSX, TSX** via esbuild.
- **Top-level `await`** and async output that keeps streaming after the initial
  evaluation finishes.
- **Node.js runtime** in a per-run child process launched from the bundled Node.js sidecar binary.
- **Browser runtime** in a sandboxed web view, with a live DOM/canvas preview.
- **Browser & Node.js hybrid runtime** with Node APIs plus a DOM, and a live
  rendered DOM snapshot preview.
- **Prettier formatting** with configurable print width, quotes, semicolons,
  trailing commas, bracket spacing, arrow parentheses and more.
- **Vim key-bindings** and configurable editor behavior.
- **Runaway protection** with a 20-second timeout, stop, and clear controls.
- **REPL-style results** — every top-level expression displays its value, with a line
  label, as soon as it runs.
- **Magic comments and logpoints** — end a line with `//? expression` to log that
  expression after the line executes; a bare `//?` logs the line's expression or
  declared variable. Click a line's gutter glyph to toggle a `//?` logpoint
  without editing the statement. Works in Node.js, Browser and hybrid runs.
- **Expression timeline** — the Console's Timeline tab lists each top-level
  expression with its line, ok/error status, duration and output; click a row to
  jump to that line in the editor.
- **Inline tests and benchmarks** — `test(name, fn)`, `it()`, `describe()`,
  `expect(actual)` matchers and `bench(name, fn, options)` are available as
  globals in Node.js, Browser and Hybrid runs. Tests support `toBe`, `toEqual`,
  `toContain`, `toHaveLength`, `toMatch`, `toThrow`, numeric comparisons,
  `toBeCloseTo`, truthiness/null checks and `.not`; benchmarks accept
  `{ warmup, time, iterations }` options.
- **Resilient execution** — a runtime error no longer throws away earlier output.
  Top-level expression statements keep running independently, and each error is
  reported on its own line. Throws inside other top-level statements (for example
  variable declarations) stop the rest of the run, as in normal JavaScript.

### Packages and environment
- **In-app npm package manager**: install and remove packages in the current
  workspace, with live npm output. Install scripts are opt-in.
- **Custom `.npmrc`** for registry, SSL and auth settings used by npm installs.
- **Import npm packages** directly in snippets; they are bundled with esbuild.
- **Environment profiles and variables** shared by Node.js and Browser
  snippets. Each profile has its own variables and Base URL (exposed as
  `API_BASE_URL` unless overridden); only the active profile is sent to a run.
  Mark any value as **Secret** to mask it in the UI and redact it from captured
  logs, expression timelines, run history, snapshots and bug capsules.
- **Bundled React runtime** so JSX works even in an empty workspace. A React
  installed in your workspace takes precedence.

### Editor
- **Monaco** (the VS Code editor engine) with autocomplete, syntax diagnostics,
  type checking, bracket colors, and TypeScript tooling.
- **Package-aware autocomplete and type checking** — `.d.ts` declarations for
  imported npm packages are loaded automatically from the workspace, including
  transitive type references.
- **Error Lens–style inline diagnostics** — errors and warnings are highlighted
  on the line, shown in the gutter, and printed inline with hover details. They
  update as you type and disappear as soon as the code is fixed.
- **Twenty themes**: JsSandbox Dark, Daylight, Dracula, Midnight, Graphite,
  Bespin, Blackboard, ColorCode, Duotone Dark, Lesser Dark, Lucario, Material,
  Monokai, Neo, Tomorrow Night Bright, Visual Studio, Ayu, One Dark,
  Shades of Purple and SynthWave '84.
- **Editor settings**: line wrap, Vim keys, close brackets, ligatures, line
  numbers, invisibles, active line, autocomplete, linting, hover info,
  signatures, minimap and tab size.
- **Appearance settings**: theme, font family, font size, tab bar for a single
  tab, activity bar, status bar and workspace layout.
- **Activity bar and full application menu** for snippets, packages, actions,
  themes, view toggles and window controls. The menu uses a nested flyout
  pattern: the main list opens submenus on hover, with grouped commands,
  keyboard shortcuts and check marks for active options.
- **Per-tab language and runtime selectors** in the status bar.
- **Developer & hire panel** with Rajat Malik's profile, services, contact links
  and selected references from engineering managers and product owners.

### Console
- `console.log/info/warn/error/debug/trace`, groups, counters, timers, tables,
  and object inspection.
- **Value inspector 2.0** — logged objects and results render as expandable
  trees with circular-reference leaves, `Map`, `Set`, typed arrays,
  `ArrayBuffer`, DOM nodes, errors, dates, regexps, promises, truncation badges
  and custom formatters via `Symbol.for('jssandbox.inspect')` (or Node's
  `util.inspect.custom`). Branches render only when expanded and secret
  redaction walks the graph.
- **Error explainer** — click **Explain this error** on any error entry for an
  offline plain-language cause, likely fixes, docs link and a runnable
  suggestion you can copy or open in a new tab.
- **Explain this run and Fix with AI** — **Explain run** in the Console toolbar
  (or the AI drawer / Actions menu / palette) sends status, code, console output,
  timeline, marker, tests and benchmarks for a grounded explanation. **Fix with
  AI** on the error explainer asks for a patch, shows the inline diff, and after
  applying it reruns the snippet and reports whether the error is gone.
- Copy any entry, clear output, and see the final result inline.
- **Search and filters** — filter the current run by text or regular expression
  and by level (results, errors, warnings, logs), pin important entries, group
  repeated log lines, and clear a single repeated group.
- **Expression timeline** — per-expression status, duration, output and
  click-to-jump line navigation.
- **Tests, Bench, Snapshot and Copy MD** — the Console toolbar switches between
  Console, Timeline, Tests and Bench views, shows the current tab's snapshot
  status and copies the whole run as Markdown.
- Compile/runtime errors with source-mapped locations and editor markers.

### Runs, debugging and sharing
- **Run history (Time Machine)** from the activity bar, Tools menu or
  `Ctrl/Cmd+Shift+H`: inspect any retained run, restore its code and captured
  output, pin runs so they survive history trimming and restarts, delete or
  clear runs.
- **Run diff** inside Run history: pick two runs or the current editor as the
  left side, view side-by-side code and output diffs, see the timing delta and
  copy a summary.
- **Regression pins** inside Run history: pin a run to keep its code and
  expected output, then use **Re-check** or **Re-check all pins** after changing
  dependencies or runtimes. Each check reruns in isolation with the active
  environment profile and shows pass/fail with an expected-vs-actual diff.
- **Output snapshots** from the Console snapshot chip or Tools → Output
  Snapshots: save expected output per tab, diff it after a later run, update it
  intentionally, restore the snapshot code or delete it.
- **Runtime matrix** from Actions → Run Runtime Matrix or the command palette:
  sequential isolated Node.js, Browser and Hybrid runs with capability warnings,
  output diff and Markdown report.
- **Copy run as Markdown** from the Console **Copy MD** button or Run history's
  **Copy as Markdown** action: code, output, runtime, timing, environment keys,
  optional timeline and lab results in one paste-ready block.
- **Bug Capsule and workspace snapshot export** from Tools → Export Bug Capsule
  / Export Workspace Snapshot with a redaction preview, optional reproduction
  notes and toggles for settings, environment, workspace tabs and output.
  **Import** offers Open tab only, Restore snapshot (tabs, settings, non-secret
  environment, recorded output) or Restore & replay.
- **Standalone HTML export** from Tools → Export Standalone HTML: bundles the
  current browser snippet with esbuild into a single offline HTML file with
  Preview, Code and Output toggles, then reveals the saved file.
- **Embed snippet/iframe** from Tools → Embed Snippet or the command palette:
  compiles the current snippet for the browser into a self-contained, sandboxed
  `<iframe srcdoc="...">` snippet with no external requests, shows a live
  preview plus captured console output, and copies the embed code for docs,
  blogs or portfolios.
- **Full data backup** from Settings → Data, Tools or the command palette:
  export every local JsSandbox data set as one JSON archive, or import an
  archive after reviewing its summary and reloading.
- **Logpoints** — click the editor gutter to toggle a `//?` comment on that
  line; logpoints show a gutter marker and are removed with another click.

### AI assistant
- **Bring your own key** for more than 40 cloud, local and custom providers.
- Works with OpenAI, Anthropic, Gemini, Mistral, Groq, OpenRouter, DeepSeek,
  xAI, Together, Fireworks, Perplexity, Cohere, Ollama, LM Studio, vLLM and
  other OpenAI/Anthropic-compatible servers.
- **Test connection** before you use the assistant.
- **Privacy guard** — every AI request (chat, Explain run, Fix with AI) runs
  through secret detection and redaction before leaving the app: enabled
  **Secret** environment values and common token patterns (provider API keys,
  GitHub/AWS/Slack/Google keys, JWTs, Authorization headers, quoted password/
  secret/api-key assignments) are replaced with `[REDACTED]`. The assistant
  shows a redaction summary, offers **Preview payload**, and opens the exact
  redacted JSON payload for confirmation whenever secrets are detected. API keys
  are never included in the payload.
- Uses the current code and editor diagnostics as context, can generate
  snippets, and can replace or append code into the editor. Every AI edit is
  manual by default (Replace code / Append); edit responses show an inline
  line diff with **Accept hunk** / **Reject** per hunk, the optional
  **Auto-apply edits** setting is opt-in, and **Undo last edit** restores the
  previous code. **Fix with AI** reruns applied patches and shows a verified or
  still-failing banner.
- API keys are stored per provider with Windows DPAPI credential protection
  (or the operating system's secure storage elsewhere) and are used only in the
  Rust backend. AI base URLs must use `https://`; plain `http://` is only
  accepted for loopback servers (`localhost`, `127.0.0.1`, `::1`) such as local
  Ollama or LM Studio instances, and AI requests do not follow redirects.

## Screenshots

| Packages | AI assistant |
| --- | --- |
| ![Packages](docs/packages.png) | ![AI assistant](docs/ai.png) |

| Formatting | Appearance |
| --- | --- |
| ![Formatting settings](docs/settings-formatting.png) | ![Appearance settings](docs/settings-appearance.png) |

| Update prompt | Developer & hire |
| --- | --- |
| ![Update available](docs/update-prompt.png) | ![Developer and hire](docs/about-developer.png) |

| References |
| --- |
| ![References from managers and clients](docs/about-references.png) |

| Continuing after an error | Application menu |
| --- | --- |
| ![Execution continues after a runtime error](docs/execution-continues.png) | ![Nested application menu](docs/menu.png) |

### Live diagnostics

![Inline diagnostics](docs/error-lens.png)

JsSandbox includes an Error Lens–style layer over Monaco's TypeScript diagnostics.
Type errors and warnings are highlighted on the line, marked with a gutter dot,
and printed at the end of the line with the same message you get on hover. The
warnings and errors update live while typing and disappear automatically when
the code is corrected. Turn it off from **Settings → Editor → Linting** if you
prefer the native squiggles only.

## Quick start

Requires Node.js 20 or newer and Rust 1.92 or newer for development. The
packaged app bundles its own Node.js runtime; a system Node.js/npm installation
is only needed for the in-app package manager.

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run start
```

Installer:

```bash
npm run dist
```

Windows, Linux and macOS installers:

```bash
npm run dist:win    # Windows x64 NSIS installer
npm run dist:win:offline # Windows installer with the WebView2 offline runtime
npm run dist:linux  # Linux x64 AppImage, deb and rpm packages
npm run dist:mac    # macOS universal DMG for Intel and Apple Silicon
```

The installers are written to `src-tauri/target/release/bundle/`. Build macOS
installers on macOS, and Linux packages on Linux (or in a Linux CI runner/container).
The macOS universal build downloads both Intel and Apple Silicon Node.js binaries
and combines them with `lipo`. An unpacked debug build can be produced with
`npm run build:debug`.

## Using JsSandbox

### Tabs and snippets
- Click **+** or press `Ctrl+T` to create a tab.
- Double-click a tab name to rename it.
- Middle-click a tab to close it.
- Open the snippet library from the library icon in the toolbar. Save the
  active tab, search saved snippets, and reopen one in a new tab.

### Packages
Open **Settings → NPM**:
1. Enter a package name or version spec, such as `zod`, `@scope/name`, or
   `zod@3`.
2. Click **Install**. npm output streams into the log.
3. Run an import in the active tab: `import { z } from 'zod'`.
4. Use the trash icon to uninstall.

Install scripts can execute arbitrary code. They are disabled by default; turn
on **Run install scripts** only when a package requires it. If npm is not
detected automatically, set a custom npm path in the same panel.

Type declarations for imported packages are loaded automatically from the
workspace. If an imported package has no bundled declarations, the status bar
shows a **Types** badge; click it to open the NPM panel and install the
matching `@types/name` package or the package itself.

The same tab exposes a `.npmrc` editor. Use it to set a private registry,
`strict-ssl`, auth tokens or other npm options. Click **Save** to apply it to
the in-app package manager; **Reset** restores the npm defaults.

### Environment profiles and variables
Open **Settings → Environment** to manage named profiles (for example
Development, Staging and Production). Each profile keeps its own key/value pairs
and a **Base URL**, which is exposed as `API_BASE_URL` unless the profile
defines an `API_BASE_URL` variable itself. Enabled variables from the active
profile are passed to Node.js snippets through `process.env` and exposed as
`process.env` in the Browser preview. They are stored locally on this machine in
the app profile (not encrypted).

Switch the active profile from the Settings selector, the status-bar profile
chip, or the command palette (`Switch environment profile: …`). The active
profile is used for the next run, regression re-checks and the runtime matrix.

Tick **Secret** on a row to mask its value in Settings and redact it from
captured console output, expression timeline entries, run history, snapshots,
AI requests and exported bug capsules. Secret redaction is best-effort
substring replacement for enabled secret values of three or more characters,
applied after output is captured; the code still receives the real value at
runtime. Standalone HTML exports and embed snippets omit environment values.

### Tests and benchmarks
Open the Console **Tests** tab (or run **Run all tests** from the command
palette / Actions menu) to execute inline tests:

```js
test('adds numbers', () => {
  expect(1 + 1).toBe(2)
})

test('rejects invalid JSON', () => {
  expect(() => JSON.parse('{')).toThrow()
})
```

- **Run all tests** runs every `test()`/`it()` in the snippet.
- **Run current** runs only the test at or above the cursor line.
- **Watch** re-runs tests automatically when the snippet changes (with
  Auto-run on, every edit already reruns; with Auto-run off, Watch debounces
  and reruns tests).
- Passing and failing tests show ✓/✕ gutter markers in the editor; failures
  list the error and expected vs actual values, and line buttons jump to the
  declaration.
- **Copy report** copies a Markdown report with test results and benchmark
  tables.

The **Bench** tab runs `bench()` calls with warmup, timed iterations, ops/sec,
mean, p50/p95, min/max and memory delta (Node heap delta or
`performance.memory` when available in Browser):

```js
bench('for loop', () => {
  let total = 0
  for (let i = 0; i < 1000; i += 1) total += i
  return total
}, { warmup: 20, time: 100 })
```

Save a named baseline to compare later runs after code, dependency or runtime
changes; the table shows ops/sec deltas with improved/regressed styling.
Benchmarks are single-run measurements and can vary with machine load.

### Output snapshots
Run a tab, then click the Console **Snapshot** chip (or Tools → Output
Snapshots) and choose **Save output snapshot**. The snapshot stores the expected
output for that tab. After later runs, the chip shows **Snapshot ✓** when the
output matches or **Snapshot changed** when it differs; open the panel to see a
side-by-side diff and choose **Update snapshot** only when the change is
intentional. You can also restore the snapshot code or delete it. One snapshot
per tab is kept.

### Runtime matrix
Use **Actions → Run Runtime Matrix** or the command palette to run the active
snippet sequentially in Node.js, Browser and Browser & Node.js. The dialog shows
each runtime's status, duration, output and static capability warnings (for
example DOM APIs unavailable in Node.js, or Node built-ins unavailable in
Browser), lets you diff any two runtimes and copy a Markdown report. Each matrix
run is also added to Run history.

### Error explainer
When a run produces an error, click **Explain this error** on the error entry in
the Console. The offline rule-based explainer shows a plain-language cause,
likely fixes, a docs link and a runnable suggestion you can copy or open in a
new tab. It covers common nullish property reads, undefined identifiers, const
assignment, recursion, JSON, syntax, module resolution, DOM/Node globals,
network and constructor errors; unknown errors get a triage checklist.

### Sharing snapshots and copying runs
- **Copy run as Markdown** — click **Copy MD** in the Console toolbar or **Copy
  as Markdown** in Run history to copy code, output, runtime, timing, workspace,
  environment keys, optional timeline and lab results as one Markdown block.
- **Export Bug Capsule / Export Workspace Snapshot** — Tools → Export Bug
  Capsule exports the current snippet; Export Workspace Snapshot includes all
  open tabs. In the dialog, toggle settings subset, environment, workspace tabs
  and recorded output; the preview always shows the exact payload. Secret
  environment values are written as `[REDACTED]` and removed from code/output
  where present; non-secret environment values and base URLs are included only
  when Environment is checked.
- **Import `.jssandbox`** — choose **Open tab only** to add one tab with its
  recorded output, **Restore snapshot** to replace workspace tabs, apply the
  settings subset, restore environment profiles (non-secret values and base
  URLs; secret placeholders keep matching local values or import disabled) and
  show recorded output, or **Restore & replay** to do the same and rerun the
  active tab. Version-1 bug capsules remain supported.

### Backup and restore all data
Open **Settings → Data** (or use the command palette / Tools menu) to export
every `jssandbox:` local-storage entry — tabs, snippets, environment profiles,
runs and pins, snapshots, benchmark baselines, settings, recent files and more —
as one `jssandbox-backup` JSON archive. Importing validates the archive, shows
a summary of what will be restored, replaces local JsSandbox data after
confirmation and reloads the window. AI provider API keys live in the OS
keychain and are not included. Sensitive settings in an archive — the AI
endpoint/model configuration, `npmPath`, `.npmrc` and the custom update feed —
are skipped by default so an imported file cannot silently redirect saved keys
or change executable/update settings; the import dialog offers an explicit
opt-in toggle with a warning to restore them instead, otherwise this machine's
current values are kept. The archive is plain JSON and can contain sensitive
local values (non-secret environment variables, secret environment values as
stored locally), so store it safely.

### Keyboard and accessibility
- Modals, Command Palette and Quick Open trap keyboard focus, close on `Esc`
  and return focus to the control that opened them.
- Tabs use roving tabindex: `←`/`→`/`Home`/`End` move between tabs, `F2` renames
  the focused tab, and `Ctrl/Cmd+Tab` or `Ctrl/Cmd+1..9` switch tabs from
  anywhere outside a modal.
- A **Skip to editor** link appears on first Tab, controls have accessible
  labels and expanded/selected states, and interactive controls show a visible
  focus outline.
- **High contrast** and **Reduce motion** live in Settings → Appearance. High
  contrast strengthens UI text, borders, focus outlines and status colors and
  works with Windows forced-colors; reduced motion minimizes animations and
  transitions alongside the OS `prefers-reduced-motion` preference.

### Appearance and editor settings
Open **Settings → Appearance** to choose a theme, font family, and font size,
show/hide the single-tab bar, activity bar and status bar, or enable **High
contrast** and **Reduce motion**.

Open **Settings → Editor** to control line wrap, Vim keys, bracket closing,
ligatures, line numbers, invisible characters, active-line highlighting,
autocomplete, linting, hover information and signature hints.

### Formatting
**Settings → Formatting** configures Prettier. You can enable auto-format on run
and set print width, tab width, semicolons, single quotes, quote props, JSX
quotes, trailing commas, bracket spacing and arrow-function parentheses. Use
**Actions → Format Code** (or `Alt+Shift+F`) to format without running.

### Browser runtime
Use the runtime selector in the status bar to switch a tab between **Node.js**,
**Browser**, and **Browser & Node.js**.

Browser snippets run in a sandboxed iframe. DOM work, canvas, WebGL, and
framework previews render in the web view; npm packages are bundled for the
browser. Node.js built-ins such as `fs` and `path` are not available there. For
storage compatibility, `localStorage` and `sessionStorage` fall back to an
in-memory implementation inside the sandbox.

**Browser & Node.js** runs code in the bundled Node.js runtime with Node APIs
plus a happy-dom DOM. It previews the resulting DOM as a live snapshot, so it is
ideal for scripts that need both sides but not for interactive browser apps or
canvas rendering. Use the Browser runtime for those.

![Hybrid runtime](docs/hybrid.png)

### General and advanced settings
**Settings → General** controls auto-run, auto-logging top-level expression
values, the default runtime and language for new tabs, close-tab confirmation
and **Auto-save files** for file-backed tabs.

**Settings → Advanced** controls undefined results, loop protection and update
checks. It also accepts an optional update feed or GitHub repository. When no
source is entered, JsSandbox uses the GitHub repository configured in
`package.json`; `JSSANDBOX_UPDATE_FEED` and `JSSANDBOX_UPDATE_REPO` can override it for
a build.

### Updates

JsSandbox checks GitHub Releases automatically on launch and every four hours while
the app is open. It can also read a custom JSON feed. When a newer release is
found, JsSandbox shows the update prompt and asks the operating system for a native
notification. Clicking the notification focuses JsSandbox and opens the same
prompt. Native toasts are most reliable in the installed build, which registers
the Start Menu shortcut and AppUserModelID Windows expects; unpackaged
development runs may be suppressed, as can Focus Assist.

The prompt offers **Update now**, **Remind me later** and **Skip this version**:

- **Update now** downloads the Windows installer over HTTPS, verifies its
  published SHA-256 checksum, opens the installer and closes JsSandbox so the
  installer can replace the files. On other platforms, or when no checksum is
  published, the download opens in the default browser instead of running
  automatically.
- **Remind me later** suppresses the prompt for 24 hours.
- **Skip this version** suppresses the prompt for that version until a newer one
  appears. A manual **Check for updates** still shows it.

Publish the installer as a GitHub release asset named like
`JsSandbox_4.0.0_x64-setup.exe`. JsSandbox detects the newest non-prerelease
release and selects the matching asset for the current platform. Checksums for
GitHub releases are taken from the asset `digest` field (when the GitHub API
provides it) or from a checksum asset named `<asset>.sha256`,
`<asset>.sha256sum`, `<asset>.checksum`, `<asset>.checksum.txt` or a
`SHA256SUMS.txt`/`checksums.txt` manifest. The default repository is
read from `package.json` (`malikrajat/JSandbox` in this build) and can be
overridden without rebuilding:

```bash
JSSANDBOX_UPDATE_REPO=owner/repo npm run dev
```

For a private repository, set `JSSANDBOX_GITHUB_TOKEN`. A custom JSON feed still
takes precedence when `JSSANDBOX_UPDATE_FEED` is set or when a feed URL is entered
in **Settings → Advanced**. The feed is a small JSON file:

```json
{
  "version": "4.0.0",
  "url": "https://example.com/jssandbox/JsSandbox_4.0.0_x64-setup.exe",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "notes": "What changed in this release.",
  "publishedAt": "2026-12-26"
}
```

The `sha256` value is the 64-character hex digest of the installer (`checksum`
is accepted as an alias). Automatic installation on Windows is offered only when
the installer URL is HTTPS and a checksum is present. Feed, download and release
URLs must be HTTPS; setting the explicit `JSSANDBOX_ALLOW_INSECURE_UPDATES=1`
override allows plain HTTP for local testing only (never use it in production).

See [`docs/update-feed.example.json`](docs/update-feed.example.json). Host it on
any HTTPS endpoint and set the URL in **Settings → Advanced**.

### Developer and hiring

Open **About JsSandbox** from the app menu, the activity bar, or by clicking the
JsSandbox logo. The **Developer & hire** tab includes Rajat Malik's role, location,
availability, services, links and response time. The **References** tab collects
selected recommendations from product managers, product owners and project
managers.

Direct links:

- Portfolio: [rajatmalik.dev](https://rajatmalik.dev/)
- Email: [contact@rajatmalik.dev](mailto:contact@rajatmalik.dev)
- LinkedIn: [in/errajatmalik](https://www.linkedin.com/in/errajatmalik/)
- GitHub: [malikrajat](https://github.com/malikrajat)
- Resume: [Rajat-JS-React-Angular.pdf](https://rajatmalik.dev/assets/Rajat-JS-React-Angular.pdf)

### AI assistant
1. Open **Settings → AI**.
2. Pick a cloud provider, a local server such as Ollama or LM Studio, or a
   custom OpenAI/Anthropic-compatible endpoint.
3. Review the base URL, model and system prompt.
4. Paste your API key (not needed for most local servers) and click **Save key**.
5. Use **Test connection**, then open the AI drawer from the sparkles icon.

Keys are stored per provider and encrypted with Windows DPAPI on Windows (or
the operating system's secure storage elsewhere). They are never sent to the
renderer after saving; requests are made from the Tauri Rust backend.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl` / `Cmd` + `Enter` | Run the current tab |
| `Ctrl` / `Cmd` + `R` | Run the current tab |
| `Ctrl` / `Cmd` + `Shift` + `R` | Stop the running snippet |
| `Ctrl` / `Cmd` + `Shift` + `K` | Clear output and stop the current run |
| `Ctrl` / `Cmd` + `T` | New tab |
| `Ctrl` / `Cmd` + `Shift` + `T` | Reopen the last closed tab |
| `Ctrl` / `Cmd` + `Tab` / `Shift` + `Tab` | Switch to the next / previous tab |
| `Ctrl` / `Cmd` + `1..9` | Switch to tab 1–9 |
| `←` / `→` / `Home` / `End` on a tab | Move between tabs (roving focus) |
| `F2` on a tab | Rename the focused tab |
| `Ctrl` / `Cmd` + `O` | Open a file |
| `Ctrl` / `Cmd` + `S` | Save the current tab |
| `Ctrl` / `Cmd` + `Shift` + `S` | Save the current tab as a new file |
| `Ctrl` / `Cmd` + `W` | Close the current tab |
| `Ctrl` / `Cmd` + `P` | Quick Open tabs, recent files and snippets |
| `Ctrl` / `Cmd` + `Shift` + `P` / `F1` | Command palette |
| `Ctrl` / `Cmd` + `Shift` + `H` | Open Run history |
| `Ctrl` / `Cmd` + `I` | Open NPM packages |
| `Ctrl` / `Cmd` + `B` | Open the snippet library |
| `Ctrl` / `Cmd` + `,` | Open settings |
| `Alt` + `Shift` + `F` | Format the current tab |
| `Ctrl` / `Cmd` + `Alt` + `F` | Find and replace in the editor |
| `Ctrl` / `Cmd` + `F` | Find in the editor |
| `Ctrl` / `Cmd` + `/` | Toggle line comment |
| `Ctrl` / `Cmd` + `Alt` + `/` | Toggle block comment |
| `Ctrl` / `Cmd` + `Alt` + `Shift` + `/` | Toggle a `//?` magic comment on the selected lines |
| Click gutter glyph | Toggle a `//?` logpoint on that line |
| `Ctrl` / `Cmd` + `0` | Reset editor font size |
| `Ctrl` / `Cmd` + `=` / `-` | Increase / decrease editor font size |
| `Ctrl` / `Cmd` + `M` | Minimize the window |
| `F11` | Toggle full screen |
| `Esc` | Close a modal or the AI drawer |
| Drag dividers | Resize editor/output and console/preview |
| Double-click a divider | Reset its split |

## How it works

1. The renderer sends code and settings over narrow Tauri commands and events.
2. The Rust backend instruments top-level expression statements for
   REPL-style results through the bundled Node.js compiler and bundles the
   snippet with esbuild (ESM, inline source maps). Runtime errors in top-level
   expression statements (and console calls) are isolated so later independent
   expression statements can keep running; other top-level statements such as
   variable declarations are not isolated.
3. **Node.js** code is written to a temporary `.mjs` file and executed by a
   per-run Node.js child process launched from the bundled Node.js sidecar.
   Console output, results, and errors stream back over a loopback channel and
   Tauri events. The process is stopped 60 seconds after the snippet reports
   completion (unless it exits sooner).
4. **Browser** code is compiled for the browser and imported by a sandboxed
   iframe. The iframe relays console output and results over `postMessage`.
5. **npm** operations run through the local Node.js/npm installation and stream
   their output to the packages panel.

## Security and privacy

**Node.js snippets run with the full privileges of your user account.** JsSandbox
is a local development tool, not a security sandbox for hostile code. Only run
code you trust.

Browser snippets run in a sandboxed iframe with no Node.js access (`sandbox`
without `allow-same-origin`). Its preview document uses a permissive CSP
(`connect-src *`, `script-src` with `unsafe-eval`) intentionally for a browser
playground, so browser snippets can make network requests and evaluate code
inside the sandbox only. The Tauri renderer has no Node.js integration; core and
plugin permissions are scoped in `src-tauri/capabilities` (the renderer is only
granted event listen/unlisten, the confirm dialog, and the explicit
`allow-<command>` permissions generated from the app manifest in
`src-tauri/build.rs` for the Rust commands registered in
`src-tauri/src/lib.rs`). On Windows, the vendored `wry` patch
(`src-tauri/vendor/wry/PATCH.md`) guards main-frame-only document-created
scripts and the IPC bridge with `window.top === window`, so sandboxed preview
iframes receive no Tauri bootstrap globals; `npm run check -- preview-isolation`
asserts `__TAURI_INTERNALS__`, `ipc` and `isTauri` are absent and proves the
frame cannot reach file-writing commands. The main window CSP
is enforced by Tauri from `src-tauri/tauri.conf.json` (`app.security.csp` and
`devCsp`), and the production HTML meta tag is rewritten by the Vite build to
the same policy (the source tag keeps the relaxations needed for Vite HMR);
`connect-src` is limited to the app itself and Tauri IPC (plus the local Vite
HMR socket in development). Devtools and the local Vite dev-server navigation
allowance exist only in debug builds. The browser-preview
`webview.html` response keeps its separate permissive sandbox policy. Installer
downloads require HTTPS and a published SHA-256 checksum before JsSandbox will
run them. Build-time Node.js downloads are verified against nodejs.org's
`SHASUMS256.txt` before extraction. Package installation scripts are opt-in. AI
keys use Windows DPAPI or the operating system's secure storage; if secure
storage is unavailable the key is saved in the local `secrets.json` app-data
file (user-only permissions on Unix) as documented in the AI settings panel, or
set `JSSANDBOX_REQUIRE_SECURE_SECRETS=1` to disable the plaintext fallback and
fail closed. AI requests send the current code, diagnostics and run evidence you
include to your selected provider after the privacy guard redacts detected
secrets and your enabled Secret environment values; review the exact payload
preview before sending sensitive material. AI calls are network-dependent and
the app labels offline state, while editing, runs, history, snapshots, capsules,
exports and backups continue working offline.

## Development

```text
src/
  engine/      Node.js compiler and runner (bundled into the Tauri app)
  renderer/    React UI, Monaco, web view, settings, snippets, assistant
  shared/      Types shared by the renderer and engine
src-tauri/
  src/         Rust backend: commands, runner, packages, AI, updates, secrets
  resources/   Generated Node.js engine and type resources
  capabilities/ Tauri permission configuration
  vendor/wry/  Patched wry 0.58.2 (main-frame-only WebView2 script guard)
scripts/       Playwright/Tauri smoke tests, engine and Node.js preparation
```

Useful commands:

```bash
npm run typecheck
npm test                 # JavaScript/TypeScript unit tests (Node test runner)
npm run test:rust        # Rust unit tests
npm run check:versions
npm run check:instrumentation
npm run lint             # typecheck + instrumentation + cargo fmt --check + clippy
npm run fmt              # format Rust sources
npm run check:list       # list E2E check scripts
npm run check -- browser # run one or more named E2E checks
npm run check:all        # run all non-packaged checks
npm run check:packaged   # run release/packaged checks (requires npm run build)
npm run smoke
npm run build:debug
npm run dist
```

The `scripts/check-*.mjs` files are end-to-end checks for tabs, packages,
browser preview, AI, themes, Phase 7 P0 roadmap flows (`npm run check -- roadmap-p0`),
the Proof wave (`npm run check -- proof-wave`: tests/benchmarks, baselines,
snapshots, error explainer, value inspector, runtime matrix, regression pins,
environment profiles, Markdown copy, `.jssandbox` snapshot restore, full backup
export/import, focus trap and tab keyboard navigation), the Growth wave
(`npm run check -- growth-wave`: offline chip/guarantees, high contrast/reduced
motion, guided tour, embed preview, privacy guard/payload preview, Explain run,
Fix with AI + verification, dirty/autosave/external file changes), preview
isolation (`npm run check -- preview-isolation`: the sandboxed preview iframe
cannot reach a Tauri command or the parent runtime) and the packaged app. On
Windows they drive the
real Tauri window through the WebView2 debugging protocol; Linux and macOS are
not covered by these checks. They expect a built debug/release executable and
the generated engine/Node resources, so run `npm run bootstrap` and
`npm run build:debug` (or `npm run build`) first. Use `npm run check:list` to
see the available names, `npm run check -- <name...>` to run selected checks,
`npm run check:all` for the non-packaged suite, and `npm run check:packaged`
for the `check-packaged-*` scripts against the release build. `smoke` remains
a separate command.

GitHub Actions (`.github/workflows/ci.yml`, actions pinned by commit SHA) runs
typecheck, Prettier `format:check`, JavaScript and Rust unit tests, compiler
instrumentation checks, `cargo fmt --check` and `cargo clippy -- -D warnings` on
Linux, a dependency audit job (`npm audit --audit-level=high` and `cargo audit`,
whose explicit allowlist for unmaintained-crate warnings lives in
`.cargo/audit.toml`), a macOS typecheck/format/test job, plus a Windows debug
build, smoke test and a core subset of the Windows E2E checks (`browser`,
`editor`, `features`, `menu-actions`, `parity`, `persistence`,
`preview-isolation`, `proof-wave`, `growth-wave`, `settings-behavior`,
`settings-parity`, `themes`). The packaged/release E2E checks remain a manual
runner. `npm run sbom` generates CycloneDX npm + Cargo metadata
files under `sbom/`, and `.github/workflows/release.yml` builds installers,
SBOMs and `SHA256SUMS` for version tags. Signing, notarization, SBOM, and
platform-validation steps are documented in [`docs/RELEASE.md`](docs/RELEASE.md).

## Migrating from 2.x

- Replace any Electron-specific build files with `src-tauri/tauri.conf.json`,
  the platform configuration files, capabilities, icons and the Rust backend
  shipped in this repository.
- The Node.js runtime is now bundled as a Tauri sidecar, so end users do not
  need a system Node.js installation for snippets. npm still uses a detected
  system npm, exactly as 2.x did.
- The in-app update flow, GitHub/JSON feeds, update prompt, native notifications,
  DPAPI-backed AI keys and file dialogs are preserved. The updater is
  implemented in the Rust backend so existing unsigned NSIS releases and custom
  JSON feeds continue to work without a Tauri signing key, while verifying
  HTTPS downloads and published SHA-256 checksums.
- Tauri uses the operating system webview (WebView2 on Windows, WebKit on macOS
  and Linux) instead of shipping Chromium. Rendering is the same Chromium engine
  on Windows; macOS and Linux use the system WebKit engine.
- On first launch, JsSandbox copies JsSandbox keys from the Electron 2.x
  localStorage profile (`%APPDATA%\JsSandbox\Local Storage\leveldb` on Windows)
  into the Tauri webview before the interface starts. The DPAPI secrets file in
  `%APPDATA%\JsSandbox\secrets.json` is read by 3.x when present. The import is
  best-effort and leaves existing 3.x data untouched. If 3.x settings already
  exist, migration is skipped and treated as settled permanently. Completion is
  recorded by `.electron-migration-v1` in the app-data folder and
  `jssandbox:migrated-electron-v1` in the webview localStorage, so clearing
  storage later will not re-import legacy data.

## Limitations and next steps

- Package declarations are read from `node_modules` in the workspace. Packages
  without bundled or installed `@types` declarations cannot provide autocomplete
  until their types package is installed.
- The **Browser & Node.js** preview is a rendered DOM snapshot, not an
  interactive Chromium view. Use the Browser runtime for interaction, canvas
  and WebGL.
- A syntax or other compile error still prevents execution because no valid
  program can be produced. Runtime errors in top-level expression statements
  (and console calls) are isolated: earlier results stay visible, later
  independent expression statements continue, and the error is marked on the
  line that threw. Other top-level statements, including variable, function and
  class declarations and loops, are not isolated and stop the run on throw.
- Node.js output from async timers, promises or streams can keep streaming for
  up to 60 seconds after the snippet finishes; the runner process is then
  stopped. Browser previews stay alive until the next run instead.
- Magic comments (`//?`) evaluate after the statement containing the line
  finishes; in a multiline statement there is no intermediate log point.
- Package type resolution supports root `exports` and exact `./subpath` entries
  with `types`/`import`/`require`/`node`/`browser`/`default` conditions.
  Wildcard subpath export patterns are not resolved.
- The in-app npm `.npmrc` is written to a temporary `--userconfig` file, so
  relative paths inside it (for example `cafile`) resolve against that temp
  directory; use absolute paths.
- Automatic update downloads require HTTPS and Windows auto-installation
  verifies a published SHA-256 checksum before launch; HTTPS-to-HTTP redirects
  are refused, and releases without a checksum open the download in your browser
  instead. Checksums are not code signatures, so trust still depends on the
  HTTPS release or feed source. Custom update feeds and `JSSANDBOX_UPDATE_FEED`
  must use HTTPS; the explicit `JSSANDBOX_ALLOW_INSECURE_UPDATES=1` override
  allows plain HTTP for local testing only. GitHub release checksums can come
  from the asset `digest` field or a published checksum asset/manifest.
- Automatic update checks use GitHub Releases for the repository in
  `package.json` (or `JSSANDBOX_UPDATE_REPO`), with an optional custom JSON feed via
  `JSSANDBOX_UPDATE_FEED` or **Settings → Advanced**. GitHub's unauthenticated API
  is rate-limited; set `JSSANDBOX_GITHUB_TOKEN` for private repositories or busy
  networks.
- Native update notifications depend on the operating system notification
  service and may be suppressed by Focus Assist or notification settings.
- Run history, the crash-recovery snapshot, recent files, snapshots, benchmark
  baselines and environment profiles live in the webview `localStorage` (keys
  `jssandbox:runs.v1`, `jssandbox:crash-session.v1`, `jssandbox:recent-files.v1`,
  `jssandbox:snapshots.v1`, `jssandbox:bench-baselines.v1`,
  `jssandbox:env-profiles.v1` and `jssandbox:env.v1`); clearing app storage
  clears them. Crash recovery restores all tabs and the active tab's last output
  snapshot only (not lab results).
- Secret environment variables are stored in plaintext in local app storage and
  the redaction is output-side (enabled secret values of three or more
  characters); it is not a protection against code that transforms or partially
  prints a secret. The AI privacy guard adds pre-request redaction of enabled
  Secret values and common token patterns with an exact payload preview, but it
  is best-effort pattern/substring matching, not a guarantee against encoded,
  transformed or unknown secret formats — review the payload before sending
  sensitive material. Full data backups are plain JSON and include non-secret
  environment values and `.npmrc` contents; secret values are included as
  stored locally because a backup is meant to restore this machine.
- File-backed tab external change detection polls every 5 seconds and on window
  focus/visibility (not an OS file watcher); clean tabs reload automatically
  while dirty tabs ask before discarding local edits. **Auto-save files** is
  opt-in and writes roughly 900 ms after edits; Save and Save As remain
  explicit. The native open/save commands reject files larger than 5 MB.
  Project Mode/folder trees, create/rename/delete and drag-and-drop remain
  future work.
- Console output is capped per run (5,000 entries or about 2,000,000 characters
  in the Rust runner and browser preview, plus matching caps in the renderer)
  and coalesced into short UI batches; reaching a limit adds a single
  truncation warning instead of freezing the window. A run that is cancelled,
  times out or reaches its idle limit also terminates any child processes it
  started in its process group/job.
- Environment variables supplied to snippets block `JSSANDBOX_*` internal names
  and Node/loader/TLS override variables (`NODE_OPTIONS`, `NODE_PATH`,
  `NODE_EXTRA_CA_CERTS`, `NODE_TLS_REJECT_UNAUTHORIZED`, `LD_PRELOAD`,
  `LD_LIBRARY_PATH`, `LD_AUDIT`, `DYLD_*`, `SSL_CERT_*`, CA bundle overrides and
  git TLS overrides) case-insensitively; ordinary variables such as `PATH` and
  proxy settings pass through.
- File saves are written atomically through a temporary sibling file and the
  5 MB limit is measured in UTF-8 bytes. The local `secrets.json` fallback is
  created with owner-only permissions on Unix and a corrupt file is reported
  instead of being silently overwritten. The transient run cache lives in the
  per-user app cache directory, not a shared temp path.
- Embed snippets are self-contained sandboxed `<iframe srcdoc>` documents. They
  require a host page or Markdown renderer that allows sandboxed iframes/raw
  HTML, are read-only snapshots of compiled browser code, and include no Node
  APIs or environment values.
- The guided tour covers six high-level surfaces and persists completion
  locally; it is not a full onboarding course or interactive tutorial.
- Online/Offline status comes from the webview's `navigator.onLine` and
  online/offline events. Local model servers (Ollama/LM Studio) and a reachable
  local npm registry/cache may still work while offline; automatic update checks
  are skipped while offline and manual checks explain the connection requirement.
- High contrast overrides UI chrome variables and focus outlines; Monaco syntax
  colors still come from the selected editor theme.
- Bug capsules and workspace snapshots store plain JSON (`.jssandbox`), not zip
  archives. Version-2 snapshots restore workspace tabs, the settings subset and
  non-secret environment values/base URLs; secret values are always exported as
  `[REDACTED]` and cannot be restored from the file. Notebook mode does not
  exist yet, so snapshots cover workspace tabs rather than notebook cells.
- Output snapshots keep one expected output per tab and compare the latest run
  output only; they do not snapshot DOM previews, files or lab results.
- Benchmark numbers are single-run measurements with warmup and time budgets;
  memory is a heap delta (Node) or `performance.memory` when available (Browser)
  and can vary with machine load. Baselines compare by benchmark name.
- Runtime matrix runs are sequential and isolated; Browser runs use a hidden
  sandboxed iframe and Hybrid uses happy-dom, so the matrix does not include
  interactive preview state. Capability warnings are static source heuristics.
- The error explainer is offline and rule-based; unknown errors fall back to a
  generic checklist and no AI call is made automatically.
- Console search/filter, pins and grouping apply to the output of the current
  run; earlier runs are inspected through Run history and Run diff.
- Standalone HTML export targets the Browser runtime bundle and does not include
  Node.js APIs or JsSandbox environment variables.
- AI responses are non-streaming.
- The UI is optimized for Windows; the Tauri configuration also targets macOS
  and Linux. The operating system webview can differ slightly between those
  platforms, and the automated E2E checks cover Windows only.

## Sponsor

[![Sponsor JsSandbox on GitHub](https://img.shields.io/badge/Sponsor%20JsSandbox-%E2%9D%A4-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/malikrajat)

JsSandbox is free and MIT-licensed. If it helps you or your company, please consider sponsoring development on GitHub Sponsors: **https://github.com/sponsors/malikrajat**.

The same Sponsor button is built into the software itself — in the title bar, under **Help → Sponsor JsSandbox on GitHub**, and on the **About JsSandbox** page — so you can support the project without leaving the app. You can also help at no cost by starring the repository, sharing JsSandbox with a teammate, reporting bugs, or contributing documentation and fixes. Thank you for being part of this journey.

GitHub also shows a Sponsor button on the repository thanks to [`.github/FUNDING.yml`](.github/FUNDING.yml).

![Sponsor card in the About JsSandbox dialog](docs/sponsor.png)

## License

MIT © 2025–2026 Rajat Malik and JsSandbox contributors. See [LICENSE](LICENSE).

## Other Libraries

### UI Components

| Library                            | Description                                                                                     | npm Link                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **@codewithrajat/rm-ng-drop**      | Angular 22 file drop, file preview and searchable dropdown with signals and zone-less rendering | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-drop.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-drop)     |
| **rm-range-slider**                | Lightweight two-thumb range slider with tooltips and color customization                        | [![npm](https://img.shields.io/npm/v/rm-range-slider.svg)](https://www.npmjs.com/package/rm-range-slider)                         |
| **rm-ng-range-slider**             | Angular-specific version of the dual range slider                                               | [![npm](https://img.shields.io/npm/v/rm-ng-range-slider.svg)](https://www.npmjs.com/package/rm-ng-range-slider)                   |
| **rm-carousel**                    | Simple, responsive carousel component                                                           | [![npm](https://img.shields.io/npm/v/rm-carousel.svg)](https://www.npmjs.com/package/rm-carousel)                                 |
| **rm-image-slider**                | Minimal image slider with smooth transitions                                                    | [![npm](https://img.shields.io/npm/v/rm-image-slider.svg)](https://www.npmjs.com/package/rm-image-slider)                         |
| **rm-ng-star-rating**              | Configurable Angular star rating component with readonly mode                                   | [![npm](https://img.shields.io/npm/v/rm-ng-star-rating.svg)](https://www.npmjs.com/package/rm-ng-star-rating)                     |
| **@codewithrajat/rm-ng-typeahead** | Angular autocomplete/typeahead component with search suggestions and keyboard navigation        | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-typeahead.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-typeahead) |
| **@codewithrajat/rm-ng-editor**    | Rich text editor component for Angular applications with customizable toolbar support           | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-editor.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-editor) |
| **@codewithrajat/universal-document-viewer**    | Rich text editor component for Angular applications with customizable toolbar support           | [![npm](https://img.shields.io/npm/v/@codewithrajat/universal-document-viewer.svg)](https://www.npmjs.com/package/@codewithrajat/universal-document-viewer) |
| **@codewithrajat/universal-player** | Framework-agnostic universal media player for video, audio, images and embeds. One headless TypeScript core, one `<universal-player>` web component and adapters for React, Vue, Angular, Svelte 4 and Svelte 5. Automatic engine selection across native, HLS, DASH, YouTube, Vimeo, generic embed and chunked playback. **Zero runtime dependencies, tree-shakeable, ESM-only** — built-in captions, quality, chapters, playlists, surveys, theming, i18n, keyboard shortcuts and WCAG 2.2 AA-oriented markup. |  [![npm](https://img.shields.io/badge/npm-1.0.0-blue?logo=npm)](https://www.npmjs.com/package/@codewithrajat/universal-player) |

---

### Monitoring & Diagnostics

| Library                        | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Link                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **@codewithrajat/rm-logvault** | Offline-first browser error tracking, logging and one-file diagnostics export. Redacts PII before writing, stores in IndexedDB, uploads only to your own endpoint. **Zero dependencies, tree-shakeable, framework-agnostic** — React, Vue, Angular, axios and TanStack Query adapters included.| [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-logvault.svg)](https://www.npmjs.com/package/@codewithrajat/rm-logvault) |
| **@codewithrajat/tracepulse**  | Zero-dependency API request monitoring, timing and performance observability. Instruments `fetch()` and XHR automatically, measures queue, time-to-response, response-body and UI-render phases, classifies warning/critical thresholds and prints colour-coded console reports or self-contained HTML/JSON exports — no backend, agent or account. **Zero dependencies, tree-shakeable, framework-agnostic** — React, Angular, Vue, Svelte, Node and edge-runtime recipes included. | [![npm](https://img.shields.io/badge/npm-1.0.0-blue?logo=npm)](https://www.npmjs.com/package/@codewithrajat/tracepulse)         |
| **@codewithrajat/runtime-debug-panel** | Framework-independent runtime diagnostics overlay for browser JavaScript. A Lit/Web Components floating panel in Shadow DOM with an Overview tab (this tab's JavaScript heap, event-loop-derived CPU estimate, origin storage, fourteen-day local trends) and a TracePulse tab listing live request timings from the optional `@codewithrajat/tracepulse` peer. Powered by a headless runtime core: lifecycle controller, strictly serial sampling engine, collector registry, bounded frozen snapshot store and capability detection. **Explicit ESM subpath exports, tree-shakeable, no backend, agent or account.** | [![npm](https://img.shields.io/npm/v/@codewithrajat/runtime-debug-panel.svg)](https://www.npmjs.com/package/@codewithrajat/runtime-debug-panel) |

---

### PDF & Export Libraries

| Library                                | Description                                                                        | npm Link                                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| **rm-ng-export-to-csv**                | Export JSON data to CSV with zero dependencies                                     | [![npm](https://img.shields.io/npm/v/rm-ng-export-to-csv.svg)](https://www.npmjs.com/package/rm-ng-export-to-csv)                               |
| **@codewithrajat/rm-ng-pdf-export**    | Image-based PDF export tool for Angular applications                               | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-pdf-export.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-pdf-export)       |
| **@codewithrajat/rm-ng-structure-pdf** | Generate structured PDFs for reports, invoices, or documents                       | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-structure-pdf.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-structure-pdf) |
| **@codewithrajat/rm-ng-pdf-viewer**    | Angular PDF viewer component with zoom, navigation, and document rendering support | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-pdf-viewer.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-pdf-viewer)       |

---

### Chrome Extension

| Library                | Description                                                          | Link                                                                                                                                    |
| ---------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **quickocr**           | Chrome extension that extracts text from images using OCR technology | [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/quickocr/releases)           |
| **readLoude**          | Chrome extension that reads web pages aloud, e.g. articles           | [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/readLoude/releases)          |
| **ai-assistant-reply** | AI Chrome extension to auto-generate replies on LinkedIn posts       | [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/ai-assistant-reply/releases) |

---

### VS Code Extension

| Library                   | Description                                                                                         | Link                                                                                                                                                                                                                                                                                                                                     |
| ------------------------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **dead-css-cleaner**      | VS Code extension for identifying and cleaning unused CSS styles                                    | [![Install](https://img.shields.io/badge/Install-VS_Code-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=RajatMalik.dead-css-cleaner) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/dead-css-cleaner/releases)           |
| **file-coverage-insight** | VS Code extension for automatically generated component file coverage on open                       | [![Install](https://img.shields.io/badge/Install-VS_Code-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=RajatMalik.file-coverage-insight) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/file-coverage-insight/releases) |
| **npmDepScript**          | Run npm scripts and review outdated, deprecated and vulnerable dependencies without leaving VS Code | [![Install](https://img.shields.io/badge/Install-VS_Code-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=RajatMalik.npm-dep-script) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/npmDepScript)                          |
| **CommitWriter** | Generate AI commit messages from your staged Git diff in VS Code — OpenAI, Claude, Gemini, DeepSeek, OpenRouter, Ollama, LM Studio, llama.cpp, vLLM or OpenCode. Keys stay in the OS keychain. Never commits. | [![Install](https://img.shields.io/badge/Install-VS_Code-007ACC?logo=visualstudiocode&logoColor=white)](https://marketplace.visualstudio.com/items?itemName=RajatMalik.commitwriter) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/CommitWriter) |

---

### JetBrains Plugin

| Library | Description | Link |
| --- | --- | --- |
| **Commit Generator** | AI commit messages from the files you check in the Commit panel. Works in all JetBrains IDEs with OpenAI, Claude, Gemini, DeepSeek, Ollama and more. Keys stay in the OS keychain. Never commits. | [![Install](https://img.shields.io/badge/Install-JetBrains-000000?logo=jetbrains&logoColor=white)](https://plugins.jetbrains.com/plugin/36380-commit-generator) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/commit-generator) |

---

### Desktop Applications - All Platforms

| Library       | Description                                                                       | Link                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **deepwork**  | Cross-platform productivity application for focus sessions and deep work tracking | [![Website](https://img.shields.io/badge/Website-deepwork.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://deepwork.rajatmalik.dev/) [![Web App](https://img.shields.io/badge/Web_App-app.deepwork.rajatmalik.dev-success?logo=googlechrome&logoColor=white)](https://app.deepwork.rajatmalik.dev/) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/deepwork/releases) |
| **JsSandbox** | Free, open-source desktop JavaScript playground that runs your code as you type. Node.js, sandboxed browser and hybrid runtimes, TypeScript/JSX, in-app npm and optional bring-your-own-key AI. No account, no telemetry. | [![Website](https://img.shields.io/badge/Website-jsandbox.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://jsandbox.rajatmalik.dev/) [![Download](https://img.shields.io/badge/Download-Windows-success?logo=windows&logoColor=white)](https://jsandbox.rajatmalik.dev/download.html) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/JsSandbox) |
| **Snapleaf** | Local-first screenshot studio for Windows 10/11. Press PrtSc, capture a rectangle, circle or freehand lasso, annotate inline or in a full studio editor, then copy, save or share via a local QR link. No account, no telemetry, MIT licensed. | [![Website](https://img.shields.io/badge/Website-snapleaf.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://snapleaf.rajatmalik.dev/) [![Download](https://img.shields.io/badge/Download-Windows_x64-success?logo=windows&logoColor=white)](https://github.com/malikrajat/snapleaf/releases/latest) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/snapleaf) |
| **AtlasGit** | Free, open-source, local-first visual Git workbench built with Rust, Tauri 2 and React 19. Multi-lane history map, three-pane Conflict Studio, interactive rebase, Gitflow and optional bring-your-own-key AI. No account needed. Windows and Linux, MIT licensed. | [![Website](https://img.shields.io/badge/Website-atlasgit.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://atlasgit.rajatmalik.dev/) [![Download](https://img.shields.io/badge/Download-Windows_%7C_Linux-success?logo=github&logoColor=white)](https://github.com/malikrajat/atlasgit/releases/latest) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/atlasgit) |
| **Kestrel** | Swift, lightweight file manager for Windows 11 and Linux, pairing File Explorer’s file-management power with Finder-style browsing. Seven views, tabs, Quick Look, tags, Smart Folders and fast indexed search. | [![Website](https://img.shields.io/badge/Website-kestrel.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://kestrel.rajatmalik.dev/) [![Download](https://img.shields.io/badge/Download-Windows_%7C_Linux-success?logo=github&logoColor=white)](https://github.com/malikrajat/kestrel/releases/latest) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/kestrel) |
| **HabitPilot** | Local-first health and habit tracking with consent-gated AI — Tauri v2 desktop app + React/PWA, on-device webcam chew counting, deterministic analytics, and a Fastify AI gateway | [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/HabitPilot-main/releases) |

---

### Device Detection

| Library                    | Description                                    | npm Link                                                                                                                |
| -------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **rm-ng-device-detection** | Detect device type, OS, and browser in Angular | [![npm](https://img.shields.io/npm/v/rm-ng-device-detection.svg)](https://www.npmjs.com/package/rm-ng-device-detection) |

---

### Notifications

| Library                                  | Description                                                                                      | npm Link                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **rm-pushnotify**                        | Lightweight push-style toast notification utility                                                | [![npm](https://img.shields.io/npm/v/rm-pushnotify.svg)](https://www.npmjs.com/package/rm-pushnotify)                                               |
| **@codewithrajat/rm-toast-notification** | Cross-platform toast and desktop notification library for web, Angular, and desktop applications | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-toast-notification.svg)](https://www.npmjs.com/package/@codewithrajat/rm-toast-notification) |

---

### Layout & Dynamic Rendering

| Library                  | Description                                                                                 | Link                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **@codewithrajat/rm-ng-dynamic-layout** | Dynamic layout rendering engine for Angular applications using JSON-driven UI configuration | [![npm](https://img.shields.io/npm/v/@codewithrajat/rm-ng-dynamic-layout.svg)](https://www.npmjs.com/package/@codewithrajat/rm-ng-dynamic-layout) |

---

### Developer Tools & Extensions

| Library                        | Description                                                     | npm Link                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **rm-colorful-console-logger** | Structured and colorized console logging utility for developers | [![npm](https://img.shields.io/npm/v/rm-colorful-console-logger.svg)](https://www.npmjs.com/package/rm-colorful-console-logger) |

---

### Meta & Personal Branding

| Library         | Description                                                      | npm Link                                                                                          |
| --------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **about-rajat** | Developer portfolio package for branding and quick personal info | [![npm](https://img.shields.io/npm/v/about-rajat.svg)](https://www.npmjs.com/package/about-rajat) |


---

### Websites & Live Products

| Website | Description | Link |
| --- | --- | --- |
| **rajatmalik.dev** | Personal portfolio and engineering site: role fit, skills, 15+ years of experience, 30+ open-source libraries and tools, talks, selected product work and 150+ technical articles. Hand-written HTML and CSS with **no framework and no build step**, published from GitHub Pages with structured data and plain-text profiles for search engines and AI assistants. | [![Website](https://img.shields.io/badge/Website-rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://rajatmalik.dev/) |
| **dailymilk.rajatmalik.dev** | **DailyMilk** — free, installable dairy operations PWA for milk delivery businesses. Tracks milkmen, daily milk entries, milk rates and price lists, purchases and customer payments, then turns them into CSV and PDF reports, with full JSON database export/import and offline support. Built with an **Angular signals** dashboard and Firebase auth/storage; installable on Android, iOS, Windows, macOS and Linux. | [![Website](https://img.shields.io/badge/Website-dailymilk.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://dailymilk.rajatmalik.dev/) |
| **rent.rajatmalik.dev** | **Rents Collections** — a calm, secure workspace for landlords and property managers to keep tenancies, rent schedules and payment reminders in one place instead of scattered across spreadsheets and notes. Responsive React interface with a dark, focused UI. | [![Website](https://img.shields.io/badge/Website-rent.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://rent.rajatmalik.dev/) |
| **metapurge.rajatmalik.dev** | **Remove image metadata** — a calm, private workspace where you drop a photo, see every field it carries (GPS coordinates, camera serial, timestamps, software tags, XMP/IPTC blocks, embedded thumbnails) and strip the ones you choose. Everything runs in the browser: no upload, no account, no server, and JPEG, PNG, WebP, GIF, TIFF, SVG and ICO are rewritten without recompressing a single pixel. Dark, responsive, keyboard-friendly UI with per-field control and a verified result. | [![Website](https://img.shields.io/badge/Website-metapurge.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://metapurge.rajatmalik.dev/) |
| **deepwork.rajatmalik.dev** | **Product site for DeepWork** — the page that explains a free, local-first focus timer, task board and habit tracker, and hands you the download. Angular 22, prerendered at build time into one static `index.html`, so every word reads with JavaScript off and for crawlers that never run it; no router, no lazy loading, no animation library, no component styles. Eight written guides and four legal documents ship as plain static files, every screenshot is a production build of the real app, the visitor count is a first-party beacon, and a 500-assertion audit drives the built page at ten widths. | [![Website](https://img.shields.io/badge/Website-deepwork.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://deepwork.rajatmalik.dev/) |
| **DeepWork** | **Free, open-source, 100% local focus timer, task board and habit tracker** — a Tauri 2 desktop app for Windows, macOS and Linux plus an installable Angular 22 PWA, with SQLite on disk through `tauri-plugin-sql` (localStorage in the browser), fourteen screens covering the Pomodoro timer, Eisenhower matrix, Jira-style task board, day planner, habits, journal, standing reminders and Time by Task, and analysis that is deterministic arithmetic and rules rather than AI; no account, no backend, no telemetry in the desktop build, MIT licensed. Ships five CI-built installers, 1,514 Vitest cases across 106 spec files, 127 Playwright flows, a 90% coverage gate on the logic layer and 17 written feature specs. | [![Web App](https://img.shields.io/badge/Web%20App-app.deepwork.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://app.deepwork.rajatmalik.dev/) |
| **canvas.rajatmalik.dev** | **Canvas Studio** — "Your words, art-directed." | [![Website](https://img.shields.io/badge/Website-canvas.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://canvas.rajatmalik.dev/) |
| **checkrolefit.rajatmalik.dev** | **Role Fit Analyzer** — privacy-first, frontend-only web app that scores a resume against one job posting (0–100, with matched, partial and missing requirements) and builds a truthful, job-specific LaTeX PDF in the browser. No account, no upload server. | [![Website](https://img.shields.io/badge/Website-checkrolefit.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://checkrolefit.rajatmalik.dev/) |
| **jsandbox.rajatmalik.dev** | **JsSandbox** — free, open-source desktop JavaScript playground that runs your code as you type, with a download page for the Windows installer. | [![Website](https://img.shields.io/badge/Website-jsandbox.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://jsandbox.rajatmalik.dev/) |
| **snapleaf.rajatmalik.dev** | **Snapleaf** — free, local-first screenshot studio for Windows 10/11 with inline and studio annotation, auto-numbered steps, pixelate redaction and QR sharing. No account, no telemetry, MIT licensed. | [![Website](https://img.shields.io/badge/Website-snapleaf.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://snapleaf.rajatmalik.dev/) |
| **atlasgit.rajatmalik.dev** | **AtlasGit** — official site with downloads and documentation for the local-first visual Git workbench, with an interactive Conflict Studio demo and real app screenshots. Static HTML, CSS and vanilla JavaScript. | [![Website](https://img.shields.io/badge/Website-atlasgit.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://atlasgit.rajatmalik.dev/) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/atlasgit-web) |
| **kestrel.rajatmalik.dev** | **Kestrel** — product site for the private, offline file manager for Windows 11 and Linux, showing its seven views, Finder-style flow, power tools and performance figures. | [![Website](https://img.shields.io/badge/Website-kestrel.rajatmalik.dev-blue?logo=googlechrome&logoColor=white)](https://kestrel.rajatmalik.dev/) [![GitHub](https://img.shields.io/badge/GitHub-Repository-blue?logo=github)](https://github.com/malikrajat/kestrel-web) |

---


### All Packages

Browse all my packages:

- [npm: @codewithrajat](https://www.npmjs.com/~codewithrajat)
- [npm: rajatmalik](https://www.npmjs.com/~rajatmalik)
- [GitHub: @malikrajat](https://github.com/malikrajat?tab=repositories)

---

## Author

JsSandbox is designed and built by **Rajat Malik**, a senior lead software engineer
and frontend architect. The app includes a **Developer & hire** section for
recruiters, project managers and teams looking for senior frontend leadership.

**Rajat Malik**

Full-Stack Developer and Frontend Architect at Siemens with 15+ years building scalable enterprise platforms, specializing in micro-frontends, AI-native development, React, and Angular.
Author of 30+ open-source libraries and 150+ technical articles, driving innovation through developer-friendly tools, performance optimization, and AI-assisted workflows.

### GET IN TOUCH

- Portfolio:  [rajatmalik.dev](https://rajatmalik.dev)
- Email:      [support@rajatmalik.dev](mailto:support@rajatmalik.dev)
- LinkedIn:   [errajatmalik](https://linkedin.com/in/errajatmalik)
- GitHub:     [@malikrajat](https://github.com/malikrajat)
- npm:        [rajatmalik](https://www.npmjs.com/~rajatmalik)

### SOCIAL PRESENCE

- Threads:    [rajatmalik](https://www.threads.net/@er.rajatmalik)
- Twitter/X:  [rajatmalik](https://x.com/er_rajatmalik)
- BlueSky:    [rajatmalik](http://devrajat.bsky.social)

### CONTENT & WRITING

- Medium:    [rajatmalik](https://medium.com/@codewithrajat)
- Dev.to:    [rajatmalik](https://dev.to/codewithrajat)
- Substack:   [rajatmalik](https://codewithrajat.substack.com)
- Hashnode:   [rajatmalik](https://hashnode.com/@codeswithrajat)

---

<p align="center">
  Made with dedication by <a href="https://rajatmalik.dev">Rajat Malik</a>
</p>
