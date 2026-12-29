use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::Value;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncRead, AsyncReadExt, BufReader};
use tokio::net::TcpListener;
use tokio::process::Command;
use tokio_util::sync::CancellationToken;

use crate::engine;
use crate::models::{
    CompilePayload, LogLevel, RunEvent, RunLocation, RunRequest, RunStarted, Runtime,
};
use crate::state::{now_ms, AppPaths};

const IDLE_KILL: Duration = Duration::from_secs(60);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_OUTPUT: usize = 200_000;
const BLOCKED_ENV: &[&str] = &[
    "NODE_OPTIONS",
    "NODE_PATH",
    "NODE_EXTRA_CA_CERTS",
    "NODE_TLS_REJECT_UNAUTHORIZED",
    "JSSANDBOX_FILE",
    "JSSANDBOX_CWD",
    "JSSANDBOX_PORT",
    "JSSANDBOX_TOKEN",
    "JSSANDBOX_LAB_LINE",
    "LD_PRELOAD",
    "LD_LIBRARY_PATH",
    "LD_AUDIT",
    "DYLD_INSERT_LIBRARIES",
    "DYLD_LIBRARY_PATH",
    "DYLD_FRAMEWORK_PATH",
    "DYLD_FALLBACK_LIBRARY_PATH",
    "SSL_CERT_FILE",
    "SSL_CERT_DIR",
    "CURL_CA_BUNDLE",
    "REQUESTS_CA_BUNDLE",
    "GIT_SSL_CAINFO",
    "GIT_SSL_NO_VERIFY",
];
const MAX_RUN_EVENTS: usize = 5_000;
const MAX_RUN_TEXT_CHARS: usize = 2_000_000;
const TRUNCATION_NOTICE: &str =
    "[output truncated] Further output was hidden after reaching the run output limit.";

#[derive(Default)]
struct OutputBudgetState {
    events: usize,
    chars: usize,
    truncated: bool,
}

enum BudgetDecision {
    Allow,
    Truncate,
    Drop,
}

fn reserve_output(budget: &Arc<Mutex<OutputBudgetState>>, chars: usize) -> BudgetDecision {
    let Ok(mut state) = budget.lock() else {
        return BudgetDecision::Allow;
    };
    if state.truncated {
        return BudgetDecision::Drop;
    }
    if state.events >= MAX_RUN_EVENTS || state.chars.saturating_add(chars) > MAX_RUN_TEXT_CHARS {
        state.truncated = true;
        return BudgetDecision::Truncate;
    }
    state.events += 1;
    state.chars += chars;
    BudgetDecision::Allow
}

/// Decodes complete UTF-8 characters from arbitrary stream chunks, retaining
/// an incomplete trailing sequence for the next read and replacing invalid
/// bytes with U+FFFD.
fn decode_stream_chunk(pending: &mut Vec<u8>, chunk: &[u8]) -> String {
    pending.extend_from_slice(chunk);
    let mut output = String::new();
    loop {
        match std::str::from_utf8(pending) {
            Ok(text) => {
                output.push_str(text);
                pending.clear();
                break;
            }
            Err(error) => {
                let valid = error.valid_up_to();
                if valid > 0 {
                    if let Ok(text) = std::str::from_utf8(&pending[..valid]) {
                        output.push_str(text);
                    }
                    pending.drain(..valid);
                }
                if error.error_len().is_some() {
                    output.push('\u{FFFD}');
                    pending.drain(..1);
                } else {
                    break;
                }
            }
        }
    }
    output
}

/// Best-effort process-tree handle so cancelling/timing out a run also stops
/// descendants that inherited its pipes.
struct ProcessTree {
    #[cfg(windows)]
    job: isize,
    #[cfg(unix)]
    pgid: Option<i32>,
}

