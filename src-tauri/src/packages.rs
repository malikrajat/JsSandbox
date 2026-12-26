use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::Value;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncRead, AsyncReadExt};
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

use crate::models::{
    PackageAction, PackageEvent, PackageInfo, PackageKind, PackageOperationRequest, PackageStarted,
};
use crate::state::AppPaths;

const MAX_OUTPUT: usize = 200_000;
const OPERATION_TIMEOUT: Duration = Duration::from_secs(5 * 60);

#[derive(Clone)]
pub struct PackageState {
    inner: Arc<PackageInner>,
}

struct PackageInner {
    active: Mutex<Option<ActiveOperation>>,
}

struct ActiveOperation {
    job_id: String,
    cancel: CancellationToken,
}

impl PackageState {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(PackageInner {
                active: Mutex::new(None),
            }),
        }
    }

    pub fn list(&self, cwd: &str) -> Vec<PackageInfo> {
        if cwd.is_empty() {
            return Vec::new();
        }
        packages_from(&read_package_json(cwd))
    }

    pub fn start(
        &self,
        app: &AppHandle,
        paths: &AppPaths,
        request: PackageOperationRequest,
    ) -> Result<PackageStarted, String> {
        if self
            .inner
            .active
            .lock()
            .map(|active| active.is_some())
            .unwrap_or(false)
        {
            return Err("Another npm operation is already running.".to_string());
        }

        let spec = validate_spec(&request)?;
        let job_id = if !request.job_id.is_empty() && request.job_id.len() <= 120 {
            request.job_id.clone()
        } else {
            uuid::Uuid::new_v4().to_string()
        };
        let cancel = CancellationToken::new();
        {
            let mut active = self
                .inner
                .active
                .lock()
                .map_err(|error| error.to_string())?;
            *active = Some(ActiveOperation {
                job_id: job_id.clone(),
                cancel: cancel.clone(),
            });
        }

        let _ = app.emit(
            "package:event",
            PackageEvent::Started {
                job_id: job_id.clone(),
                action: request.action,
                spec: spec.clone(),
            },
        );

        let app = app.clone();
        let state = self.clone();
        let paths = paths.clone();
        let id = job_id.clone();
        tauri::async_runtime::spawn(async move {
            execute(app, state, paths, request, spec, id, cancel).await;
        });

        Ok(PackageStarted { job_id })
    }

    pub fn cancel(&self, job_id: Option<&str>) {
        let active = self.inner.active.lock().ok();
        let Some(active) = active.as_ref().and_then(|active| active.as_ref()) else {
            return;
        };
        if let Some(job_id) = job_id {
            if active.job_id != job_id {
                return;
            }
        }
        active.cancel.cancel();
    }

    pub fn cancel_all(&self) {
        self.cancel(None);
    }

    fn is_current(&self, job_id: &str) -> bool {
        self.inner
            .active
            .lock()
            .map(|active| {
                active
                    .as_ref()
                    .map(|active| active.job_id == job_id)
                    .unwrap_or(false)
            })
            .unwrap_or(false)
    }

    fn finish(
        &self,
        app: &AppHandle,
        job_id: &str,
        ok: bool,
        packages: Vec<PackageInfo>,
        error: Option<String>,
    ) {
        if let Ok(mut active) = self.inner.active.lock() {
            if active
                .as_ref()
                .map(|active| active.job_id == job_id)
                .unwrap_or(false)
            {
                *active = None;
            }
        }
        let _ = app.emit(
            "package:event",
            PackageEvent::Done {
                job_id: job_id.to_string(),
                ok,
                packages,
                error,
            },
        );
    }
}

