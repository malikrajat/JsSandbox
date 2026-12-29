use std::path::Path;
use std::sync::OnceLock;
use std::time::Duration;

use futures_util::StreamExt;
use regex::Regex;
use serde_json::Value;
use sha2::{Digest, Sha256};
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
const MAX_CHECKSUM_BYTES: usize = 256 * 1024;
const MAX_CHECKSUM_ASSETS: usize = 4;
const ALLOW_INSECURE_UPDATES_ENV: &str = "JSSANDBOX_ALLOW_INSECURE_UPDATES";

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

fn env_flag(name: &str) -> bool {
    std::env::var(name)
        .map(|value| {
            matches!(
                value.trim().to_ascii_lowercase().as_str(),
                "1" | "true" | "yes" | "on"
            )
        })
        .unwrap_or(false)
}

fn allow_insecure_updates() -> bool {
    env_flag(ALLOW_INSECURE_UPDATES_ENV)
}

fn is_secure_update_url_with(value: &str, allow_insecure: bool) -> bool {
    let Ok(url) = url::Url::parse(value.trim()) else {
        return false;
    };
    if url.host_str().is_none() {
        return false;
    }
    match url.scheme() {
        "https" => true,
        "http" => allow_insecure,
        _ => false,
    }
}

fn is_secure_update_url(value: &str) -> bool {
    is_secure_update_url_with(value, allow_insecure_updates())
}

fn safe_update_url(value: &str) -> Option<String> {
    let candidate = safe_http_url(value)?;
    if is_secure_update_url(&candidate) {
        Some(candidate)
    } else {
        None
    }
}

fn normalize_sha256(value: &str) -> Option<String> {
    let trimmed = value.trim().trim_matches('"').trim();
    let body = match trimmed.get(..7) {
        Some(prefix) if prefix.eq_ignore_ascii_case("sha256:") => &trimmed[7..],
        _ => trimmed,
    }
    .trim();
    if body.len() == 64 && body.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        Some(body.to_ascii_lowercase())
    } else {
        None
    }
}

fn digest_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push(HEX[(byte >> 4) as usize] as char);
        output.push(HEX[(byte & 0x0f) as usize] as char);
    }
    output
}

fn checksum_from_text(text: &str, file_name: Option<&str>) -> Option<String> {
    if file_name.is_none() {
        if let Some(direct) = normalize_sha256(text) {
            return Some(direct);
        }
    }
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        if let Some(open) = line.find('(') {
            if let Some(close) = line[open + 1..].find(')') {
                let name = &line[open + 1..open + 1 + close];
                let tail = line[open + 1 + close + 1..].trim();
                let tail = tail.strip_prefix('=').map(str::trim).unwrap_or(tail);
                if let Some(hash) = normalize_sha256(tail) {
                    match file_name {
                        Some(expected_name)
                            if name == expected_name
                                || name.ends_with(&format!("/{expected_name}")) =>
                        {
                            return Some(hash);
                        }
                        None => return Some(hash),
                        _ => {}
                    }
                }
            }
        }
        let mut parts = line.split_whitespace();
        let Some(first) = parts.next() else {
            continue;
        };
        let Some(hash) = normalize_sha256(first) else {
            continue;
        };
        let rest = parts.collect::<Vec<_>>().join(" ");
        let name = rest.trim_start_matches('*').trim();
        match file_name {
            Some(expected_name)
                if name == expected_name || name.ends_with(&format!("/{expected_name}")) =>
            {
                return Some(hash);
            }
            Some(_) => {}
            None => return Some(hash),
        }
    }
    None
}

