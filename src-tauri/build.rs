fn main() {
    let attributes =
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "app_info",
            "run_start",
            "run_cancel",
            "code_compile",
            "packages_list",
            "packages_start",
            "packages_cancel",
            "ai_has_key",
            "ai_set_key",
            "ai_clear_key",
            "ai_chat",
            "ai_models",
            "updates_check",
            "updates_notify",
            "updates_download",
            "shell_open_external",
            "file_open",
            "file_save",
            "file_read_path",
            "workspace_preview",
            "reveal_path",
            "dialog_pick_directory",
            "types_load",
            "menu_action",
        ]));
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}