async fn execute(
    app: AppHandle,
    state: PackageState,
    paths: AppPaths,
    request: PackageOperationRequest,
    spec: String,
    job_id: String,
    cancel: CancellationToken,
) {
    let result = run_operation(&app, &state, &paths, &request, &spec, &job_id, &cancel).await;
    if cancel.is_cancelled() {
        state.finish(
            &app,
            &job_id,
            false,
            state.list(&request.cwd),
            Some("The npm operation was cancelled.".to_string()),
        );
        return;
    }

    match result {
        Ok((code, packages, output)) => {
            if code == Some(0) {
                state.finish(&app, &job_id, true, packages, None);
            } else {
                state.finish(
                    &app,
                    &job_id,
                    false,
                    packages,
                    Some(format!(
                        "npm exited with code {}.\n\n{}",
                        code.map(|code| code.to_string())
                            .unwrap_or_else(|| "unknown".to_string()),
                        tail(&output)
                    )),
                );
            }
        }
        Err(error) => {
            state.finish(&app, &job_id, false, state.list(&request.cwd), Some(error));
        }
    }
}

fn tail(output: &str) -> String {
    let chars = output.chars().collect::<Vec<_>>();
    let start = chars.len().saturating_sub(4_000);
    chars[start..].iter().collect()
}

async fn run_operation(
    app: &AppHandle,
    state: &PackageState,
    paths: &AppPaths,
    request: &PackageOperationRequest,
    spec: &str,
    job_id: &str,
    cancel: &CancellationToken,
) -> Result<(Option<i32>, Vec<PackageInfo>, String), String> {
    let metadata = tokio::fs::metadata(&request.cwd).await;
    match metadata {
        Ok(metadata) if metadata.is_dir() => {}
        Ok(_) => return Err(format!("Not a directory: {}", request.cwd)),
        Err(_) => {
            return Err(format!(
                "ENOENT: no such file or directory, stat '{}'",
                request.cwd
            ))
        }
    }

    ensure_package_json(&request.cwd)?;

    let runtime = resolve_npm_runtime(paths, request.npm_path.as_deref())?;
    let mut args = vec![
        runtime.npm_cli.to_string_lossy().to_string(),
        match request.action {
            PackageAction::Install => "install".to_string(),
            PackageAction::Uninstall => "uninstall".to_string(),
        },
        spec.to_string(),
        "--no-audit".to_string(),
        "--no-fund".to_string(),
    ];
    if request.action == PackageAction::Install && request.allow_scripts != Some(true) {
        args.push("--ignore-scripts".to_string());
    }

    let mut npmrc_dir = None;
    if request
        .npmrc
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .is_some()
    {
        let directory = tempfile::Builder::new()
            .prefix("jssandbox-npmrc-")
            .tempdir_in(std::env::temp_dir())
            .map_err(|error| error.to_string())?;
        let npmrc_path = directory.path().join(".npmrc");
        fs::write(&npmrc_path, request.npmrc.as_deref().unwrap_or(""))
            .map_err(|error| error.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&npmrc_path, fs::Permissions::from_mode(0o600));
        }
        args.push("--userconfig".to_string());
        args.push(npmrc_path.to_string_lossy().to_string());
        npmrc_dir = Some(directory);
    }

    let mut command = Command::new(&runtime.command);
    command
        .args(&args)
        .current_dir(&request.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    for (key, value) in &runtime.env {
        command.env(key, value);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.as_std_mut().creation_flags(0x08000000);
    }

    let mut child = command.spawn().map_err(|error| error.to_string())?;
    let output = Arc::new(Mutex::new(String::new()));

    if let Some(stdout) = child.stdout.take() {
        stream_pipe(
            app.clone(),
            state.clone(),
            job_id.to_string(),
            stdout,
            "stdout",
            output.clone(),
            cancel.clone(),
        );
    }
    if let Some(stderr) = child.stderr.take() {
        stream_pipe(
            app.clone(),
            state.clone(),
            job_id.to_string(),
            stderr,
            "stderr",
            output.clone(),
            cancel.clone(),
        );
    }

    let status = tokio::select! {
        _ = cancel.cancelled() => {
            let _ = child.start_kill();
            let _ = child.wait().await;
            return Err("The npm operation was cancelled.".to_string());
        }
        _ = tokio::time::sleep(OPERATION_TIMEOUT) => {
            let _ = child.start_kill();
            let _ = child.wait().await;
            return Err("The npm operation timed out after 5 minutes.".to_string());
        }
        status = child.wait() => status.map_err(|error| error.to_string())?,
    };

    drop(npmrc_dir);

    let code = status.code();
    let packages = state.list(&request.cwd);
    let output = output.lock().map(|value| value.clone()).unwrap_or_default();
    Ok((code, packages, output))
}

