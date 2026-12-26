use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use tauri::{AppHandle, Manager};

use crate::packages::PackageState;
use crate::runner::RunnerState;

#[derive(Clone)]
pub struct AppPaths {
    pub user_data: PathBuf,
    pub secrets: PathBuf,
    pub default_cwd: PathBuf,
    pub run_cache: PathBuf,
    pub engine_node_modules: PathBuf,
    pub type_node_modules: PathBuf,
    pub node: PathBuf,
    pub compiler: PathBuf,
    pub runner: PathBuf,
    pub esbuild_binary: Option<PathBuf>,
    pub icon: Option<PathBuf>,
    pub node_version: String,
    pub app_version: String,
    pub node_paths: Vec<String>,
    pub dev: bool,
}

pub struct AppState {
    pub paths: AppPaths,
    pub runner: RunnerState,
    pub packages: PackageState,
    pub http: reqwest::Client,
}

fn redirect_policy() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 10 {
            return attempt.error("too many redirects");
        }
        let next = attempt.url();
        if next.scheme() != "https" && next.scheme() != "http" {
            return attempt.error("refusing to redirect to an unsupported scheme");
        }
        if attempt.previous().iter().any(|url| url.scheme() == "https") && next.scheme() != "https"
        {
            return attempt.error("refusing to downgrade HTTPS to an insecure scheme");
        }
        attempt.follow()
    })
}

impl AppState {
    pub fn new(app: &AppHandle) -> Result<Self, String> {
        let dev = cfg!(debug_assertions);
        let config_dir = app.path().config_dir().map_err(|error| {
            format!("Could not resolve the application data directory: {error}")
        })?;
        let user_data = config_dir.join("JsSandbox");
        fs::create_dir_all(&user_data).map_err(|error| error.to_string())?;

        let secrets = crate::secrets::secrets_path(&user_data);

        let document_dir = app
            .path()
            .document_dir()
            .map(|path| clean_path(&path))
            .unwrap_or_else(|_| user_data.clone());
        let default_cwd = document_dir.join("JsSandbox");
        fs::create_dir_all(&default_cwd).map_err(|error| error.to_string())?;

        let run_cache = std::env::temp_dir().join("jssandbox-runs");
        fs::create_dir_all(&run_cache).map_err(|error| error.to_string())?;
        if let Ok(entries) = fs::read_dir(&run_cache) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("run-") && name.ends_with(".mjs") {
                    let _ = fs::remove_file(entry.path());
                }
            }
        }

        let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|path| path.parent().map(Path::to_path_buf))
            .unwrap_or_else(|| manifest_dir.clone());

        let resource_dir = app.path().resource_dir().ok();
        let manifest_engine = manifest_dir.join("resources").join("engine");
        let engine_candidates = if dev {
            vec![
                Some(manifest_engine),
                resource_dir.as_ref().map(|dir| dir.join("engine")),
                resource_dir
                    .as_ref()
                    .map(|dir| dir.join("resources").join("engine")),
                Some(exe_dir.join("engine")),
                Some(exe_dir.join("resources").join("engine")),
            ]
        } else {
            vec![
                resource_dir.as_ref().map(|dir| dir.join("engine")),
                resource_dir
                    .as_ref()
                    .map(|dir| dir.join("resources").join("engine")),
                Some(exe_dir.join("engine")),
                Some(exe_dir.join("resources").join("engine")),
                Some(manifest_engine),
            ]
        };
        let engine_dir = first_existing(&engine_candidates).ok_or_else(|| {
            "The JsSandbox engine is missing. Run \"npm run build:engine\" and rebuild the app."
                .to_string()
        })?;

        let manifest_types = manifest_dir.join("resources").join("types");
        let type_candidates = if dev {
            vec![
                Some(manifest_types),
                resource_dir.as_ref().map(|dir| dir.join("types")),
                resource_dir
                    .as_ref()
                    .map(|dir| dir.join("resources").join("types")),
                Some(exe_dir.join("types")),
                Some(exe_dir.join("resources").join("types")),
            ]
        } else {
            vec![
                resource_dir.as_ref().map(|dir| dir.join("types")),
                resource_dir
                    .as_ref()
                    .map(|dir| dir.join("resources").join("types")),
                Some(exe_dir.join("types")),
                Some(exe_dir.join("resources").join("types")),
                Some(manifest_types),
            ]
        };
        let type_dir = first_existing(&type_candidates)
            .unwrap_or_else(|| manifest_dir.join("resources").join("types"));

        let engine_node_modules = engine_dir.join("node_modules");
        let type_node_modules = type_dir.join("node_modules");

        let triple = target_triple();
        let manifest_node = manifest_dir.join("binaries").join(format!(
            "node-{triple}{}",
            if cfg!(windows) { ".exe" } else { "" }
        ));
        let node_candidates = if dev {
            vec![
                std::env::var_os("JSSANDBOX_NODE_BINARY").map(PathBuf::from),
                Some(manifest_node),
                Some(exe_dir.join(if cfg!(windows) { "node.exe" } else { "node" })),
                resource_dir
                    .as_ref()
                    .map(|dir| dir.join(if cfg!(windows) { "node.exe" } else { "node" })),
                find_on_path(if cfg!(windows) { "node.exe" } else { "node" }),
            ]
        } else {
            vec![
                std::env::var_os("JSSANDBOX_NODE_BINARY").map(PathBuf::from),
                Some(exe_dir.join(if cfg!(windows) { "node.exe" } else { "node" })),
                resource_dir
                    .as_ref()
                    .map(|dir| dir.join(if cfg!(windows) { "node.exe" } else { "node" })),
                Some(manifest_node),
                find_on_path(if cfg!(windows) { "node.exe" } else { "node" }),
            ]
        };
        let node = first_existing(&node_candidates).ok_or_else(|| {
            "The bundled Node.js runtime is missing. Run \"npm run prepare:node\" and rebuild the app."
                .to_string()
        })?;

        let compiler = engine_dir.join("compiler.cjs");
        let runner = engine_dir.join("runner.cjs");
        if !compiler.is_file() || !runner.is_file() {
            return Err(
                "The JsSandbox engine files are incomplete. Run \"npm run build:engine\"."
                    .to_string(),
            );
        }

        let esbuild_name = format!(
            "esbuild-{triple}{}",
            if cfg!(windows) { ".exe" } else { "" }
        );
        let esbuild_binary = first_existing(&[
            Some(manifest_dir.join("binaries").join(&esbuild_name)),
            Some(exe_dir.join(if cfg!(windows) {
                "esbuild.exe"
            } else {
                "esbuild"
            })),
            resource_dir.as_ref().map(|dir| {
                dir.join(if cfg!(windows) {
                    "esbuild.exe"
                } else {
                    "esbuild"
                })
            }),
            Some(
                engine_node_modules
                    .join("@esbuild")
                    .join(platform_package())
                    .join(if cfg!(windows) {
                        "esbuild.exe"
                    } else {
                        "esbuild"
                    }),
            ),
        ]);

        let icon = first_existing(&[
            resource_dir.as_ref().map(|dir| dir.join("icon.png")),
            Some(manifest_dir.join("..").join("build").join("icon.png")),
            Some(exe_dir.join("icon.png")),
        ]);

        let node_version = node_version(&node);
        let app_version = app.package_info().version.to_string();
        let node_paths = vec![
            engine_node_modules.to_string_lossy().to_string(),
            type_node_modules.to_string_lossy().to_string(),
        ];

        Ok(Self {
            paths: AppPaths {
                user_data,
                secrets,
                default_cwd,
                run_cache,
                engine_node_modules,
                type_node_modules,
                node,
                compiler,
                runner,
                esbuild_binary,
                icon,
                node_version,
                app_version,
                node_paths,
                dev,
            },
            runner: RunnerState::new(),
            packages: PackageState::new(),
            http: reqwest::Client::builder()
                .redirect(redirect_policy())
                .build()
                .map_err(|error| error.to_string())?,
        })
    }

    pub fn cleanup(&self) {
        self.runner.cancel();
        self.packages.cancel_all();
    }
}

