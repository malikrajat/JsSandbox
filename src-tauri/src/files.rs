use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

use crate::models::{OpenFileResult, SaveFileRequest, SaveFileResult, WorkspacePreview};

const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;

fn validate_content_size(content: &str) -> Result<(), String> {
    if content.len() as u64 > MAX_FILE_BYTES {
        Err("That snippet is larger than 5 MB and cannot be saved.".to_string())
    } else {
        Ok(())
    }
}

/// Writes a sibling temporary file, flushes it, then renames it over `path`
/// so an interrupted save cannot truncate the existing file.
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .filter(|directory| !directory.as_os_str().is_empty())
        .unwrap_or_else(|| Path::new("."));
    let existing_permissions = fs::metadata(path)
        .ok()
        .map(|metadata| metadata.permissions());
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("file");
    let temporary = parent.join(format!(
        ".{file_name}.{}.tmp",
        uuid::Uuid::new_v4().simple()
    ));

    let result = (|| -> std::io::Result<()> {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        if let Some(permissions) = existing_permissions {
            fs::set_permissions(&temporary, permissions)?;
        }
        drop(file);
        fs::rename(&temporary, path)?;
        #[cfg(unix)]
        {
            let _ = fs::File::open(parent).and_then(|directory| directory.sync_all());
        }
        Ok(())
    })();

    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result.map_err(|error| error.to_string())
}

fn add_filters<R: tauri::Runtime>(
    builder: tauri_plugin_dialog::FileDialogBuilder<R>,
) -> tauri_plugin_dialog::FileDialogBuilder<R> {
    builder
        .add_filter(
            "JavaScript and TypeScript",
            &["js", "jsx", "ts", "tsx", "mjs", "cjs", "mts", "cts"],
        )
        .add_filter("JSON", &["json"])
        .add_filter("Text", &["txt", "md"])
        .add_filter("JsSandbox and HTML", &["jssandbox", "html", "htm"])
        .add_filter("All files", &["*"])
}

fn file_name(path: &Path) -> String {
    path.file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("")
        .to_string()
}

pub fn open_text_file(app: &AppHandle) -> Result<Option<OpenFileResult>, String> {
    let Some(file) = add_filters(app.dialog().file().set_title("Open file")).blocking_pick_file()
    else {
        return Ok(None);
    };
    let path = crate::state::clean_path(&file.into_path().map_err(|error| error.to_string())?);

    let info = fs::metadata(&path).map_err(|error| error.to_string())?;
    if !info.is_file() {
        return Err("That path is not a file.".to_string());
    }
    if info.len() > MAX_FILE_BYTES {
        return Err("That file is larger than 5 MB. Open a smaller snippet.".to_string());
    }
    let content = fs::read_to_string(&path).map_err(|error| error.to_string())?;

    Ok(Some(OpenFileResult {
        path: path.to_string_lossy().to_string(),
        name: file_name(&path),
        content,
    }))
}

pub fn read_text_path(raw_path: &str) -> Result<OpenFileResult, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() || trimmed.len() > 4096 {
        return Err("Invalid file path.".to_string());
    }
    let path = crate::state::clean_path(Path::new(trimmed));
    if !path.is_absolute() {
        return Err("The file path must be absolute.".to_string());
    }
    let info = fs::metadata(&path).map_err(|error| error.to_string())?;
    if !info.is_file() {
        return Err("That path is not a file.".to_string());
    }
    if info.len() > MAX_FILE_BYTES {
        return Err("That file is larger than 5 MB. Open a smaller snippet.".to_string());
    }
    let content = fs::read_to_string(&path).map_err(|error| error.to_string())?;
    Ok(OpenFileResult {
        path: path.to_string_lossy().to_string(),
        name: file_name(&path),
        content,
    })
}

fn read_optional_text(path: &Path, limit: u64) -> Option<String> {
    let info = fs::metadata(path).ok()?;
    if !info.is_file() || info.len() > limit {
        return None;
    }
    fs::read_to_string(path).ok()
}

pub fn workspace_preview(cwd: &str) -> WorkspacePreview {
    let trimmed = cwd.trim();
    if trimmed.is_empty() || trimmed.len() > 4096 {
        return WorkspacePreview {
            package_json: None,
            package_lock: None,
            package_manager: None,
        };
    }
    let directory = Path::new(trimmed);
    let package_json = read_optional_text(&directory.join("package.json"), 512 * 1024);
    let package_lock = read_optional_text(&directory.join("package-lock.json"), 2 * 1024 * 1024)
        .or_else(|| read_optional_text(&directory.join("pnpm-lock.yaml"), 2 * 1024 * 1024))
        .or_else(|| read_optional_text(&directory.join("yarn.lock"), 2 * 1024 * 1024));
    let package_manager = if directory.join("pnpm-lock.yaml").is_file() {
        Some("pnpm".to_string())
    } else if directory.join("yarn.lock").is_file() {
        Some("yarn".to_string())
    } else if directory.join("package-lock.json").is_file() {
        Some("npm".to_string())
    } else {
        None
    };
    WorkspacePreview {
        package_json,
        package_lock,
        package_manager,
    }
}

