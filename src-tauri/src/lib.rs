#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod commands;
mod engine;
mod files;
mod migration;
mod models;
mod packages;
mod runner;
mod secrets;
mod state;
mod types_service;
mod updates;

use tauri::utils::config::WebviewUrl;
use tauri::{
    webview::{PageLoadEvent, WebviewWindowBuilder},
    AppHandle, Manager, RunEvent, WebviewWindow,
};
use tauri_plugin_opener::OpenerExt;

#[cfg(target_os = "macos")]
use tauri::menu::{Menu, PredefinedMenuItem, Submenu};

use state::AppState;

/// The browser runtime iframe is intentionally a permissive sandbox. It runs
/// with `sandbox` enabled and an opaque origin; the main window keeps its
/// stricter CSP below.
const PREVIEW_CSP: &str = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src * data: blob:; media-src *; font-src * data:; connect-src *; worker-src blob:; base-uri 'none'; form-action 'none';";

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(windows)]
            set_app_user_model_id(if cfg!(debug_assertions) {
                "com.jssandbox.app.dev"
            } else {
                "com.jssandbox.app"
            });

            let state = AppState::new(app.handle())
                .map_err(|error| -> Box<dyn std::error::Error> { error.into() })?;
            app.manage(state);

            #[cfg(not(windows))]
            {
                use tauri_plugin_notification::NotificationExt;
                let handle = app.handle().clone();
                let _ = app
                    .notification()
                    .on_action(move |_| updates::focus_main(&handle));
            }

            #[cfg(target_os = "macos")]
            configure_application_menu(app.handle())?;

            create_main_window(app.handle())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app_info,
            commands::run_start,
            commands::run_cancel,
            commands::code_compile,
            commands::packages_list,
            commands::packages_start,
            commands::packages_cancel,
            commands::ai_has_key,
            commands::ai_set_key,
            commands::ai_clear_key,
            commands::ai_chat,
            commands::ai_models,
            commands::updates_check,
            commands::updates_notify,
            commands::updates_download,
            commands::shell_open_external,
            commands::file_open,
            commands::file_save,
            commands::file_read_path,
            commands::workspace_preview,
            commands::reveal_path,
            commands::dialog_pick_directory,
            commands::types_load,
            commands::menu_action,
        ])
        .build(tauri::generate_context!())
        .expect("error while building the JsSandbox application")
        .run(|app, event| match event {
            RunEvent::ExitRequested { api, code, .. } => {
                #[cfg(target_os = "macos")]
                if code.is_none() {
                    api.prevent_exit();
                }
                #[cfg(not(target_os = "macos"))]
                let _ = (api, code);
            }
            #[cfg(target_os = "macos")]
            RunEvent::Reopen {
                has_visible_windows,
                ..
            } => {
                if !has_visible_windows {
                    let _ = create_main_window(app);
                }
            }
            RunEvent::Exit => {
                if let Some(state) = app.try_state::<AppState>() {
                    state.cleanup();
                }
            }
            _ => {}
        });
}

pub fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(window);
    }

    let migration_script = app
        .try_state::<AppState>()
        .map(|state| migration::take_electron_local_storage(&state.paths.user_data))
        .filter(|entries| !entries.is_empty())
        .map(|entries| {
            let json = serde_json::to_string(&entries).unwrap_or_else(|_| "{}".to_string());
            format!(
                r#"
                try {{
                  if (!localStorage.getItem('jssandbox:migrated-electron-v1')) {{
                    if (!localStorage.getItem('jssandbox:settings.v1')) {{
                      const migrated = {json};
                      for (const [key, value] of Object.entries(migrated)) {{
                        if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
                      }}
                    }}
                    localStorage.setItem('jssandbox:migrated-electron-v1', '1');
                  }}
                }} catch (error) {{}}
                "#
            )
        })
        .unwrap_or_default();

    let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("JsSandbox")
        .inner_size(1380.0, 880.0)
        .min_inner_size(940.0, 560.0)
        .resizable(true)
        .visible(false)
        .center()
        .background_color(tauri::utils::config::Color(11, 15, 20, 255))
        .browser_accelerator_keys(false)
        .zoom_hotkeys_enabled(false)
        .additional_browser_args("--disable-spell-checking")
        .devtools(cfg!(debug_assertions))
        .disable_drag_drop_handler()
        .on_web_resource_request(|request, response| {
            if request.uri().path().trim_start_matches('/') == "webview.html" {
                if let Ok(value) = tauri::http::HeaderValue::from_str(PREVIEW_CSP) {
                    response
                        .headers_mut()
                        .insert("content-security-policy", value);
                }
            }
        })
        .initialization_script(format!(
            "window.addEventListener('contextmenu', (event) => {{ event.preventDefault(); }}, true);\n{migration_script}"
        ))
        .on_page_load(|window, payload| {
            if matches!(payload.event(), PageLoadEvent::Finished)
                && !window.is_visible().unwrap_or(false)
            {
                let _ = window.show();
                let _ = window.set_focus();
            }
        })
        .on_new_window({
            let app = app.clone();
            move |url, _features| {
                if matches!(url.scheme(), "http" | "https" | "mailto") {
                    let _ = app.opener().open_url(url.to_string(), None::<&str>);
                }
                tauri::webview::NewWindowResponse::Deny
            }
        })
        .on_navigation({
            let app = app.clone();
            move |url| {
                if url.scheme() == "tauri"
                    || url.scheme() == "about"
                    || url.host_str() == Some("tauri.localhost")
                {
                    return true;
                }
                #[cfg(debug_assertions)]
                if url.scheme() == "http"
                    && url.host_str() == Some("127.0.0.1")
                    && url.port() == Some(5173)
                {
                    return true;
                }
                if matches!(url.scheme(), "http" | "https" | "mailto") {
                    let _ = app.opener().open_url(url.to_string(), None::<&str>);
                }
                false
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone())?;
    }

    let window = builder.build()?;
    match_electron_window_metrics(&window);

    let fallback = window.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(5)).await;
        if !fallback.is_visible().unwrap_or(false) {
            let _ = fallback.show();
            let _ = fallback.set_focus();
        }
    });

    Ok(window)
}