fn first_existing(candidates: &[Option<PathBuf>]) -> Option<PathBuf> {
    candidates
        .iter()
        .flatten()
        .find(|path| path.exists())
        .map(|path| clean_path(path))
}

/// Windows APIs used by Tauri can return verbatim (`\\?\`) paths. Node.js and
/// several child tools do not accept that form as a script path, so keep the
/// familiar absolute path everywhere outside Rust.
pub fn clean_path(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        let value = path.to_string_lossy();
        if let Some(rest) = value.strip_prefix(r"\\?\") {
            return PathBuf::from(rest);
        }
    }
    path.to_path_buf()
}

fn find_on_path(name: &str) -> Option<PathBuf> {
    let path = std::env::var_os("PATH")?;
    for directory in std::env::split_paths(&path) {
        let candidate = directory.join(name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

fn node_version(node: &Path) -> String {
    let mut command = Command::new(node);
    command.arg("-p").arg("process.versions.node");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    let Ok(output) = command.output() else {
        return "unknown".to_string();
    };
    if !output.status.success() {
        return "unknown".to_string();
    }
    String::from_utf8_lossy(&output.stdout).trim().to_string()
}

pub fn platform_package() -> String {
    let platform = if cfg!(target_os = "windows") {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else {
        "linux"
    };
    let arch = if cfg!(target_arch = "aarch64") {
        "arm64"
    } else if cfg!(target_arch = "x86") {
        "ia32"
    } else {
        "x64"
    };
    format!("{platform}-{arch}")
}

pub fn target_triple() -> String {
    if cfg!(target_os = "windows") {
        if cfg!(target_arch = "aarch64") {
            "aarch64-pc-windows-msvc"
        } else {
            "x86_64-pc-windows-msvc"
        }
    } else if cfg!(target_os = "macos") {
        if cfg!(target_arch = "aarch64") {
            "aarch64-apple-darwin"
        } else {
            "x86_64-apple-darwin"
        }
    } else if cfg!(target_arch = "aarch64") {
        "aarch64-unknown-linux-gnu"
    } else {
        "x86_64-unknown-linux-gnu"
    }
    .to_string()
}

pub fn platform_name() -> String {
    if cfg!(target_os = "windows") {
        "win32".to_string()
    } else if cfg!(target_os = "macos") {
        "darwin".to_string()
    } else {
        "linux".to_string()
    }
}

pub fn webview_version() -> String {
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
        use winreg::RegKey;

        const KEY: &str = r"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
        for (root, path) in [
            (HKEY_CURRENT_USER, format!(r"Software\{KEY}")),
            (HKEY_LOCAL_MACHINE, format!(r"SOFTWARE\WOW6432Node\{KEY}")),
            (HKEY_LOCAL_MACHINE, format!(r"Software\{KEY}")),
        ] {
            if let Ok(key) = RegKey::predef(root).open_subkey_with_flags(path, KEY_READ) {
                if let Ok(version) = key.get_value::<String, _>("pv") {
                    let version = version.trim().to_string();
                    if !version.is_empty() {
                        return version;
                    }
                }
            }
        }
    }
    String::new()
}

pub fn timeout_ms() -> u64 {
    std::env::var("JSSANDBOX_TIMEOUT_MS")
        .ok()
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(20_000)
        .max(1_000)
}

pub fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or(Duration::ZERO)
        .as_millis() as u64
}
