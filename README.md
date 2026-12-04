# JsSandbox

**A free, open-source JavaScript playground for your desktop.**

JsSandbox is a from-scratch, MIT-licensed scratchpad where JavaScript, TypeScript,
JSX, and TSX run as you type. It is not affiliated with, copied from, or built on
top of any commercial application. There is no subscription, license key, or
locked tier.

![JsSandbox screenshot](docs/screenshot.png)

## Everything included

### Workspace
- **Multiple tabs** with independent code, language, runtime, and output.
- **Open, save and save-as** from the File menu, with automatic
  language detection and re-open for closed tabs.
- **Snippet library** for saving and reopening reusable pieces.
- **Persistent workspace** — tabs, snippets, themes, settings, environment
  variables, code, and layout survive restarts.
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
- **Node.js runtime** in a dedicated utility process.
- **Browser runtime** in a sandboxed web view, with a live DOM/canvas preview.
- **Browser & Node.js hybrid runtime** with Node APIs plus a DOM, and a live
  rendered DOM snapshot preview.
- **Prettier formatting** with configurable print width, quotes, semicolons,
  trailing commas, bracket spacing, arrow parentheses and more.
- **Vim key-bindings** and configurable editor behavior.
- **Runaway protection** with a 20-second timeout, stop, and clear controls.
- **REPL-style results** — every top-level expression displays its value, with a line
  label, as soon as it runs.
- **Resilient execution** — a runtime error no longer throws away earlier output.
  Independent top-level expressions keep running, and each error is reported on
  its own line.

### Packages and environment
- **In-app npm package manager**: install and remove packages in the current
  workspace, with live npm output. Install scripts are opt-in.
- **Custom `.npmrc`** for registry, SSL and auth settings used by npm installs.
- **Import npm packages** directly in snippets; they are bundled with esbuild.
- **Environment variables** shared by Node.js and Browser snippets.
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
- Copy any entry, clear output, and see the final result inline.
- Compile/runtime errors with source-mapped locations and editor markers.

### AI assistant
- **Bring your own key** for more than 40 cloud, local and custom providers.
- Works with OpenAI, Anthropic, Gemini, Mistral, Groq, OpenRouter, DeepSeek,
  xAI, Together, Fireworks, Perplexity, Cohere, Ollama, LM Studio, vLLM and
  other OpenAI/Anthropic-compatible servers.
- **Test connection** before you use the assistant.
- Uses the current code as context, can generate snippets, and can replace or
  append code into the editor.
