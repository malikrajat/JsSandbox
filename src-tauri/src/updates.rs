use std::path::Path;
use std::sync::OnceLock;
use std::time::Duration;

use futures_util::StreamExt;
use regex::Regex;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::io::AsyncWriteExt;

use crate::models::{
    UpdateCheckResult, UpdateDownloadProgress, UpdateDownloadRequest, UpdateDownloadResult,
    UpdateNotification,
};
use crate::state::AppState;

const FALLBACK_REPOSITORY: &str = "malikrajat/JSandbox";
const DEFAULT_GITHUB_API: &str = "https://api.github.com";
const CHECK_TIMEOUT: Duration = Duration::from_secs(15);
const DOWNLOAD_TIMEOUT: Duration = Duration::from_secs(10 * 60);
const MAX_DOWNLOAD_BYTES: u64 = 600 * 1024 * 1024;

fn repository_patterns() -> &'static Vec<Regex> {
    static PATTERNS: OnceLock<Vec<Regex>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        vec![
            Regex::new(r"api\.github\.com/repos/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)").unwrap(),
            Regex::new(r"(?:^|//|\.)github\.com[/:]([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)").unwrap(),
            Regex::new(r"^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$").unwrap(),
        ]
    })
}

fn normalize_repository(value: &str) -> Option<String> {
    let trimmed = value.trim();
    let trimmed = trimmed
        .strip_suffix(".git")
        .or_else(|| trimmed.strip_suffix(".GIT"))
        .unwrap_or(trimmed);
    if trimmed.is_empty() {
        return None;
    }
    for pattern in repository_patterns() {
        if let Some(captures) = pattern.captures(trimmed) {
            if let (Some(owner), Some(repo)) = (captures.get(1), captures.get(2)) {
                return Some(format!("{}/{}", owner.as_str(), repo.as_str()));
            }
        }
    }
    None
}

fn safe_http_url(value: &str) -> Option<String> {
    let candidate = value.trim();
    if candidate.is_empty() || candidate.len() > 4096 {
        return None;
    }
    let url = url::Url::parse(candidate).ok()?;
    if url.scheme() == "http" || url.scheme() == "https" {
        Some(url.to_string())
    } else {
        None
    }
}

fn github_api_base() -> String {
    std::env::var("JSSANDBOX_GITHUB_API_URL")
        .ok()
        .and_then(|value| safe_http_url(&value))
        .unwrap_or_else(|| DEFAULT_GITHUB_API.to_string())
        .trim_end_matches('/')
        .to_string()
}

fn github_headers(app_version: &str) -> Vec<(String, String)> {
    let mut headers = vec![
        (
            "accept".to_string(),
            "application/vnd.github+json".to_string(),
        ),
        ("x-github-api-version".to_string(), "2022-11-28".to_string()),
        ("user-agent".to_string(), format!("JsSandbox/{app_version}")),
    ];
    if let Ok(token) = std::env::var("JSSANDBOX_GITHUB_TOKEN") {
        let token = token.trim();
        if !token.is_empty() {
            headers.push(("authorization".to_string(), format!("Bearer {token}")));
        }
    }
    headers
}

fn configured_repository() -> Option<String> {
    if let Ok(from_env) = std::env::var("JSSANDBOX_UPDATE_REPO") {
        if let Some(repository) = normalize_repository(&from_env) {
            return Some(repository);
        }
    }

    let manifest = include_str!("../../package.json");
    if let Ok(value) = serde_json::from_str::<Value>(manifest) {
        if let Some(repository) = value.get("repository") {
            let raw = if let Some(raw) = repository.as_str() {
                Some(raw.to_string())
            } else {
                repository
                    .get("url")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            };
            if let Some(raw) = raw {
                if let Some(repository) = normalize_repository(&raw) {
                    return Some(repository);
                }
            }
        }
    }

    Some(FALLBACK_REPOSITORY.to_string())
}