impl ProcessTree {
    #[cfg(windows)]
    fn attach(child: &tokio::process::Child) -> Self {
        use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
        use windows_sys::Win32::System::JobObjects::{
            AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
            SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
            JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
        };
        // SAFETY: null attributes/name create an unnamed job object; the
        // structure is zero-initialized and its size is passed to the API.
        unsafe {
            let job = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if job.is_null() {
                return Self { job: 0 };
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let configured = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const std::ffi::c_void,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            let assigned = match child.raw_handle() {
                // SAFETY: both handles are valid for the lifetime of this call.
                Some(handle) => AssignProcessToJobObject(job, handle as HANDLE),
                None => 0,
            };
            if configured == 0 || assigned == 0 {
                // SAFETY: closing a job handle we created and no longer use.
                CloseHandle(job);
                return Self { job: 0 };
            }
            Self { job: job as isize }
        }
    }

    #[cfg(unix)]
    fn attach(child: &tokio::process::Child) -> Self {
        Self {
            pgid: child.id().map(|id| id as i32),
        }
    }

    #[cfg(windows)]
    fn kill(&mut self, pid: Option<u32>) {
        use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
        if self.job != 0 {
            // SAFETY: closing the job object with KILL_ON_JOB_CLOSE terminates
            // the assigned process tree.
            unsafe {
                CloseHandle(self.job as HANDLE);
            }
            self.job = 0;
            return;
        }
        if let Some(pid) = pid {
            use std::os::windows::process::CommandExt;
            let mut command = std::process::Command::new("taskkill");
            command
                .args(["/PID", &pid.to_string(), "/T", "/F"])
                .creation_flags(0x08000000);
            let _ = command.status();
        }
    }

    #[cfg(unix)]
    fn kill(&mut self, _pid: Option<u32>) {
        if let Some(pgid) = self.pgid.take() {
            if pgid > 0 {
                // SAFETY: kill(2) with a negative pid targets the child process
                // group created for this run; EPERM/ESRCH are harmless here.
                unsafe {
                    libc::kill(-pgid, libc::SIGKILL);
                }
            }
        }
    }

    fn terminate(&mut self, child: &mut tokio::process::Child) {
        self.kill(child.id());
        let _ = child.start_kill();
    }
}

impl Drop for ProcessTree {
    fn drop(&mut self) {
        self.kill(None);
    }
}

#[derive(Clone)]
pub struct RunnerState {
    inner: Arc<RunnerInner>,
}

struct RunnerInner {
    active: Mutex<Option<ActiveRun>>,
    cleaned: Mutex<HashSet<String>>,
    timeout: Duration,
}

struct ActiveRun {
    id: String,
    cancel: CancellationToken,
    file: Arc<Mutex<Option<PathBuf>>>,
}

impl RunnerState {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(RunnerInner {
                active: Mutex::new(None),
                cleaned: Mutex::new(HashSet::new()),
                timeout: Duration::from_millis(crate::state::timeout_ms()),
            }),
        }
    }

    pub fn start(
        &self,
        app: &AppHandle,
        paths: &AppPaths,
        request: RunRequest,
    ) -> Result<RunStarted, String> {
        if request.runtime == Some(Runtime::Browser) {
            return Err("Browser snippets are handled by the preview runtime.".to_string());
        }
        if request.code.chars().count() > 2_000_000 {
            return Err("This snippet is too large. Keep it under 2 MB.".to_string());
        }

        self.cancel();

        let run_id = uuid::Uuid::new_v4().to_string();
        let cancel = CancellationToken::new();
        let file = Arc::new(Mutex::new(None));
        {
            let mut active = self
                .inner
                .active
                .lock()
                .map_err(|error| error.to_string())?;
            *active = Some(ActiveRun {
                id: run_id.clone(),
                cancel: cancel.clone(),
                file: file.clone(),
            });
        }

        app.emit(
            "run:event",
            RunEvent::Started {
                run_id: run_id.clone(),
            },
        )
        .map_err(|error| error.to_string())?;

        let app = app.clone();
        let runner = self.clone();
        let paths = paths.clone();
        let id = run_id.clone();
        tauri::async_runtime::spawn(async move {
            execute(app, runner, paths, request, id, cancel, file).await;
        });

        Ok(RunStarted { run_id })
    }

    pub fn cancel(&self) {
        let active = self
            .inner
            .active
            .lock()
            .ok()
            .and_then(|mut active| active.take());
        if let Some(active) = active {
            active.cancel.cancel();
            if let Ok(mut file) = active.file.lock() {
                if let Some(path) = file.take() {
                    let _ = std::fs::remove_file(path);
                }
            }
        }
    }

    fn is_current(&self, run_id: &str) -> bool {
        self.inner
            .active
            .lock()
            .map(|active| {
                active
                    .as_ref()
                    .map(|active| active.id == run_id)
                    .unwrap_or(false)
            })
            .unwrap_or(false)
    }

    fn clear(&self, run_id: &str) {
        if let Ok(mut active) = self.inner.active.lock() {
            if active
                .as_ref()
                .map(|active| active.id == run_id)
                .unwrap_or(false)
            {
                *active = None;
            }
        }
    }

    async fn cleanup_native_files(&self, cwd: &str) {
        {
            let cleaned = match self.inner.cleaned.lock() {
                Ok(cleaned) => cleaned,
                Err(_) => return,
            };
            if cleaned.contains(cwd) {
                return;
            }
        }

        let pattern = regex::RegexBuilder::new(r"^\.jssandbox-run-[0-9a-f-]{36}\.mjs$")
            .case_insensitive(true)
            .build();
        let Ok(pattern) = pattern else {
            return;
        };

        let mut cleaned_ok = true;
        if let Ok(mut entries) = tokio::fs::read_dir(cwd).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let name = entry.file_name().to_string_lossy().to_string();
                if pattern.is_match(&name) {
                    let _ = tokio::fs::remove_file(entry.path()).await;
                }
            }
        } else {
            cleaned_ok = false;
        }

        if cleaned_ok {
            if let Ok(mut cleaned) = self.inner.cleaned.lock() {
                cleaned.insert(cwd.to_string());
            }
        }
    }
}