fn stream_pipe<R>(
    app: AppHandle,
    state: PackageState,
    job_id: String,
    mut stream: R,
    name: &'static str,
    output: Arc<Mutex<String>>,
    cancel: CancellationToken,
) where
    R: AsyncRead + Unpin + Send + 'static,
{
    tauri::async_runtime::spawn(async move {
        let mut buffer = [0u8; 8192];
        loop {
            match stream.read(&mut buffer).await {
                Ok(0) => break,
                Ok(count) => {
                    if cancel.is_cancelled() || !state.is_current(&job_id) {
                        continue;
                    }
                    let text = String::from_utf8_lossy(&buffer[..count]).to_string();
                    if text.is_empty() {
                        continue;
                    }
                    if let Ok(mut output) = output.lock() {
                        if output.len() < MAX_OUTPUT {
                            output.push_str(&text);
                            if output.len() > MAX_OUTPUT {
                                let kept = output.chars().take(MAX_OUTPUT).collect::<String>();
                                *output = kept;
                            }
                        }
                    }
                    let _ = app.emit(
                        "package:event",
                        PackageEvent::Output {
                            job_id: job_id.clone(),
                            stream: name.to_string(),
                            text,
                        },
                    );
                }
                Err(_) => break,
            }
        }
    });
}

struct NpmRuntime {
    command: PathBuf,
    npm_cli: PathBuf,
    env: Vec<(String, String)>,
}

fn is_directory(path: &Path) -> bool {
    path.is_dir()
}

fn find_npm_cli(explicit: Option<&str>) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Some(explicit) = explicit {
        let value = explicit.trim().trim_matches('"');
        if !value.is_empty() {
            let path = PathBuf::from(value);
            candidates.push(path.clone());
            if is_directory(&path) {
                candidates.push(path.join("node_modules/npm/bin/npm-cli.js"));
                candidates.push(path.join("lib/node_modules/npm/bin/npm-cli.js"));
            } else if path
                .file_name()
                .and_then(|name| name.to_str())
                .map(|name| {
                    let lower = name.to_lowercase();
                    lower.ends_with("npm.cmd") || lower.ends_with("npm.exe")
                })
                .unwrap_or(false)
            {
                if let Some(directory) = path.parent() {
                    candidates.push(directory.join("node_modules/npm/bin/npm-cli.js"));
                }
            } else if value.to_lowercase().ends_with(".js") {
                candidates.push(path);
            }
        }
    }

    if let Some(path) = std::env::var_os("PATH") {
        for directory in std::env::split_paths(&path) {
            if directory.as_os_str().is_empty() {
                continue;
            }
            candidates.push(directory.join("node_modules/npm/bin/npm-cli.js"));
            candidates.push(directory.join("../lib/node_modules/npm/bin/npm-cli.js"));
        }
    }

    if let Some(value) = std::env::var_os("NVM_SYMLINK") {
        candidates.push(PathBuf::from(value).join("node_modules/npm/bin/npm-cli.js"));
    }
    if let Some(value) = std::env::var_os("ProgramFiles") {
        candidates.push(PathBuf::from(value).join("nodejs/node_modules/npm/bin/npm-cli.js"));
    }
    if let Some(value) = std::env::var_os("ProgramFiles(x86)") {
        candidates.push(PathBuf::from(value).join("nodejs/node_modules/npm/bin/npm-cli.js"));
    }
    if let Some(value) = std::env::var_os("LOCALAPPDATA") {
        candidates
            .push(PathBuf::from(value).join("Programs/nodejs/node_modules/npm/bin/npm-cli.js"));
    }
    candidates.push(PathBuf::from(
        "/usr/local/lib/node_modules/npm/bin/npm-cli.js",
    ));
    candidates.push(PathBuf::from("/usr/lib/node_modules/npm/bin/npm-cli.js"));
    candidates.push(PathBuf::from(
        "/opt/homebrew/lib/node_modules/npm/bin/npm-cli.js",
    ));

    candidates.into_iter().find(|candidate| candidate.is_file())
}

