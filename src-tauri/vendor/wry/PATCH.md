# Vendored `wry` 0.58.2 patch

Source: crates.io `wry` 0.58.2 (Apache-2.0 OR MIT; see `LICENSE-*` in this
directory). Vendored via `[patch.crates-io]` in `src-tauri/Cargo.toml`.

## Why

WebView2 has no main-frame-only document-created script registration API. wry
0.58.2 registers every `initialization_script` and the `window.ipc` bridge on
all frames on Windows, even when `for_main_frame_only` is `true`. Tauri marks
its IPC bootstrap and plugin scripts as main-frame-only; without this patch,
sandboxed iframes (such as JsSandbox's browser preview) could see
`window.__TAURI_INTERNALS__`, `window.ipc`, and Tauri plugin globals.

## Change

`src/webview2/mod.rs`:

- Added `main_frame_only_script(script)` which wraps a script in
  `if (window.top === window) { ... }`.
- Applied the guard to initialization scripts with
  `for_main_frame_only == true`.
- Applied the guard to the injected `window.ipc` bridge script.

Scripts explicitly marked `for_main_frame_only == false` still run in all
frames.

## Upstream / removal

Remove this vendored crate and the `[patch.crates-io]` section once a wry
release honors main-frame-only scripts on Windows. Verify with
`npm run check -- preview-isolation`: the preview iframe must report
`INTERNALS=undefined` and `IPC_BRIDGE=undefined`.