async fn execute(
    app: AppHandle,
    runner: RunnerState,
    paths: AppPaths,
    request: RunRequest,
    run_id: String,
    cancel: CancellationToken,
    file_slot: Arc<Mutex<Option<PathBuf>>>,
) {
    let started = Instant::now();

    if let Err(error) = engine::validate_cwd(&request.cwd).await {
        emit_error(&app, &runner, &run_id, "Run failed", &error, started, None);
        finish(&app, &runner, &run_id, started);
        runner.clear(&run_id);
        return;
    }
    if cancel.is_cancelled() {
        runner.clear(&run_id);
        return;
    }

    runner.cleanup_native_files(&request.cwd).await;

    let compiled = engine::compile_snippet(
        &paths,
        request.code.clone(),
        request.language,
        request.cwd.clone(),
        request.runtime.unwrap_or(Runtime::Node),
    )
    .await;

    if cancel.is_cancelled() {
        runner.clear(&run_id);
        return;
    }

    let compiled = match compiled {
        CompilePayload {
            ok: true,
            code: Some(code),
            native,
            ..
        } => (code, native.unwrap_or(false)),
        CompilePayload {
            ok: false, error, ..
        } => {
            if let Some(error) = error {
                let location = error.location;
                emit_event(
                    &app,
                    &runner,
                    &run_id,
                    RunEvent::Error {
                        run_id: run_id.clone(),
                        title: error.title,
                        text: error.text,
                        duration_ms: Some(elapsed(started)),
                        location,
                    },
                );
            } else {
                emit_error(
                    &app,
                    &runner,
                    &run_id,
                    "Compile error",
                    "The compiler could not build this snippet.",
                    started,
                    None,
                );
            }
            finish(&app, &runner, &run_id, started);
            runner.clear(&run_id);
            return;
        }
        _ => {
            emit_error(
                &app,
                &runner,
                &run_id,
                "Compile error",
                "The compiler did not produce any output.",
                started,
                None,
            );
            finish(&app, &runner, &run_id, started);
            runner.clear(&run_id);
            return;
        }
    };

    let (code, native) = compiled;
    let file = if native {
        Path::new(&request.cwd).join(format!(".jssandbox-run-{run_id}.mjs"))
    } else {
        paths.run_cache.join(format!("run-{run_id}.mjs"))
    };

    if let Err(error) = tokio::fs::write(&file, code.as_bytes()).await {
        emit_error(
            &app,
            &runner,
            &run_id,
            "Run failed",
            &error.to_string(),
            started,
            None,
        );
        finish(&app, &runner, &run_id, started);
        runner.clear(&run_id);
        return;
    }
    if let Ok(mut slot) = file_slot.lock() {
        *slot = Some(file.clone());
    }
    if cancel.is_cancelled() {
        let _ = tokio::fs::remove_file(&file).await;
        runner.clear(&run_id);
        return;
    }

    run_child(
        &app, &runner, &paths, &request, &run_id, &file, started, &cancel,
    )
    .await;

    let _ = tokio::fs::remove_file(&file).await;
    runner.clear(&run_id);
}