fn compare_versions(left: &str, right: &str) -> i32 {
    fn parse(value: &str) -> (Vec<i64>, Vec<String>) {
        let cleaned = value
            .trim()
            .strip_prefix('v')
            .or_else(|| value.trim().strip_prefix('V'))
            .unwrap_or(value.trim());
        let (core, prerelease) = cleaned.split_once('-').unwrap_or((cleaned, ""));
        (
            core.split('.')
                .map(|part| part.parse::<i64>().unwrap_or(0))
                .collect(),
            if prerelease.is_empty() {
                Vec::new()
            } else {
                prerelease.split('.').map(str::to_string).collect()
            },
        )
    }

    let (left_core, left_pre) = parse(left);
    let (right_core, right_pre) = parse(right);
    let length = left_core.len().max(right_core.len());
    for index in 0..length {
        let difference = left_core.get(index).copied().unwrap_or(0)
            - right_core.get(index).copied().unwrap_or(0);
        if difference != 0 {
            return difference.signum() as i32;
        }
    }

    if left_pre.is_empty() && right_pre.is_empty() {
        return 0;
    }
    if left_pre.is_empty() {
        return 1;
    }
    if right_pre.is_empty() {
        return -1;
    }

    let length = left_pre.len().max(right_pre.len());
    for index in 0..length {
        let left_part = left_pre.get(index);
        let right_part = right_pre.get(index);
        match (left_part, right_part) {
            (None, _) => return -1,
            (_, None) => return 1,
            (Some(left_part), Some(right_part)) => {
                if left_part == right_part {
                    continue;
                }
                let left_number = left_part.parse::<i64>().ok();
                let right_number = right_part.parse::<i64>().ok();
                match (left_number, right_number) {
                    (Some(left), Some(right)) => {
                        return (left - right).signum() as i32;
                    }
                    (Some(_), None) => return -1,
                    (None, Some(_)) => return 1,
                    (None, None) => {
                        return match left_part.cmp(right_part) {
                            std::cmp::Ordering::Less => -1,
                            std::cmp::Ordering::Equal => 0,
                            std::cmp::Ordering::Greater => 1,
                        };
                    }
                }
            }
        }
    }
    0
}

fn format_published_at(value: Option<&Value>) -> Option<String> {
    let value = value?.as_str()?.trim();
    if value.is_empty() {
        return None;
    }
    if let Ok(date) = chrono::DateTime::parse_from_rfc3339(value) {
        return Some(date.format("%Y-%m-%d").to_string());
    }
    Some(value.chars().take(64).collect())
}

fn release_notes(value: Option<&Value>) -> Option<String> {
    let notes = value?.as_str()?.trim();
    if notes.is_empty() {
        return None;
    }
    Some(notes.chars().take(8_000).collect())
}

fn platform_asset_patterns() -> Vec<Regex> {
    let patterns: Vec<&str> = if cfg!(windows) {
        vec![r"(?i)setup.*\.exe$", r"(?i)\.exe$"]
    } else if cfg!(target_os = "macos") {
        vec![r"(?i)\.dmg$", r"(?i)\.zip$"]
    } else {
        vec![r"(?i)\.appimage$", r"(?i)\.deb$", r"(?i)\.tar\.gz$"]
    };
    patterns
        .into_iter()
        .filter_map(|pattern| Regex::new(pattern).ok())
        .collect()
}

fn is_windows_installer(url: &str) -> bool {
    if !cfg!(windows) {
        return false;
    }
    url::Url::parse(url)
        .ok()
        .map(|url| url.path().to_lowercase().ends_with(".exe"))
        .unwrap_or(false)
}

fn select_asset(assets: Option<&Value>) -> Option<(String, String)> {
    let assets = assets?.as_array()?;
    let usable = assets
        .iter()
        .filter_map(|asset| {
            let name = asset.get("name")?.as_str()?.to_string();
            let url = asset.get("browser_download_url")?.as_str()?;
            Some((name, safe_http_url(url)?))
        })
        .collect::<Vec<_>>();
    for pattern in platform_asset_patterns() {
        if let Some(found) = usable.iter().find(|(name, _)| pattern.is_match(name)) {
            return Some(found.clone());
        }
    }
    None
}