/// Electron's `width`/`height` describe the outer window, while Tauri's
/// builder uses the inner size. Measure the native frame once and size the
/// content so the visible window matches JsSandbox 2.x exactly.
fn match_electron_window_metrics(window: &WebviewWindow) {
    const OUTER_WIDTH: f64 = 1380.0;
    const OUTER_HEIGHT: f64 = 880.0;
    const MIN_OUTER_WIDTH: f64 = 940.0;
    const MIN_OUTER_HEIGHT: f64 = 560.0;

    let Ok(scale) = window.scale_factor() else {
        return;
    };
    let Ok(outer) = window.outer_size() else {
        return;
    };
    let Ok(inner) = window.inner_size() else {
        return;
    };

    let frame_width = (outer.width as f64 - inner.width as f64) / scale;
    let frame_height = (outer.height as f64 - inner.height as f64) / scale;
    let width = (OUTER_WIDTH - frame_width).max(1.0);
    let height = (OUTER_HEIGHT - frame_height).max(1.0);
    let min_width = (MIN_OUTER_WIDTH - frame_width).max(1.0);
    let min_height = (MIN_OUTER_HEIGHT - frame_height).max(1.0);

    let _ = window.set_size(tauri::Size::Logical(tauri::LogicalSize::new(width, height)));
    let _ = window.set_min_size(Some(tauri::Size::Logical(tauri::LogicalSize::new(
        min_width, min_height,
    ))));
    let _ = window.center();
}

#[cfg(windows)]
fn set_app_user_model_id(id: &str) {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID;

    let wide = std::ffi::OsStr::new(id)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect::<Vec<u16>>();
    unsafe {
        SetCurrentProcessExplicitAppUserModelID(wide.as_ptr());
    }
}

#[cfg(target_os = "macos")]
fn configure_application_menu(app: &AppHandle) -> tauri::Result<()> {
    let about = PredefinedMenuItem::about(app, Some("About JsSandbox"), None)?;
    let app_separator = PredefinedMenuItem::separator(app)?;
    let app_separator_2 = PredefinedMenuItem::separator(app)?;
    let edit_separator = PredefinedMenuItem::separator(app)?;
    let hide = PredefinedMenuItem::hide(app, None)?;
    let hide_others = PredefinedMenuItem::hide_others(app, None)?;
    let show_all = PredefinedMenuItem::show_all(app, None)?;
    let quit = PredefinedMenuItem::quit(app, None)?;
    let undo = PredefinedMenuItem::undo(app, None)?;
    let redo = PredefinedMenuItem::redo(app, None)?;
    let cut = PredefinedMenuItem::cut(app, None)?;
    let copy = PredefinedMenuItem::copy(app, None)?;
    let paste = PredefinedMenuItem::paste(app, None)?;
    let select_all = PredefinedMenuItem::select_all(app, None)?;

    let app_menu = Submenu::with_items(
        app,
        "JsSandbox",
        true,
        &[
            &about,
            &app_separator,
            &hide,
            &hide_others,
            &show_all,
            &app_separator_2,
            &quit,
        ],
    )?;
    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &undo,
            &redo,
            &edit_separator,
            &cut,
            &copy,
            &paste,
            &select_all,
        ],
    )?;
    let menu = Menu::with_items(app, &[&app_menu, &edit_menu])?;
    app.set_menu(menu)?;
    Ok(())
}