#[allow(clippy::too_many_arguments)]
async fn run_child(
    app: &AppHandle,
    runner: &RunnerState,
    paths: &AppPaths,
    request: &RunRequest,
    run_id: &str,
    file: &Path,
    started: Instant,
    cancel: &CancellationToken,
) {
    let listener = match TcpListener::bind(("127.0.0.1", 0)).await {
        Ok(listener) => listener,
        Err(error) => {
            emit_error(
                app,
                runner,
                run_id,
                "Runner failed to start",
                &error.to_string(),
                started,
                None,
            );
            finish(app, runner, run_id, started);
            return;
        }
    };
    let Ok(address) = listener.local_addr() else {
        emit_error(
            app,
            runner,
            run_id,
            "Runner failed to start",
            "The runner could not reserve a local port.",
            started,
            None,
        );
        finish(app, runner, run_id, started);
        return;
    };
    let token = uuid::Uuid::new_v4().to_string();

    let mut command = Command::new(&paths.node);
    command
        .arg("--enable-source-maps")
        .arg(&paths.runner)
        .current_dir(&request.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    let env = sanitize_env(request.env.as_ref());
    for (key, value) in env {
        command.env(key, value);
    }
    command
        .env("JSSANDBOX_FILE", file)
        .env("JSSANDBOX_CWD", &request.cwd)
        .env(
            "JSSANDBOX_HYBRID",
            if request.runtime == Some(Runtime::Hybrid) {
                "1"
            } else {
                "0"
            },
        )
        .env(
            "JSSANDBOX_SHOW_UNDEFINED",
            if request.show_undefined == Some(true) {
                "1"
            } else {
                "0"
            },
        )
        .env(
            "JSSANDBOX_LAB_LINE",
            request.lab_line.unwrap_or(0).to_string(),
        )
        .env("JSSANDBOX_APP_NODE_MODULES", &paths.engine_node_modules)
        .env("JSSANDBOX_PORT", address.port().to_string())
        .env("JSSANDBOX_TOKEN", &token);

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.as_std_mut().creation_flags(0x08000000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        // Put the runner in its own process group so its descendants can be
        // terminated together when the run is cancelled or times out.
        command.as_std_mut().process_group(0);
    }

    let mut child = match command.spawn() {
        Ok(child) => child,
        Err(error) => {
            emit_error(
                app,
                runner,
                run_id,
                "Runner failed to start",
                &error.to_string(),
                started,
                None,
            );
            finish(app, runner, run_id, started);
            return;
        }
    };
    let mut tree = ProcessTree::attach(&child);

    let timeout_deadline = if request.loop_protection == Some(false) {
        None
    } else {
        Some(Instant::now() + runner.inner.timeout)
    };
    let budget = Arc::new(Mutex::new(OutputBudgetState::default()));

    if let Some(stdout) = child.stdout.take() {
        stream_child(
            app.clone(),
            runner.clone(),
            run_id.to_string(),
            stdout,
            LogLevel::Log,
            budget.clone(),
        );
    }
    if let Some(stderr) = child.stderr.take() {
        stream_child(
            app.clone(),
            runner.clone(),
            run_id.to_string(),
            stderr,
            LogLevel::Warn,
            budget.clone(),
        );
    }

    let connection = tokio::time::timeout(CONNECT_TIMEOUT, listener.accept()).await;
    let stream = match connection {
        Ok(Ok((stream, _))) => stream,
        Ok(Err(error)) => {
            tree.terminate(&mut child);
            let _ = child.wait().await;
            emit_error(
                app,
                runner,
                run_id,
                "Runner failed to start",
                &format!("The code runner could not connect back to the application: {error}"),
                started,
                None,
            );
            finish(app, runner, run_id, started);
            return;
        }
        Err(_) => {
            tree.terminate(&mut child);
            let _ = child.wait().await;
            emit_error(
                app,
                runner,
                run_id,
                "Runner failed to start",
                "The code runner did not connect back to the application.",
                started,
                None,
            );
            finish(app, runner, run_id, started);
            return;
        }
    };

    let mut lines = BufReader::new(stream).lines();
    let hello = match tokio::time::timeout(Duration::from_secs(5), lines.next_line()).await {
        Ok(Ok(Some(line))) => line,
        _ => {
            tree.terminate(&mut child);
            let _ = child.wait().await;
            emit_error(
                app,
                runner,
                run_id,
                "Runner failed to start",
                "The code runner did not identify itself.",
                started,
                None,
            );
            finish(app, runner, run_id, started);
            return;
        }
    };
    let valid = serde_json::from_str::<Value>(&hello)
        .ok()
        .and_then(|value| {
            value
                .get("token")
                .and_then(Value::as_str)
                .map(str::to_string)
        })
        .map(|value| value == token)
        .unwrap_or(false);
    if !valid {
        tree.terminate(&mut child);
        let _ = child.wait().await;
        emit_error(
            app,
            runner,
            run_id,
            "Runner failed to start",
            "The code runner could not be authenticated.",
            started,
            None,
        );
        finish(app, runner, run_id, started);
        return;
    }

    let mut finished = false;
    let mut idle_deadline: Option<Instant> = None;
    let mut aborted = false;

    loop {
        let timeout_at = if finished { None } else { timeout_deadline };
        let timeout_future = async move {
            match timeout_at {
                Some(deadline) => {
                    tokio::time::sleep_until(tokio::time::Instant::from_std(deadline)).await
                }
                None => std::future::pending::<()>().await,
            }
        };
        let idle_at = idle_deadline;
        let idle_future = async move {
            match idle_at {
                Some(deadline) => {
                    tokio::time::sleep_until(tokio::time::Instant::from_std(deadline)).await
                }
                None => std::future::pending::<()>().await,
            }
        };

        tokio::select! {
            _ = cancel.cancelled() => {
                aborted = true;
                tree.terminate(&mut child);
                break;
            }
            _ = timeout_future => {
                emit_event(
                    app,
                    runner,
                    run_id,
                    RunEvent::Error {
                        run_id: run_id.to_string(),
                        title: "Execution timed out".to_string(),
                        text: format!(
                            "The snippet was still running after {} seconds and was stopped.\n\nThis usually means an infinite loop, an unresolved promise, or a long-running task.",
                            runner.inner.timeout.as_secs().max(1)
                        ),
                        duration_ms: Some(elapsed(started)),
                        location: None,
                    },
                );
                finish(app, runner, run_id, started);
                finished = true;
                tree.terminate(&mut child);
                break;
            }
            _ = idle_future => {
                tree.terminate(&mut child);
                break;
            }
            line = lines.next_line() => {
                match line {
                    Ok(Some(line)) => {
                        if let Some(message) = parse_message(&line) {
                            match message {
                                RunnerMessage::Console {
                                    level,
                                    text,
                                    timestamp,
                                    line,
                                    inspect,
                                } => {
                                    let chars = text.chars().count();
                                    with_budget(app, runner, run_id, &budget, chars, || {
                                        emit_event(
                                            app,
                                            runner,
                                            run_id,
                                            RunEvent::Console {
                                                run_id: run_id.to_string(),
                                                level,
                                                text,
                                                timestamp,
                                                line,
                                                inspect,
                                            },
                                        );
                                    });
                                }
                                RunnerMessage::Lab { record } => {
                                    let chars = record.to_string().len();
                                    with_budget(app, runner, run_id, &budget, chars, || {
                                        emit_event(
                                            app,
                                            runner,
                                            run_id,
                                            RunEvent::Lab {
                                                run_id: run_id.to_string(),
                                                record,
                                            },
                                        );
                                    });
                                }
                                RunnerMessage::Clear => {
                                    emit_event(
                                        app,
                                        runner,
                                        run_id,
                                        RunEvent::Clear {
                                            run_id: run_id.to_string(),
                                        },
                                    );
                                }
                                RunnerMessage::Dom { html } => {
                                    let chars = html.chars().count();
                                    with_budget(app, runner, run_id, &budget, chars, || {
                                        emit_event(
                                            app,
                                            runner,
                                            run_id,
                                            RunEvent::Dom {
                                                run_id: run_id.to_string(),
                                                html,
                                            },
                                        );
                                    });
                                }
                                RunnerMessage::Result {
                                    text,
                                    duration_ms,
                                    line,
                                    inspect,
                                } => {
                                    let chars = text.chars().count();
                                    with_budget(app, runner, run_id, &budget, chars, || {
                                        emit_event(
                                            app,
                                            runner,
                                            run_id,
                                            RunEvent::Result {
                                                run_id: run_id.to_string(),
                                                text,
                                                duration_ms,
                                                line,
                                                inspect,
                                            },
                                        );
                                    });
                                }
                                RunnerMessage::Timeline {
                                    line,
                                    status,
                                    duration_ms,
                                    text,
                                } => {
                                    let chars = text
                                        .as_deref()
                                        .map(|value| value.chars().count())
                                        .unwrap_or(0);
                                    with_budget(app, runner, run_id, &budget, chars, || {
                                        emit_event(
                                            app,
                                            runner,
                                            run_id,
                                            RunEvent::Timeline {
                                                run_id: run_id.to_string(),
                                                line,
                                                status,
                                                duration_ms,
                                                text,
                                            },
                                        );
                                    });
                                }
                                RunnerMessage::Error { title, text, duration_ms, location } => {
                                    emit_event(
                                        app,
                                        runner,
                                        run_id,
                                        RunEvent::Error {
                                            run_id: run_id.to_string(),
                                            title,
                                            text,
                                            duration_ms: Some(duration_ms),
                                            location,
                                        },
                                    );
                                }
                                RunnerMessage::Finished => {
                                    if !finished {
                                        finish(app, runner, run_id, started);
                                        finished = true;
                                    }
                                    idle_deadline = Some(Instant::now() + IDLE_KILL);
                                }
                            }
                        }
                    }
                    Ok(None) => break,
                    Err(_) => break,
                }
            }
        }
    }

    let status = child.wait().await;
    if !finished && !aborted {
        let code = status.ok().and_then(|status| status.code());
        emit_event(
            app,
            runner,
            run_id,
            RunEvent::Error {
                run_id: run_id.to_string(),
                title: "Runner stopped".to_string(),
                text: format!(
                    "The code runner exited unexpectedly{} before the snippet finished.",
                    code.map(|code| format!(" with code {code}"))
                        .unwrap_or_default()
                ),
                duration_ms: Some(elapsed(started)),
                location: None,
            },
        );
        finish(app, runner, run_id, started);
    }
}

enum RunnerMessage {
    Console {
        level: LogLevel,
        text: String,
        timestamp: u64,
        line: Option<u32>,
        inspect: Option<Value>,
    },
    Clear,
    Dom {
        html: String,
    },
    Result {
        text: String,
        duration_ms: u64,
        line: Option<u32>,
        inspect: Option<Value>,
    },
    Lab {
        record: Value,
    },
    Timeline {
        line: Option<u32>,
        status: String,
        duration_ms: u64,
        text: Option<String>,
    },
    Error {
        title: String,
        text: String,
        duration_ms: u64,
        location: Option<RunLocation>,
    },
    Finished,
}

fn parse_message(line: &str) -> Option<RunnerMessage> {
    let value = serde_json::from_str::<Value>(line).ok()?;
    let kind = value.get("type")?.as_str()?;
    match kind {
        "console" => {
            let level = match value.get("level").and_then(Value::as_str)? {
                "log" => LogLevel::Log,
                "info" => LogLevel::Info,
                "warn" => LogLevel::Warn,
                "error" => LogLevel::Error,
                "debug" => LogLevel::Debug,
                "trace" => LogLevel::Trace,
                _ => return None,
            };
            Some(RunnerMessage::Console {
                level,
                text: text_value(value.get("text")),
                timestamp: value
                    .get("timestamp")
                    .and_then(Value::as_u64)
                    .unwrap_or_else(now_ms),
                line: value
                    .get("line")
                    .and_then(Value::as_u64)
                    .and_then(|value| u32::try_from(value).ok()),
                inspect: value
                    .get("inspect")
                    .filter(|entry| !entry.is_null())
                    .cloned(),
            })
        }
        "clear" => Some(RunnerMessage::Clear),
        "dom" => Some(RunnerMessage::Dom {
            html: text_value(value.get("html")),
        }),
        "lab" => value
            .get("record")
            .filter(|entry| entry.is_object())
            .cloned()
            .map(|record| RunnerMessage::Lab { record }),
        "result" => Some(RunnerMessage::Result {
            text: text_value(value.get("text")),
            duration_ms: value.get("durationMs").and_then(Value::as_u64).unwrap_or(0),
            line: value
                .get("line")
                .and_then(Value::as_u64)
                .and_then(|value| u32::try_from(value).ok()),
            inspect: value
                .get("inspect")
                .filter(|entry| !entry.is_null())
                .cloned(),
        }),
        "timeline" => Some(RunnerMessage::Timeline {
            line: value
                .get("line")
                .and_then(Value::as_u64)
                .and_then(|value| u32::try_from(value).ok()),
            status: value
                .get("status")
                .and_then(Value::as_str)
                .unwrap_or("ok")
                .to_string(),
            duration_ms: value.get("durationMs").and_then(Value::as_u64).unwrap_or(0),
            text: value
                .get("text")
                .and_then(Value::as_str)
                .filter(|text| !text.is_empty())
                .map(str::to_string),
        }),
        "error" => Some(RunnerMessage::Error {
            title: value
                .get("title")
                .and_then(Value::as_str)
                .unwrap_or("Runtime error")
                .to_string(),
            text: text_value(value.get("text")),
            duration_ms: value.get("durationMs").and_then(Value::as_u64).unwrap_or(0),
            location: parse_location(value.get("location")),
        }),
        "finished" => Some(RunnerMessage::Finished),
        _ => None,
    }
}

fn text_value(value: Option<&Value>) -> String {
    value.and_then(Value::as_str).unwrap_or("").to_string()
}

fn parse_location(value: Option<&Value>) -> Option<RunLocation> {
    let value = value?;
    let line = value.get("line")?.as_u64()?;
    let column = value.get("column")?.as_u64()?;
    let length = value.get("length").and_then(Value::as_u64).unwrap_or(1);
    Some(RunLocation {
        line: u32::try_from(line).ok()?,
        column: u32::try_from(column).ok()?,
        length: u32::try_from(length).ok()?,
    })
}

fn sanitize_env(env: Option<&std::collections::HashMap<String, String>>) -> Vec<(String, String)> {
    let mut result = Vec::new();
    let Some(env) = env else {
        return result;
    };
    let pattern = regex::Regex::new(r"^[A-Za-z_][A-Za-z0-9_]*$").ok();
    for (key, value) in env {
        if result.len() >= 100 {
            break;
        }
        if let Some(pattern) = &pattern {
            if !pattern.is_match(key) {
                continue;
            }
        }
        let upper = key.to_ascii_uppercase();
        if upper.starts_with("JSSANDBOX_") || BLOCKED_ENV.contains(&upper.as_str()) {
            continue;
        }
        if value.chars().count() > 16_384 {
            continue;
        }
        result.push((key.clone(), value.clone()));
    }
    result
}

fn emit_truncation_event(app: &AppHandle, runner: &RunnerState, run_id: &str) {
    emit_event(
        app,
        runner,
        run_id,
        RunEvent::Console {
            run_id: run_id.to_string(),
            level: LogLevel::Warn,
            text: TRUNCATION_NOTICE.to_string(),
            timestamp: now_ms(),
            line: None,
            inspect: None,
        },
    );
}

fn with_budget(
    app: &AppHandle,
    runner: &RunnerState,
    run_id: &str,
    budget: &Arc<Mutex<OutputBudgetState>>,
    chars: usize,
    emit: impl FnOnce(),
) {
    match reserve_output(budget, chars) {
        BudgetDecision::Allow => emit(),
        BudgetDecision::Truncate => emit_truncation_event(app, runner, run_id),
        BudgetDecision::Drop => {}
    }
}

fn emit_stream_text(
    app: &AppHandle,
    runner: &RunnerState,
    run_id: &str,
    level: LogLevel,
    budget: &Arc<Mutex<OutputBudgetState>>,
    text: String,
) {
    if text.trim().is_empty() {
        return;
    }
    let chars = text.chars().count();
    let clipped = if chars > MAX_OUTPUT {
        let head: String = text.chars().take(MAX_OUTPUT).collect();
        format!("{}\n… ({} more characters)", head, chars - MAX_OUTPUT)
    } else {
        text
    };
    with_budget(app, runner, run_id, budget, clipped.chars().count(), || {
        emit_event(
            app,
            runner,
            run_id,
            RunEvent::Console {
                run_id: run_id.to_string(),
                level,
                text: clipped,
                timestamp: now_ms(),
                line: None,
                inspect: None,
            },
        );
    });
}

fn stream_child<R>(
    app: AppHandle,
    runner: RunnerState,
    run_id: String,
    mut stream: R,
    level: LogLevel,
    budget: Arc<Mutex<OutputBudgetState>>,
) where
    R: AsyncRead + Unpin + Send + 'static,
{
    tauri::async_runtime::spawn(async move {
        let mut buffer = [0u8; 8192];
        let mut pending = Vec::new();
        loop {
            match stream.read(&mut buffer).await {
                Ok(0) => {
                    if !pending.is_empty() {
                        let tail = String::from_utf8_lossy(&pending).to_string();
                        pending.clear();
                        emit_stream_text(&app, &runner, &run_id, level, &budget, tail);
                    }
                    break;
                }
                Ok(count) => {
                    let text = decode_stream_chunk(&mut pending, &buffer[..count]);
                    if text.is_empty() {
                        continue;
                    }
                    emit_stream_text(&app, &runner, &run_id, level, &budget, text);
                }
                Err(_) => break,
            }
        }
    });
}

fn emit_event(app: &AppHandle, runner: &RunnerState, run_id: &str, event: RunEvent) {
    if runner.is_current(run_id) {
        let _ = app.emit("run:event", event);
    }
}

fn emit_error(
    app: &AppHandle,
    runner: &RunnerState,
    run_id: &str,
    title: &str,
    text: &str,
    started: Instant,
    location: Option<RunLocation>,
) {
    emit_event(
        app,
        runner,
        run_id,
        RunEvent::Error {
            run_id: run_id.to_string(),
            title: title.to_string(),
            text: text.to_string(),
            duration_ms: Some(elapsed(started)),
            location,
        },
    );
}

fn finish(app: &AppHandle, runner: &RunnerState, run_id: &str, started: Instant) {
    emit_event(
        app,
        runner,
        run_id,
        RunEvent::Done {
            run_id: run_id.to_string(),
            duration_ms: elapsed(started),
        },
    );
}

fn elapsed(started: Instant) -> u64 {
    started.elapsed().as_millis() as u64
}

#[cfg(test)]
mod tests {
    use super::{
        decode_stream_chunk, reserve_output, sanitize_env, BudgetDecision, OutputBudgetState,
        BLOCKED_ENV, MAX_RUN_EVENTS,
    };
    use std::collections::HashMap;
    use std::sync::{Arc, Mutex};

    #[test]
    fn decodes_stream_chunks_without_splitting_utf8_characters() {
        let text = "héllo 😀 world";
        let bytes = text.as_bytes();
        let mut pending = Vec::new();
        let mut decoded = String::new();
        for chunk in bytes.chunks(2) {
            decoded.push_str(&decode_stream_chunk(&mut pending, chunk));
        }
        assert!(pending.is_empty());
        assert_eq!(decoded, text);
    }

    #[test]
    fn enforces_run_output_budget_with_single_truncation_notice() {
        let budget = Arc::new(Mutex::new(OutputBudgetState::default()));
        for _ in 0..MAX_RUN_EVENTS {
            assert!(matches!(reserve_output(&budget, 1), BudgetDecision::Allow));
        }
        assert!(matches!(
            reserve_output(&budget, 1),
            BudgetDecision::Truncate
        ));
        assert!(matches!(reserve_output(&budget, 1), BudgetDecision::Drop));
    }

    #[test]
    fn sanitizes_environment_variables() {
        assert!(sanitize_env(None).is_empty());

        let mut env = HashMap::new();
        env.insert("VALID_KEY".to_string(), "value".to_string());
        env.insert("1INVALID".to_string(), "x".to_string());
        env.insert("BAD-KEY".to_string(), "x".to_string());
        env.insert("NODE_OPTIONS".to_string(), "--eval=1".to_string());
        env.insert("node_options".to_string(), "--eval=1".to_string());
        env.insert("NODE_PATH".to_string(), "/tmp".to_string());
        env.insert("LD_PRELOAD".to_string(), "/tmp/lib.so".to_string());
        env.insert(
            "dyld_insert_libraries".to_string(),
            "/tmp/lib.dylib".to_string(),
        );
        env.insert("SSL_CERT_FILE".to_string(), "/tmp/ca.pem".to_string());
        env.insert("JSSANDBOX_TOKEN".to_string(), "secret".to_string());
        env.insert("jssandbox_token".to_string(), "secret".to_string());
        env.insert("LONG_VALUE".to_string(), "x".repeat(16_385));
        env.insert("EDGE_VALUE".to_string(), "y".repeat(16_384));

        let result = sanitize_env(Some(&env));
        let map = result
            .into_iter()
            .map(|(key, value)| (key.to_ascii_uppercase(), value))
            .collect::<HashMap<_, _>>();
        assert_eq!(map.get("VALID_KEY").map(String::as_str), Some("value"));
        assert_eq!(
            map.get("EDGE_VALUE").map(|value| value.chars().count()),
            Some(16_384)
        );
        assert!(!map.contains_key("1INVALID"));
        assert!(!map.contains_key("BAD-KEY"));
        assert!(!map.contains_key("LONG_VALUE"));
        for blocked in BLOCKED_ENV {
            assert!(!map.contains_key(*blocked));
        }
        assert!(!map.contains_key("NODE_PATH"));
        assert!(!map.contains_key("SSL_CERT_FILE"));
    }

    #[test]
    fn caps_sanitized_environment_count() {
        let env = (0..150)
            .map(|index| (format!("VAR_{index}"), "ok".to_string()))
            .collect::<HashMap<_, _>>();
        let result = sanitize_env(Some(&env));
        assert_eq!(result.len(), 100);
        assert!(result
            .iter()
            .all(|(key, value)| key.starts_with("VAR_") && value == "ok"));
    }
}