fn github_api_base() -> String {
    std::env::var("JSSANDBOX_GITHUB_API_URL")
        .ok()
        .and_then(|value| safe_update_url(&value))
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

fn rfc3339_date_prefix(value: &str) -> Option<&str> {
    let bytes = value.as_bytes();
    if bytes.len() < 20 {
        return None;
    }
    let date_ok = bytes[..10].iter().enumerate().all(|(index, byte)| {
        if index == 4 || index == 7 {
            *byte == b'-'
        } else {
            byte.is_ascii_digit()
        }
    });
    if !date_ok || !matches!(bytes[10], b'T' | b't' | b' ') {
        return None;
    }
    let time_ok = bytes[11].is_ascii_digit()
        && bytes[12].is_ascii_digit()
        && bytes[13] == b':'
        && bytes[14].is_ascii_digit()
        && bytes[15].is_ascii_digit()
        && bytes[16] == b':'
        && bytes[17].is_ascii_digit()
        && bytes[18].is_ascii_digit()
        && matches!(bytes[19], b'Z' | b'z' | b'.' | b'+' | b'-');
    time_ok.then(|| &value[..10])
}

fn format_published_at(value: Option<&Value>) -> Option<String> {
    let value = value?.as_str()?.trim();
    if value.is_empty() {
        return None;
    }
    if let Some(date) = rfc3339_date_prefix(value) {
        return Some(date.to_string());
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
        vec![
            r"(?i)\.appimage$",
            r"(?i)\.deb$",
            r"(?i)\.rpm$",
            r"(?i)\.tar\.gz$",
        ]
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

#[derive(Debug, Clone)]
struct SelectedAsset {
    name: String,
    url: String,
    digest: Option<String>,
}

fn select_asset(assets: Option<&Value>) -> Option<SelectedAsset> {
    let assets = assets?.as_array()?;
    let usable = assets
        .iter()
        .filter_map(|asset| {
            let name = asset.get("name")?.as_str()?.to_string();
            let url = asset
                .get("browser_download_url")?
                .as_str()
                .and_then(safe_update_url)?;
            let digest = asset
                .get("digest")
                .and_then(Value::as_str)
                .and_then(normalize_sha256);
            Some(SelectedAsset { name, url, digest })
        })
        .collect::<Vec<_>>();
    for pattern in platform_asset_patterns() {
        if let Some(found) = usable.iter().find(|asset| pattern.is_match(&asset.name)) {
            return Some(found.clone());
        }
    }
    None
}

#[derive(Debug, Clone)]
struct ChecksumSource {
    url: String,
    companion: bool,
}

fn checksum_sources(assets: &[Value], asset_name: &str) -> Vec<ChecksumSource> {
    let lower_name = asset_name.to_ascii_lowercase();
    let companion_names = [
        format!("{lower_name}.sha256"),
        format!("{lower_name}.sha256sum"),
        format!("{lower_name}.sha256.txt"),
        format!("{lower_name}.checksum"),
        format!("{lower_name}.checksum.txt"),
    ];
    let manifest_names = [
        "shasums256.txt",
        "sha256sums",
        "sha256sums.txt",
        "checksums.txt",
        "checksums.sha256",
        "checksum.txt",
    ];
    let mut companions = Vec::new();
    let mut manifests = Vec::new();
    for asset in assets {
        let Some(name) = asset.get("name").and_then(Value::as_str) else {
            continue;
        };
        let Some(url) = asset
            .get("browser_download_url")
            .and_then(Value::as_str)
            .and_then(safe_update_url)
        else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        if companion_names.contains(&lower) {
            companions.push(ChecksumSource {
                url,
                companion: true,
            });
        } else if manifest_names.contains(&lower.as_str()) {
            manifests.push(ChecksumSource {
                url,
                companion: false,
            });
        }
    }
    companions.extend(manifests);
    companions
}

async fn fetch_checksum_text(state: &AppState, url: &str) -> Option<String> {
    let mut request = state.http.get(url).timeout(CHECK_TIMEOUT).header(
        "user-agent",
        format!("JsSandbox/{}", state.paths.app_version),
    );
    let is_github_host = url::Url::parse(url)
        .ok()
        .and_then(|parsed| parsed.host_str().map(str::to_string))
        .is_some_and(|host| matches!(host.as_str(), "github.com" | "api.github.com"));
    if is_github_host {
        if let Ok(token) = std::env::var("JSSANDBOX_GITHUB_TOKEN") {
            let token = token.trim();
            if !token.is_empty() {
                request = request.header("authorization", format!("Bearer {token}"));
            }
        }
    }
    let response = request.send().await.ok()?;
    if !response.status().is_success() {
        return None;
    }
    if response
        .content_length()
        .is_some_and(|length| length > MAX_CHECKSUM_BYTES as u64)
    {
        return None;
    }
    let mut stream = response.bytes_stream();
    let mut bytes = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.ok()?;
        if bytes.len() + chunk.len() > MAX_CHECKSUM_BYTES {
            return None;
        }
        bytes.extend_from_slice(&chunk);
    }
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

async fn resolve_github_checksum(
    state: &AppState,
    assets: &[Value],
    selected: &SelectedAsset,
) -> Option<String> {
    if let Some(digest) = &selected.digest {
        return Some(digest.clone());
    }
    for source in checksum_sources(assets, &selected.name)
        .into_iter()
        .take(MAX_CHECKSUM_ASSETS)
    {
        let Some(text) = fetch_checksum_text(state, &source.url).await else {
            continue;
        };
        let target = if source.companion {
            None
        } else {
            Some(selected.name.as_str())
        };
        if let Some(hash) = checksum_from_text(&text, target) {
            return Some(hash);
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
                sha256: None,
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
            sha256: None,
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
            .map(|reset_at| {
                let now = std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|duration| duration.as_secs() as i64)
                    .unwrap_or(0);
                let wait = reset_at.saturating_sub(now).max(0);
                if wait <= 1 {
                    "a moment".to_string()
                } else if wait < 120 {
                    format!("about {wait} seconds")
                } else {
                    format!("about {} minutes", (wait + 59) / 60)
                }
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
            sha256: None,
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
            sha256: None,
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
                sha256: None,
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
            sha256: None,
            message: "The latest GitHub release does not contain a version tag.".to_string(),
        };
    }

    let newer = compare_versions(&latest_version, &current_version) > 0;
    let assets = release.get("assets").and_then(Value::as_array);
    let asset = select_asset(release.get("assets"));
    let sha256 = if newer {
        match &asset {
            Some(selected) => {
                resolve_github_checksum(
                    state,
                    assets.map(|list| list.as_slice()).unwrap_or(&[]),
                    selected,
                )
                .await
            }
            None => None,
        }
    } else {
        None
    };
    let release_url = release
        .get("html_url")
        .and_then(Value::as_str)
        .and_then(safe_update_url);
    let download_url = asset
        .as_ref()
        .map(|selected| selected.url.clone())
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
                .map(|selected| is_windows_installer(&selected.url) && sha256.is_some())
                .unwrap_or(false),
        ),
        sha256,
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
    let Some(feed) = safe_update_url(feed) else {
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
            sha256: None,
            message: "The update feed must be a valid HTTPS URL.".to_string(),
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
                sha256: None,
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
            sha256: None,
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
                sha256: None,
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
            sha256: None,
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
    let sha256 = payload
        .get("sha256")
        .or_else(|| payload.get("checksum"))
        .and_then(Value::as_str)
        .and_then(normalize_sha256);
    let release_url = payload
        .get("releaseUrl")
        .or_else(|| payload.get("html_url"))
        .and_then(Value::as_str)
        .and_then(safe_update_url);
    let download_url = payload
        .get("url")
        .or_else(|| payload.get("downloadUrl"))
        .and_then(Value::as_str)
        .and_then(safe_update_url)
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
                .map(|url| is_windows_installer(url) && sha256.is_some())
                .unwrap_or(false),
        ),
        sha256,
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
        sha256: None,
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
    if !is_secure_update_url(&url) {
        return Err("Update downloads require an HTTPS URL.".to_string());
    }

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

    let expected_sha256 = request
        .sha256
        .as_deref()
        .and_then(normalize_sha256)
        .ok_or_else(|| {
            "This update does not include a valid SHA-256 checksum, so the installer cannot be verified."
                .to_string()
        })?;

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
    let mut hasher = Sha256::new();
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
        hasher.update(&chunk);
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

    let actual_sha256 = digest_hex(&hasher.finalize());
    if actual_sha256 != expected_sha256 {
        let _ = tokio::fs::remove_file(&file_path).await;
        return Err(
            "The update installer failed SHA-256 verification. The download may be corrupted or tampered with."
                .to_string(),
        );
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

#[cfg(test)]
mod tests {
    use super::{
        checksum_from_text, checksum_sources, compare_versions, digest_hex, format_published_at,
        is_secure_update_url_with, normalize_repository, normalize_sha256, select_asset,
    };
    use serde_json::json;
    use sha2::{Digest, Sha256};

    const HASH_A: &str = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    const HASH_B: &str = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    #[test]
    fn normalizes_repository_inputs() {
        assert_eq!(
            normalize_repository("  malikrajat/JSandbox  ").as_deref(),
            Some("malikrajat/JSandbox")
        );
        assert_eq!(
            normalize_repository("https://github.com/malikrajat/JSandbox.git").as_deref(),
            Some("malikrajat/JSandbox")
        );
        assert_eq!(
            normalize_repository("https://api.github.com/repos/malikrajat/JSandbox/releases")
                .as_deref(),
            Some("malikrajat/JSandbox")
        );
        assert_eq!(normalize_repository(""), None);
        assert_eq!(normalize_repository("malikrajat"), None);
        assert_eq!(
            normalize_repository("https://gitlab.com/malikrajat/JSandbox"),
            None
        );
    }

    #[test]
    fn compares_semantic_versions() {
        assert_eq!(compare_versions("3.0.0", "3.0.0"), 0);
        assert_eq!(compare_versions("v3.0", "3.0.0"), 0);
        assert!(compare_versions("3.0.1", "3.0.0") > 0);
        assert!(compare_versions("3.0.0", "3.0.1") < 0);
        assert!(compare_versions("v3.1.0", "3.0.9") > 0);
        assert!(compare_versions("10.0.0", "9.9.9") > 0);
        assert!(compare_versions("3.0.0-alpha.1", "3.0.0") < 0);
        assert!(compare_versions("3.0.0", "3.0.0-alpha.1") > 0);
        assert!(compare_versions("3.0.0-beta.10", "3.0.0-beta.2") > 0);
        assert!(compare_versions("3.0.0-alpha.2", "3.0.0-alpha.10") < 0);
        assert!(compare_versions("3.0.0-alpha", "3.0.0-beta") < 0);
    }

    #[test]
    fn formats_published_dates() {
        assert_eq!(
            format_published_at(Some(&json!("2026-12-26T12:34:56Z"))).as_deref(),
            Some("2026-12-26")
        );
        assert_eq!(
            format_published_at(Some(&json!("2026-12-26T12:34:56+05:30"))).as_deref(),
            Some("2026-12-26")
        );
        assert_eq!(
            format_published_at(Some(&json!("not a date"))).as_deref(),
            Some("not a date")
        );
        assert_eq!(format_published_at(None), None);
        let long = "x".repeat(100);
        assert_eq!(
            format_published_at(Some(&json!(long))).map(|value| value.len()),
            Some(64)
        );
    }

    #[test]
    fn normalizes_sha256_values() {
        assert_eq!(normalize_sha256(HASH_A).as_deref(), Some(HASH_A));
        assert_eq!(
            normalize_sha256(&format!("sha256:{}", HASH_A.to_uppercase())).as_deref(),
            Some(HASH_A)
        );
        assert_eq!(
            normalize_sha256(&format!("  SHA256:{}  ", HASH_B)).as_deref(),
            Some(HASH_B)
        );
        assert_eq!(normalize_sha256("abc"), None);
        assert_eq!(normalize_sha256(&"z".repeat(64)), None);
        assert_eq!(normalize_sha256(&"a".repeat(63)), None);
    }

    #[test]
    fn formats_sha256_digest() {
        let digest = Sha256::digest(b"abc");
        assert_eq!(digest_hex(&digest), HASH_A);
    }

    #[test]
    fn requires_https_unless_explicitly_allowed() {
        assert!(is_secure_update_url_with(
            "https://example.com/JsSandbox-Setup.exe",
            false
        ));
        assert!(!is_secure_update_url_with(
            "http://example.com/JsSandbox-Setup.exe",
            false
        ));
        assert!(is_secure_update_url_with(
            "http://example.com/JsSandbox-Setup.exe",
            true
        ));
        assert!(!is_secure_update_url_with("file:///tmp/setup.exe", true));
        assert!(!is_secure_update_url_with(
            "ftp://example.com/setup.exe",
            false
        ));
        assert!(!is_secure_update_url_with("not a url", true));
    }

    #[test]
    fn parses_checksum_files() {
        assert_eq!(
            checksum_from_text(&format!("{}\n", HASH_A.to_uppercase()), None).as_deref(),
            Some(HASH_A)
        );

        let manifest = format!("{HASH_B}  other.exe\n{HASH_A} *JsSandbox_3.0.0_x64-setup.exe\n");
        assert_eq!(
            checksum_from_text(&manifest, Some("JsSandbox_3.0.0_x64-setup.exe")).as_deref(),
            Some(HASH_A)
        );
        assert_eq!(checksum_from_text(&manifest, Some("missing.exe")), None);

        let bsd = format!("SHA256 (JsSandbox_3.0.0_x64-setup.exe) = {HASH_B}\n");
        assert_eq!(
            checksum_from_text(&bsd, Some("JsSandbox_3.0.0_x64-setup.exe")).as_deref(),
            Some(HASH_B)
        );
    }

    #[test]
    fn prefers_companion_checksum_assets_then_manifests() {
        let assets = vec![
            json!({
                "name": "SHA256SUMS.txt",
                "browser_download_url": "https://example.com/SHA256SUMS.txt"
            }),
            json!({
                "name": "JsSandbox-Setup.exe.sha256",
                "browser_download_url": "https://example.com/JsSandbox-Setup.exe.sha256"
            }),
            json!({
                "name": "JsSandbox-Setup.exe",
                "browser_download_url": "http://insecure.example/JsSandbox-Setup.exe"
            }),
        ];
        let sources = checksum_sources(&assets, "JsSandbox-Setup.exe");
        assert_eq!(sources.len(), 2);
        assert!(sources[0].companion);
        assert_eq!(
            sources[0].url,
            "https://example.com/JsSandbox-Setup.exe.sha256"
        );
        assert!(!sources[1].companion);
    }

    #[test]
    fn selects_secure_platform_asset_with_digest() {
        let (name, url) = if cfg!(windows) {
            (
                "JsSandbox_3.0.0_x64-setup.exe",
                "https://example.com/JsSandbox_3.0.0_x64-setup.exe",
            )
        } else if cfg!(target_os = "macos") {
            (
                "JsSandbox_3.0.0_x64.dmg",
                "https://example.com/JsSandbox_3.0.0_x64.dmg",
            )
        } else {
            (
                "JsSandbox_3.0.0_amd64.AppImage",
                "https://example.com/JsSandbox_3.0.0_amd64.AppImage",
            )
        };
        let assets = json!([
            {
                "name": name,
                "browser_download_url": url,
                "digest": format!("sha256:{HASH_A}")
            }
        ]);
        let selected = select_asset(Some(&assets)).expect("asset should be selected");
        assert_eq!(selected.name, name);
        assert_eq!(selected.url, url);
        assert_eq!(selected.digest.as_deref(), Some(HASH_A));
    }
}