fn find_node(npm_cli: &Path, fallback: &Path) -> PathBuf {
    if let Some(prefix) = npm_cli.ancestors().nth(4) {
        let name = if cfg!(windows) { "node.exe" } else { "node" };
        let direct = prefix.join(name);
        if direct.is_file() {
            return direct;
        }
        let bin = prefix.join("bin").join(name);
        if bin.is_file() {
            return bin;
        }
    }

    if let Some(path) = std::env::var_os("PATH") {
        let name = if cfg!(windows) { "node.exe" } else { "node" };
        for directory in std::env::split_paths(&path) {
            let candidate = directory.join(name);
            if candidate.is_file() {
                return candidate;
            }
        }
    }

    fallback.to_path_buf()
}

fn resolve_npm_runtime(paths: &AppPaths, explicit: Option<&str>) -> Result<NpmRuntime, String> {
    let npm_cli = find_npm_cli(explicit).ok_or_else(|| {
        "npm could not be found. Install Node.js (which includes npm) from https://nodejs.org, or set a custom npm-cli.js path in Settings → Packages.".to_string()
    })?;
    let node = find_node(&npm_cli, &paths.node);

    let mut env = std::env::vars().collect::<Vec<_>>();
    env.retain(|(key, _)| {
        !matches!(
            key.to_ascii_lowercase().as_str(),
            "npm_config_audit"
                | "npm_config_fund"
                | "npm_config_update_notifier"
                | "npm_config_yes"
                | "npm_node_execpath"
                | "path"
        )
    });
    env.push(("npm_config_audit".to_string(), "false".to_string()));
    env.push(("npm_config_fund".to_string(), "false".to_string()));
    env.push((
        "npm_config_update_notifier".to_string(),
        "false".to_string(),
    ));
    env.push(("npm_config_yes".to_string(), "true".to_string()));

    if let Some(directory) = node.parent() {
        let mut path = directory.as_os_str().to_string_lossy().to_string();
        if let Some(existing) = std::env::var_os("PATH") {
            path.push(if cfg!(windows) { ';' } else { ':' });
            path.push_str(&existing.to_string_lossy());
        }
        env.push(("PATH".to_string(), path));
    }
    env.push((
        "npm_node_execpath".to_string(),
        node.to_string_lossy().to_string(),
    ));

    Ok(NpmRuntime {
        command: node,
        npm_cli,
        env,
    })
}

fn validate_spec(request: &PackageOperationRequest) -> Result<String, String> {
    let spec = request.spec.trim();
    if spec.is_empty() {
        return Err("Enter a package name.".to_string());
    }
    if spec.chars().count() > 214 {
        return Err("That package name is too long.".to_string());
    }
    if spec.chars().any(char::is_whitespace) || spec.starts_with('-') {
        return Err("Invalid package name.".to_string());
    }
    let pattern =
        regex::Regex::new(r"(?i)^(?:@[a-z0-9._~-]+/)?[a-z0-9._~-]+(?:@[a-z0-9._~^<>=|*.-]+)?$")
            .map_err(|error| error.to_string())?;
    if !pattern.is_match(spec) {
        return Err(
            "Use a package name such as \"zod\", \"@scope/name\", or \"zod@3\".".to_string(),
        );
    }
    if request.action == PackageAction::Uninstall
        && spec.rfind('@').map(|index| index > 0).unwrap_or(false)
    {
        return Err("Uninstall accepts a package name without a version.".to_string());
    }
    Ok(spec.to_string())
}