- API keys are stored per provider with Windows DPAPI credential protection
  (or the operating system's secure storage elsewhere) and are used only in the
  main process.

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

Requires Node.js 20 or newer for development. The packaged app needs Node.js
and npm only if you want to use the in-app package manager.

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run start
```

Windows installer:

```bash
npm run dist
```

The installer is written to `release/`. An unpacked build can be produced with
`npm run pack:dir`.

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

### Environment variables
Open **Settings → Environment** and add key/value pairs. Enabled variables are
passed to Node.js snippets through `process.env` and exposed as `process.env` in
the Browser preview. They are stored locally on this machine in the app profile
(not encrypted).

### Appearance and editor settings
Open **Settings → Appearance** to choose a theme, font family, and font size,
or to show/hide the single-tab bar, activity bar and status bar.

Open **Settings → Editor** to control line wrap, Vim keys, bracket closing,
ligatures, line numbers, invisible characters, active-line highlighting,
autocomplete, linting, hover information and signature hints.

### Formatting
**Settings → Formatting** configures Prettier. You can enable auto-format on run
and set print width, tab width, semicolons, single quotes, quote props, JSX
quotes, trailing commas, bracket spacing and arrow-function parentheses. Use
**Actions → Format Document** (or `Ctrl+Alt+F`) to format without running.

### Browser runtime
Use the runtime selector in the status bar to switch a tab between **Node.js**,
**Browser**, and **Browser & Node.js**.

Browser snippets run in a sandboxed iframe. DOM work, canvas, WebGL, and
framework previews render in the web view; npm packages are bundled for the
browser. Node.js built-ins such as `fs` and `path` are not available there. For
storage compatibility, `localStorage` and `sessionStorage` fall back to an
in-memory implementation inside the sandbox.

**Browser & Node.js** runs code in a utility process with Node APIs plus a
happy-dom DOM. It previews the resulting DOM as a live snapshot, so it is ideal
for scripts that need both sides but not for interactive browser apps or canvas
rendering. Use the Browser runtime for those.

![Hybrid runtime](docs/hybrid.png)

### General and advanced settings
**Settings → General** controls auto-run, auto-logging top-level expression
values, the default runtime and language for new tabs, and close-tab
confirmation.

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

- **Update now** downloads the Windows installer from the release asset,
  verifies the transfer, opens the installer and closes JsSandbox so the installer
  can replace the files. On other platforms the download opens in the default
  browser.
- **Remind me later** suppresses the prompt for 24 hours.
- **Skip this version** suppresses the prompt for that version until a newer one
  appears. A manual **Check for updates** still shows it.

Publish the installer as a GitHub release asset named like
`JsSandbox-0.6.0-Setup.exe`. JsSandbox detects the newest non-prerelease release and
selects the matching asset for the current platform. The default repository is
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
  "version": "0.6.0",
  "url": "https://example.com/jssandbox/JsSandbox-0.6.0-Setup.exe",
  "notes": "What changed in this release.",
  "publishedAt": "2026-12-01"
}
```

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
renderer after saving; requests are made from the Electron main process.

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl` / `Cmd` + `Enter` | Run the current tab |
| `Ctrl` / `Cmd` + `T` | New tab |
| `Ctrl` / `Cmd` + `I` | Open NPM packages |
| `Ctrl` / `Cmd` + `,` | Open settings |
| `Ctrl` / `Cmd` + `Alt` + `F` | Format the current tab |
| `Ctrl` / `Cmd` + `A` | Select all |
| `Esc` | Close a modal or the AI drawer |
| Drag dividers | Resize editor/output and console/preview |
| Double-click a divider | Reset its split |

## How it works

1. The renderer sends code and settings over a small preload IPC bridge.
2. The main process instruments top-level expressions for REPL-style results
   and bundles the snippet with esbuild (ESM, inline source maps). Runtime
   errors are isolated per top-level expression so later statements can keep
   running.
3. **Node.js** code is written to a temporary `.mjs` file and executed by a
   dedicated Electron utility process. Console output, results, and errors
   stream back over IPC.
4. **Browser** code is compiled for the browser and imported by a sandboxed
   iframe. The iframe relays console output and results over `postMessage`.
5. **npm** operations run through the local Node.js/npm installation and stream
   their output to the packages panel.

## Security and privacy

**Node.js snippets run with the full privileges of your user account.** JsSandbox
is a local development tool, not a security sandbox for hostile code. Only run
code you trust.

Browser snippets run in a sandboxed iframe with no Node.js access. The renderer
uses `contextIsolation`, has no Node integration, and exposes only a narrow IPC
API. package installation scripts are opt-in. AI keys use the operating
system's secure storage when available.

## Development

```text
src/
  main/        Electron main process, compiler, runner, packages, AI, secrets
  preload/     Narrow IPC bridge
  renderer/    React UI, Monaco, web view, settings, snippets, assistant
  shared/      Types shared by all processes
scripts/       Playwright smoke tests and icon generation
```

Useful commands:

```bash
npm run typecheck
npm run smoke
npm run pack:dir
npm run dist
```

The `scripts/check-*.mjs` files are end-to-end checks for tabs, packages,
browser preview, AI, themes, and the packaged app.

## Limitations and next steps

- Package declarations are read from `node_modules` in the workspace. Packages
  without bundled or installed `@types` declarations cannot provide autocomplete
  until their types package is installed.
- The **Browser & Node.js** preview is a rendered DOM snapshot, not an
  interactive Chromium view. Use the Browser runtime for interaction, canvas
  and WebGL.
- A syntax or other compile error still prevents execution because no valid
  program can be produced. Runtime errors are isolated per top-level
  expression: earlier results stay visible, later independent expressions
  continue, and the error is marked on the line that threw.
- Automatic update checks use GitHub Releases for the repository in
  `package.json` (or `JSSANDBOX_UPDATE_REPO`), with an optional custom JSON feed via
  `JSSANDBOX_UPDATE_FEED` or **Settings → Advanced**. GitHub's unauthenticated API
  is rate-limited; set `JSSANDBOX_GITHUB_TOKEN` for private repositories or busy
  networks.
- Native update notifications depend on the operating system notification
  service and may be suppressed by Focus Assist or notification settings.
- AI responses are non-streaming.
- The UI is optimized for Windows; the build configuration also targets macOS
  and Linux.

## Author

JsSandbox is designed and built by **Rajat Malik**, a senior lead software engineer
and frontend architect. The app includes a **Developer & hire** section for
recruiters, project managers and teams looking for senior frontend leadership.

- [rajatmalik.dev](https://rajatmalik.dev/)
- [contact@rajatmalik.dev](mailto:contact@rajatmalik.dev)
- [LinkedIn](https://www.linkedin.com/in/errajatmalik/)
- [GitHub](https://github.com/malikrajat)

## License

MIT © 2026 Rajat Malik and JsSandbox contributors. See [LICENSE](LICENSE).