async fn check_github_release(state: &AppState, repository: &str) -> UpdateCheckResult {
    let current_version = state.paths.app_version.clone();
    let endpoint = format!("{}/repos/{repository}/releases/latest", github_api_base());
    let mut request = state.http.get(&endpoint).timeout(CHECK_TIMEOUT);
    for (key, value) in github_headers(&current_version) {
        request = request.header(key, value);
    }

    let response = match request.send().await {
        Ok(response) => response,
        Err(error) => {
            return UpdateCheckResult {
                configured: true,
                source: Some("github".to_string()),
                current_version,
                latest_version: None,
                newer: false,
                url: None,
                release_url: None,
                notes: None,
                published_at: None,
                auto_install: None,
                message: error.to_string(),
            }
        }
    };

    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return UpdateCheckResult {
            configured: true,
            source: Some("github".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: format!("No published releases were found for {repository} yet."),
        };
    }
    if response.status() == reqwest::StatusCode::FORBIDDEN
        || response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS
    {
        let reset = response
            .headers()
            .get("x-ratelimit-reset")
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.parse::<i64>().ok())
            .filter(|value| *value > 0);
        let retry = reset
            .and_then(|value| chrono::DateTime::from_timestamp(value, 0))
            .map(|value| {
                value
                    .with_timezone(&chrono::Local)
                    .format("%I:%M:%S %p")
                    .to_string()
            })
            .unwrap_or_else(|| "later".to_string());
        return UpdateCheckResult {
            configured: true,
            source: Some("github".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: format!(
                "GitHub's release service rate-limited the check. Try again after {retry}."
            ),
        };
    }
    if !response.status().is_success() {
        return UpdateCheckResult {
            configured: true,
            source: Some("github".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: format!(
                "GitHub releases returned HTTP {}.",
                response.status().as_u16()
            ),
        };
    }

    let release = match response.json::<Value>().await {
        Ok(value) => value,
        Err(error) => {
            return UpdateCheckResult {
                configured: true,
                source: Some("github".to_string()),
                current_version,
                latest_version: None,
                newer: false,
                url: None,
                release_url: None,
                notes: None,
                published_at: None,
                auto_install: None,
                message: error.to_string(),
            }
        }
    };

    let raw_version = release
        .get("tag_name")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .or_else(|| release.get("name").and_then(Value::as_str))
        .unwrap_or("");
    let latest_version = raw_version
        .trim()
        .strip_prefix('v')
        .or_else(|| raw_version.trim().strip_prefix('V'))
        .unwrap_or(raw_version.trim())
        .chars()
        .take(64)
        .collect::<String>();
    if latest_version.is_empty() {
        return UpdateCheckResult {
            configured: true,
            source: Some("github".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: "The latest GitHub release does not contain a version tag.".to_string(),
        };
    }

    let newer = compare_versions(&latest_version, &current_version) > 0;
    let asset = select_asset(release.get("assets"));
    let release_url = release
        .get("html_url")
        .and_then(Value::as_str)
        .and_then(safe_http_url);
    let download_url = asset
        .as_ref()
        .map(|(_, url)| url.clone())
        .or_else(|| release_url.clone());
    let published_at = format_published_at(release.get("published_at"))
        .or_else(|| format_published_at(release.get("created_at")));

    UpdateCheckResult {
        configured: true,
        source: Some("github".to_string()),
        latest_version: Some(latest_version.clone()),
        newer,
        url: download_url.clone(),
        release_url,
        notes: release_notes(release.get("body")),
        published_at,
        auto_install: Some(
            asset
                .as_ref()
                .map(|(_, url)| is_windows_installer(url))
                .unwrap_or(false),
        ),
        message: if newer {
            format!("JsSandbox {latest_version} is available to download from GitHub Releases.")
        } else {
            format!("You are using the latest available version ({current_version}).")
        },
        current_version,
    }
}

async fn check_json_feed(state: &AppState, feed: &str) -> UpdateCheckResult {
    let current_version = state.paths.app_version.clone();
    let Some(feed) = safe_http_url(feed) else {
        return UpdateCheckResult {
            configured: true,
            source: Some("feed".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: "The update feed must be an http:// or https:// URL.".to_string(),
        };
    };

    let response = match state
        .http
        .get(&feed)
        .timeout(CHECK_TIMEOUT)
        .header("accept", "application/json")
        .header("user-agent", format!("JsSandbox/{current_version}"))
        .send()
        .await
    {
        Ok(response) => response,
        Err(error) => {
            return UpdateCheckResult {
                configured: true,
                source: Some("feed".to_string()),
                current_version,
                latest_version: None,
                newer: false,
                url: None,
                release_url: None,
                notes: None,
                published_at: None,
                auto_install: None,
                message: error.to_string(),
            }
        }
    };

    if !response.status().is_success() {
        return UpdateCheckResult {
            configured: true,
            source: Some("feed".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: format!("Update feed returned HTTP {}.", response.status().as_u16()),
        };
    }

    let payload = match response.json::<Value>().await {
        Ok(value) => value,
        Err(error) => {
            return UpdateCheckResult {
                configured: true,
                source: Some("feed".to_string()),
                current_version,
                latest_version: None,
                newer: false,
                url: None,
                release_url: None,
                notes: None,
                published_at: None,
                auto_install: None,
                message: error.to_string(),
            }
        }
    };

    let Some(version) = payload
        .get("version")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
    else {
        return UpdateCheckResult {
            configured: true,
            source: Some("feed".to_string()),
            current_version,
            latest_version: None,
            newer: false,
            url: None,
            release_url: None,
            notes: None,
            published_at: None,
            auto_install: None,
            message: "The update feed does not contain a version.".to_string(),
        };
    };

    let latest_version = version
        .trim()
        .strip_prefix('v')
        .or_else(|| version.trim().strip_prefix('V'))
        .unwrap_or(version.trim())
        .chars()
        .take(64)
        .collect::<String>();
    let newer = compare_versions(&latest_version, &current_version) > 0;
    let release_url = payload
        .get("releaseUrl")
        .or_else(|| payload.get("html_url"))
        .and_then(Value::as_str)
        .and_then(safe_http_url);
    let download_url = payload
        .get("url")
        .or_else(|| payload.get("downloadUrl"))
        .and_then(Value::as_str)
        .and_then(safe_http_url)
        .or_else(|| release_url.clone());

    UpdateCheckResult {
        configured: true,
        source: Some("feed".to_string()),
        latest_version: Some(latest_version.clone()),
        newer,
        url: download_url.clone(),
        release_url,
        notes: release_notes(payload.get("notes")),
        published_at: format_published_at(payload.get("publishedAt")),
        auto_install: Some(
            download_url
                .as_deref()
                .map(is_windows_installer)
                .unwrap_or(false),
        ),
        message: if newer {
            format!("JsSandbox {latest_version} is available to download.")
        } else {
            format!("You are using the latest available version ({current_version}).")
        },
        current_version,
    }
}

pub async fn check_for_updates(
    state: &AppState,
    feed_override: Option<String>,
) -> UpdateCheckResult {
    let supplied = feed_override.unwrap_or_default().trim().to_string();
    let feed = if supplied.is_empty() {
        std::env::var("JSSANDBOX_UPDATE_FEED")
            .unwrap_or_default()
            .trim()
            .to_string()
    } else {
        supplied
    };
    let repository = if feed.is_empty() {
        None
    } else {
        normalize_repository(&feed)
    };

    if let Some(repository) = repository {
        return check_github_release(state, &repository).await;
    }
    if !feed.is_empty() {
        return check_json_feed(state, &feed).await;
    }
    if let Some(repository) = configured_repository() {
        return check_github_release(state, &repository).await;
    }

    UpdateCheckResult {
        configured: false,
        source: Some("none".to_string()),
        current_version: state.paths.app_version.clone(),
        latest_version: None,
        newer: false,
        url: None,
        release_url: None,
        notes: None,
        published_at: None,
        auto_install: None,
        message: "No update source is configured for this build.".to_string(),
    }
}

fn safe_file_name(value: &str) -> String {
    let name = Path::new(value)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("JsSandbox-Setup.exe");
    let name = Regex::new(r"[^A-Za-z0-9._-]+")
        .map(|pattern| pattern.replace_all(name, "-").to_string())
        .unwrap_or_else(|_| name.to_string());
    let name = name
        .trim_start_matches('-')
        .chars()
        .take(120)
        .collect::<String>();
    if name.is_empty() {
        "JsSandbox-Setup.exe".to_string()
    } else {
        name
    }
}

pub async fn download_update(
    app: &AppHandle,
    state: &AppState,
    request: UpdateDownloadRequest,
) -> Result<UpdateDownloadResult, String> {
    let Some(url) = safe_http_url(&request.url) else {
        return Err("The update download URL is not valid.".to_string());
    };

    if !is_windows_installer(&url) {
        app.opener()
            .open_url(url, None::<&str>)
            .map_err(|error| error.to_string())?;
        return Ok(UpdateDownloadResult {
            file_path: None,
            launched: false,
            opened_externally: Some(true),
        });
    }

    let response = state
        .http
        .get(&url)
        .timeout(DOWNLOAD_TIMEOUT)
        .header(
            "user-agent",
            format!("JsSandbox/{}", state.paths.app_version),
        )
        .send()
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "The update download returned HTTP {}.",
            response.status().as_u16()
        ));
    }

    let declared_size = response.content_length().unwrap_or(0);
    if declared_size > MAX_DOWNLOAD_BYTES {
        return Err("The update installer is larger than the allowed download limit.".to_string());
    }

    let directory = std::env::temp_dir().join("jssandbox-updates");
    tokio::fs::create_dir_all(&directory)
        .await
        .map_err(|error| error.to_string())?;
    let download_name = url::Url::parse(&url)
        .ok()
        .and_then(|url| {
            url.path_segments()
                .and_then(|mut segments| segments.next_back())
                .map(str::to_string)
        })
        .map(|name| {
            percent_encoding::percent_decode_str(&name)
                .decode_utf8_lossy()
                .to_string()
        })
        .unwrap_or_else(|| "JsSandbox-Setup.exe".to_string());
    let file_name = safe_file_name(&download_name);
    let file_name = if file_name.to_lowercase().ends_with(".exe") {
        file_name
    } else {
        format!("{file_name}.exe")
    };
    let file_path = directory.join(file_name);

    let mut file = tokio::fs::File::create(&file_path)
        .await
        .map_err(|error| error.to_string())?;
    let mut received: u64 = 0;
    let mut stream = response.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|error| error.to_string())?;
        received += chunk.len() as u64;
        if received > MAX_DOWNLOAD_BYTES {
            drop(file);
            let _ = tokio::fs::remove_file(&file_path).await;
            return Err(
                "The update installer is larger than the allowed download limit.".to_string(),
            );
        }
        file.write_all(&chunk)
            .await
            .map_err(|error| error.to_string())?;
        let percent = if declared_size > 0 {
            ((received as f64 / declared_size as f64) * 100.0)
                .round()
                .min(100.0) as u64
        } else {
            0
        };
        let _ = app.emit(
            "updates:download-progress",
            UpdateDownloadProgress {
                received,
                total: declared_size,
                percent,
            },
        );
    }
    file.flush().await.map_err(|error| error.to_string())?;
    drop(file);

    if declared_size > 0 && received != declared_size {
        let _ = tokio::fs::remove_file(&file_path).await;
        return Err("The update download was incomplete. Try again.".to_string());
    }

    app.opener()
        .open_path(file_path.to_string_lossy().to_string(), None::<&str>)
        .map_err(|error| error.to_string())?;

    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(1_800)).await;
        app.exit(0);
    });

    Ok(UpdateDownloadResult {
        file_path: Some(file_path.to_string_lossy().to_string()),
        launched: true,
        opened_externally: None,
    })
}