fn read_package_json(cwd: &str) -> Option<Value> {
    let raw = fs::read_to_string(Path::new(cwd).join("package.json")).ok()?;
    let parsed = serde_json::from_str::<Value>(&raw).ok()?;
    if parsed.is_object() {
        Some(parsed)
    } else {
        None
    }
}

fn ensure_package_json(cwd: &str) -> Result<(), String> {
    if read_package_json(cwd).is_some() {
        return Ok(());
    }
    let body = "{\n  \"name\": \"jssandbox-workspace\",\n  \"version\": \"1.0.0\",\n  \"private\": true\n}\n";
    fs::write(Path::new(cwd).join("package.json"), body).map_err(|error| error.to_string())
}

fn dependency_map(package: &Value, key: &str) -> BTreeMap<String, String> {
    let mut result = BTreeMap::new();
    if let Some(dependencies) = package.get(key).and_then(Value::as_object) {
        for (name, version) in dependencies {
            if let Some(version) = version.as_str() {
                result.insert(name.clone(), version.to_string());
            }
        }
    }
    result
}

fn packages_from(package: &Option<Value>) -> Vec<PackageInfo> {
    let Some(package) = package else {
        return Vec::new();
    };
    let mut packages = Vec::new();
    for (name, version) in dependency_map(package, "dependencies") {
        packages.push(PackageInfo {
            name,
            version,
            kind: PackageKind::Dependency,
        });
    }
    for (name, version) in dependency_map(package, "devDependencies") {
        packages.push(PackageInfo {
            name,
            version,
            kind: PackageKind::DevDependency,
        });
    }
    packages.sort_by(|left, right| left.name.cmp(&right.name));
    packages
}

#[cfg(test)]
mod tests {
    use super::validate_spec;
    use crate::models::{PackageAction, PackageOperationRequest};

    fn request(action: PackageAction, spec: &str) -> PackageOperationRequest {
        PackageOperationRequest {
            job_id: String::new(),
            cwd: String::new(),
            action,
            spec: spec.to_string(),
            allow_scripts: None,
            npm_path: None,
            npmrc: None,
        }
    }

    #[test]
    fn validates_install_package_specs() {
        for spec in [
            "zod",
            "@scope/name",
            "zod@3",
            "zod@^3.2.0",
            "@scope/name@~1.2.3-beta.1",
            "zod@latest",
        ] {
            assert_eq!(
                validate_spec(&request(PackageAction::Install, spec)).as_deref(),
                Ok(spec)
            );
        }
        assert_eq!(
            validate_spec(&request(PackageAction::Install, "  zod  ")).as_deref(),
            Ok("zod")
        );
    }

    #[test]
    fn rejects_invalid_package_specs() {
        assert_eq!(
            validate_spec(&request(PackageAction::Install, "   ")),
            Err("Enter a package name.".to_string())
        );
        assert_eq!(
            validate_spec(&request(PackageAction::Install, "zod package")),
            Err("Invalid package name.".to_string())
        );
        assert_eq!(
            validate_spec(&request(PackageAction::Install, "-zod")),
            Err("Invalid package name.".to_string())
        );
        assert!(validate_spec(&request(PackageAction::Install, "zod;rm -rf")).is_err());
        assert!(validate_spec(&request(PackageAction::Install, "zod@")).is_err());
        assert!(validate_spec(&request(PackageAction::Install, "@scope")).is_err());
        assert_eq!(
            validate_spec(&request(PackageAction::Install, &"a".repeat(215))),
            Err("That package name is too long.".to_string())
        );
    }

    #[test]
    fn rejects_versioned_uninstall_specs() {
        assert_eq!(
            validate_spec(&request(PackageAction::Uninstall, "zod@3")),
            Err("Uninstall accepts a package name without a version.".to_string())
        );
        assert_eq!(
            validate_spec(&request(PackageAction::Uninstall, "@scope/name")).as_deref(),
            Ok("@scope/name")
        );
    }
}
