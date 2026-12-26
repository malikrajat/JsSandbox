use tauri::{AppHandle, Manager, State};

use crate::models::{
    AiChatRequest, AiModelsRequest, AiModelsResponse, AiTextResponse, AppInfo, CompilePayload,
    CompileRequest, MenuAction, OpenFileResult, PackageInfo, PackageOperationRequest,
    PackageStarted, RunRequest, RunStarted, SaveFileRequest, SaveFileResult, TypeBundle,
    TypeRequest, UpdateCheckResult, UpdateDownloadRequest, UpdateDownloadResult,
    UpdateNotification, WorkspacePreview,
};
use crate::secrets;
use crate::state::{platform_name, AppState};

#[tauri::command]
pub fn app_info(state: State<'_, AppState>) -> AppInfo {
    AppInfo {
        version: state.paths.app_version.clone(),
        tauri: tauri::VERSION.to_string(),
        node: state.paths.node_version.clone(),
        webview: crate::state::webview_version(),
        cwd: state.paths.default_cwd.to_string_lossy().to_string(),
        platform: platform_name(),
    }
}

#[tauri::command]
pub fn run_start(
    app: AppHandle,
    state: State<'_, AppState>,
    request: RunRequest,
) -> Result<RunStarted, String> {
    state.runner.start(&app, &state.paths, request)
}

#[tauri::command]
pub fn run_cancel(state: State<'_, AppState>) {
    state.runner.cancel();
}

#[tauri::command]
pub async fn code_compile(
    state: State<'_, AppState>,
    request: CompileRequest,
) -> Result<CompilePayload, String> {
    if request.code.chars().count() > 2_000_000 {
        return Ok(CompilePayload::failure(
            "Compile error",
            "This snippet is too large. Keep it under 2 MB.",
        ));
    }
    if let Err(error) = crate::engine::validate_cwd(&request.cwd).await {
        return Ok(CompilePayload::failure("Compile error", error));
    }
    Ok(crate::engine::compile_snippet(
        &state.paths,
        request.code,
        request.language,
        request.cwd,
        request.runtime,
    )
    .await)
}

#[tauri::command]
pub fn packages_list(state: State<'_, AppState>, cwd: String) -> Vec<PackageInfo> {
    state.packages.list(&cwd)
}

#[tauri::command]
pub fn packages_start(
    app: AppHandle,
    state: State<'_, AppState>,
    request: PackageOperationRequest,
) -> Result<PackageStarted, String> {
    state.packages.start(&app, &state.paths, request)
}

#[tauri::command]
pub fn packages_cancel(state: State<'_, AppState>, job_id: Option<String>) {
    state.packages.cancel(job_id.as_deref());
}

#[tauri::command]
pub fn ai_has_key(state: State<'_, AppState>, provider_id: Option<String>) -> bool {
    let name = secrets::ai_key_secret_name(provider_id.as_deref());
    secrets::has_secret(&state.paths.secrets, &name)
}

#[tauri::command]
pub fn ai_set_key(
    state: State<'_, AppState>,
    provider_id: Option<String>,
    key: String,
) -> Result<(), String> {
    if key.trim().is_empty() {
        return Err("The API key is empty.".to_string());
    }
    if key.chars().count() > 20_000 {
        return Err("That API key is too long.".to_string());
    }
    let id = provider_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.chars().take(80).collect::<String>())
        .unwrap_or_else(|| "openai".to_string());
    let name = secrets::ai_key_secret_name(Some(&id));
    secrets::set_secret(&state.paths.secrets, &name, key.trim())
}

#[tauri::command]
pub fn ai_clear_key(state: State<'_, AppState>, provider_id: Option<String>) -> Result<(), String> {
    let id = provider_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.chars().take(80).collect::<String>())
        .unwrap_or_else(|| "openai".to_string());
    let name = secrets::ai_key_secret_name(Some(&id));
    secrets::clear_secret(&state.paths.secrets, &name)
}

#[tauri::command]
pub async fn ai_chat(
    state: State<'_, AppState>,
    request: AiChatRequest,
) -> Result<AiTextResponse, String> {
    crate::ai::chat(&state, request).await
}

#[tauri::command]
pub async fn ai_models(
    state: State<'_, AppState>,
    request: AiModelsRequest,
) -> Result<AiModelsResponse, String> {
    crate::ai::list_models(&state, request).await
}

#[tauri::command]
pub async fn updates_check(
    state: State<'_, AppState>,
    feed: Option<String>,
) -> Result<UpdateCheckResult, String> {
    Ok(crate::updates::check_for_updates(&state, feed).await)
}

#[tauri::command]
pub fn updates_notify(
    app: AppHandle,
    state: State<'_, AppState>,
    notification: UpdateNotification,
) -> bool {
    crate::updates::show_update_notification(&app, &state, notification)
}

#[tauri::command]
pub async fn updates_download(
    app: AppHandle,
    state: State<'_, AppState>,
    request: UpdateDownloadRequest,
) -> Result<UpdateDownloadResult, String> {
    crate::updates::download_update(&app, &state, request).await
}

#[tauri::command]
pub fn shell_open_external(app: AppHandle, url: String) -> Result<(), String> {
    crate::files::open_external(&app, &url)
}

#[tauri::command]
pub async fn file_open(app: AppHandle) -> Result<Option<OpenFileResult>, String> {
    tauri::async_runtime::spawn_blocking(move || crate::files::open_text_file(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn file_save(
    app: AppHandle,
    request: SaveFileRequest,
) -> Result<Option<SaveFileResult>, String> {
    tauri::async_runtime::spawn_blocking(move || crate::files::save_text_file(&app, request))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub fn file_read_path(path: String) -> Result<OpenFileResult, String> {
    crate::files::read_text_path(&path)
}

#[tauri::command]
pub fn workspace_preview(cwd: String) -> WorkspacePreview {
    crate::files::workspace_preview(&cwd)
}

#[tauri::command]
pub fn reveal_path(app: AppHandle, path: String) -> Result<(), String> {
    crate::files::reveal_path(&app, &path)
}

#[tauri::command]
pub async fn dialog_pick_directory(app: AppHandle) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || crate::files::pick_directory(&app))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn types_load(
    state: State<'_, AppState>,
    request: TypeRequest,
) -> Result<TypeBundle, String> {
    let fallback = vec![
        state.paths.engine_node_modules.clone(),
        state.paths.type_node_modules.clone(),
    ];
    Ok(tauri::async_runtime::spawn_blocking(move || {
        crate::types_service::load(&request, &fallback)
    })
    .await
    .unwrap_or_else(|_| TypeBundle::empty()))
}

#[tauri::command]
pub fn menu_action(
    app: AppHandle,
    state: State<'_, AppState>,
    action: MenuAction,
) -> Result<(), String> {
    if matches!(action, MenuAction::Quit) {
        state.cleanup();
        app.exit(0);
        return Ok(());
    }

    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "The main window is not available.".to_string())?;
    match action {
        MenuAction::Quit => Ok(()),
        MenuAction::Minimize => window.minimize(),
        MenuAction::ToggleFullScreen => {
            let fullscreen = window.is_fullscreen().unwrap_or(false);
            window.set_fullscreen(!fullscreen)
        }
        MenuAction::BringToFront => {
            let _ = window.unminimize();
            let _ = window.show();
            let _ = window.set_focus();
            Ok(())
        }
    }
    .map_err(|error| error.to_string())
}
