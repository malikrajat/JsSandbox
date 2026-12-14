use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use serde_json::json;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::models::{CompilePayload, Language, Runtime};
use crate::state::AppPaths;

const COMPILE_TIMEOUT: Duration = Duration::from_secs(180);

pub async fn validate_cwd(cwd: &str) -> Result<(), String> {
    let metadata = tokio::fs::metadata(Path::new(cwd)).await;
    match metadata {
        Ok(metadata) if metadata.is_dir() => Ok(()),
        Ok(_) => Err(format!("Not a directory: {cwd}")),
        Err(_) => Err(format!("ENOENT: no such file or directory, stat '{cwd}'")),
    }
}

pub async fn compile_snippet(
    paths: &AppPaths,
    source: String,
    language: Language,
    cwd: String,
    runtime: Runtime,
) -> CompilePayload {
    let request = json!({
        "source": source,
        "language": language,
        "cwd": cwd,
        "runtime": runtime,
        "nodePaths": &paths.node_paths,
    });

    let mut command = Command::new(&paths.node);
    if std::env::var("JSSANDBOX_DEBUG").as_deref() == Ok("1") {
        eprintln!(
            "[jssandbox] compile node={:?} compiler={:?} cwd={cwd}",
            paths.node, paths.compiler
        );
    }
    command
        .arg(&paths.compiler)
        .current_dir(&cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    if let Some(binary) = &paths.esbuild_binary {
        command.env("ESBUILD_BINARY_PATH", binary);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.as_std_mut().creation_flags(0x08000000);
    }

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            return CompilePayload::failure(
                "Compile error",
                format!("The compiler could not start: {error}"),
            )
        }
    };

    if let Some(mut stdin) = child.stdin.take() {
        let body = request.to_string();
        if let Err(error) = stdin.write_all(body.as_bytes()).await {
            let _ = child.kill().await;
            return CompilePayload::failure(
                "Compile error",
                format!("The compiler request could not be sent: {error}"),
            );
        }
        let _ = stdin.shutdown().await;
    }

    let output = match tokio::time::timeout(COMPILE_TIMEOUT, child.wait_with_output()).await {
        Ok(Ok(output)) => output,
        Ok(Err(error)) => {
            return CompilePayload::failure(
                "Compile error",
                format!("The compiler could not finish: {error}"),
            )
        }
        Err(_) => {
            return CompilePayload::failure(
                "Compile error",
                "The compiler took too long and was stopped.",
            )
        }
    };

    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if let Ok(payload) = serde_json::from_str::<CompilePayload>(&stdout) {
        return payload;
    }

    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    let text = if !stdout.is_empty() {
        stdout
    } else if !stderr.is_empty() {
        stderr
    } else {
        "The compiler did not produce any output.".to_string()
    };

    CompilePayload::failure("Compile error", text)
}