pub(crate) fn focus_main(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit("updates:open", ());
}

pub fn show_update_notification(
    app: &AppHandle,
    state: &AppState,
    notification: UpdateNotification,
) -> bool {
    let version = notification
        .version
        .trim()
        .chars()
        .take(64)
        .collect::<String>();
    if version.is_empty() {
        return false;
    }
    let body = notification
        .notes
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.split_whitespace().collect::<Vec<_>>().join(" "))
        .map(|value| value.chars().take(180).collect::<String>())
        .unwrap_or_else(|| "A new version is ready. Click to review and download it.".to_string());
    let title = format!("JsSandbox {version} is available");

    #[cfg(windows)]
    {
        use tauri_winrt_notification::{IconCrop, Sound, Toast};
        let app_id = if state.paths.dev {
            "com.jssandbox.app.dev"
        } else {
            "com.jssandbox.app"
        };
        let mut toast = Toast::new(app_id)
            .title(&title)
            .text1(&body)
            .sound(Some(Sound::Default));
        if let Some(icon) = &state.paths.icon {
            toast = toast.icon(icon, IconCrop::Square, "JsSandbox");
        }
        let handle = app.clone();
        toast = toast.on_activated(move |_| {
            focus_main(&handle);
            Ok(())
        });
        toast.show().is_ok()
    }

    #[cfg(not(windows))]
    {
        use tauri_plugin_notification::NotificationExt;
        app.notification()
            .builder()
            .title(title)
            .body(body)
            .show()
            .is_ok()
    }
}