pub fn reveal_path(app: &AppHandle, raw_path: &str) -> Result<(), String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() || trimmed.len() > 4096 {
        return Err("Invalid path.".to_string());
    }
    let path = crate::state::clean_path(Path::new(trimmed));
    if !path.is_absolute() {
        return Err("The path must be absolute.".to_string());
    }
    if !path.exists() {
        return Err("That path does not exist yet.".to_string());
    }
    app.opener()
        .reveal_item_in_dir(&path)
        .map_err(|error| error.to_string())
}

fn safe_suggested_name(value: &str) -> String {
    let cleaned = Path::new(value.trim())
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("snippet.js");
    let cleaned: String = cleaned
        .chars()
        .filter(|character| {
            !matches!(
                character,
                '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*'
            ) && !character.is_control()
        })
        .take(120)
        .collect();
    if cleaned.is_empty() {
        "snippet.js".to_string()
    } else {
        cleaned
    }
}

pub fn save_text_file(
    app: &AppHandle,
    request: SaveFileRequest,
) -> Result<Option<SaveFileResult>, String> {
    validate_content_size(&request.content)?;

    let mut target = request
        .path
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(PathBuf::from);

    if let Some(path) = &target {
        if !path.is_absolute() {
            return Err("The save path must be absolute.".to_string());
        }
    }

    if target.is_none() {
        let suggested = safe_suggested_name(&request.suggested_name);
        let default_path = app
            .path()
            .document_dir()
            .map(|directory| directory.join(&suggested))
            .unwrap_or_else(|_| PathBuf::from(&suggested));
        let builder = add_filters(
            app.dialog()
                .file()
                .set_title("Save file")
                .set_file_name(&suggested)
                .set_directory(default_path.parent().unwrap_or(Path::new("."))),
        );
        let Some(file) = builder.blocking_save_file() else {
            return Ok(None);
        };
        target = Some(crate::state::clean_path(
            &file.into_path().map_err(|error| error.to_string())?,
        ));
    }

    let target = target.ok_or_else(|| "Invalid save request.".to_string())?;
    atomic_write(&target, request.content.as_bytes())?;

    Ok(Some(SaveFileResult {
        path: target.to_string_lossy().to_string(),
        name: file_name(&target),
    }))
}

pub fn pick_directory(app: &AppHandle) -> Result<Option<String>, String> {
    let Some(folder) = app
        .dialog()
        .file()
        .set_title("Choose a working directory")
        .blocking_pick_folder()
    else {
        return Ok(None);
    };
    let path = crate::state::clean_path(&folder.into_path().map_err(|error| error.to_string())?);
    Ok(Some(path.to_string_lossy().to_string()))
}

pub fn open_external(app: &AppHandle, raw_url: &str) -> Result<(), String> {
    let candidate = raw_url.trim();
    if candidate.is_empty() || candidate.len() > 4096 {
        return Err("Invalid URL.".to_string());
    }
    let url = url::Url::parse(candidate).map_err(|_| "Invalid URL.".to_string())?;
    if url.scheme() != "http" && url.scheme() != "https" && url.scheme() != "mailto" {
        return Err("Only http, https and mailto links can be opened.".to_string());
    }
    app.opener()
        .open_url(url.to_string(), None::<&str>)
        .map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::{atomic_write, validate_content_size, MAX_FILE_BYTES};
    use std::fs;

    #[test]
    fn validates_utf8_content_by_byte_length() {
        assert!(validate_content_size("hello").is_ok());
        let huge = "é".repeat((MAX_FILE_BYTES as usize / 2) + 1);
        assert!(huge.chars().count() < MAX_FILE_BYTES as usize);
        assert!(validate_content_size(&huge).is_err());
    }

    #[test]
    fn atomic_write_replaces_content_without_leaving_temporary_files() {
        let directory = tempfile::tempdir().unwrap();
        let target = directory.path().join("snippet.js");
        fs::write(&target, b"old content").unwrap();

        atomic_write(&target, b"new content").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "new content");

        let entries = fs::read_dir(directory.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
            .collect::<Vec<_>>();
        assert_eq!(entries, vec!["snippet.js".to_string()]);
    }
}
