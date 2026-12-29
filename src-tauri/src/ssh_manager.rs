use crate::config_store::expand_tilde_path;
use crate::models::{
    now_iso, EnvRuntimeState, ForwardType, LogEntry, SshEnvironment, SshProject, TunnelRule,
    TunnelStatus,
};
use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

const MAX_LOGS_PER_ENV: usize = 300;
const REMOTE_ONLY_READY_DELAY_MS: u64 = 1800;

struct RunningProcess {
    run_id: u64,
    project_id: String,
    env_id: String,
    child: Arc<Mutex<Child>>,
    pid: u32,
    command_preview: String,
    stopping: Arc<AtomicBool>,
}

#[derive(Default)]
struct ManagerInner {
    processes: HashMap<String, RunningProcess>,
    states: HashMap<String, EnvRuntimeState>,
    logs: HashMap<String, VecDeque<LogEntry>>,
}

#[derive(Clone, Default)]
pub struct SshManager {
    inner: Arc<Mutex<ManagerInner>>,
    next_run_id: Arc<AtomicU64>,
}

impl SshManager {
    pub fn new() -> Self {
        Self::default()
    }

    fn lock_inner(&self) -> MutexGuard<'_, ManagerInner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn allocate_run_id(&self) -> u64 {
        self.next_run_id.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn build_ssh_args(env: &SshEnvironment, expand_paths: bool) -> Result<Vec<String>, String> {
        let host = env.connection.host.trim();
        if host.is_empty() {
            return Err("SSH 主机地址不能为空".to_string());
        }

        let enabled_tunnels: Vec<_> = env.tunnels.iter().filter(|t| t.enabled).collect();
        if enabled_tunnels.is_empty() {
            return Err("请至少启用一条端口转发规则".to_string());
        }

        let mut args: Vec<String> = vec![
            "-N".to_string(),
            "-o".to_string(),
            "ExitOnForwardFailure=yes".to_string(),
            "-o".to_string(),
            "BatchMode=yes".to_string(),
            "-o".to_string(),
            "ConnectTimeout=10".to_string(),
            "-o".to_string(),
            format!(
                "ServerAliveInterval={}",
                env.connection.server_alive_interval.max(5)
            ),
            "-o".to_string(),
            format!(
                "ServerAliveCountMax={}",
                env.connection.server_alive_count_max.max(1)
            ),
        ];

        let strict = env.connection.strict_host_key_checking.trim();
        if !strict.is_empty() {
            args.push("-o".to_string());
            args.push(format!("StrictHostKeyChecking={strict}"));
        }

        if env.connection.port != 0 && env.connection.port != 22 {
            args.push("-p".to_string());
            args.push(env.connection.port.to_string());
        }

        let username = env.connection.username.trim();
        if !username.is_empty() {
            args.push("-l".to_string());
            args.push(username.to_string());
        }

        let identity = env.connection.identity_file.trim();
        if !identity.is_empty() {
            args.push("-i".to_string());
            if expand_paths {
                args.push(expand_tilde_path(identity));
            } else {
                args.push(identity.to_string());
            }
        }

        let proxy_jump = env.connection.proxy_jump.trim();
        if !proxy_jump.is_empty() {
            args.push("-J".to_string());
            args.push(proxy_jump.to_string());
        }

        for rule in enabled_tunnels {
            let bind = if rule.local_bind.trim().is_empty() {
                "127.0.0.1"
            } else {
                rule.local_bind.trim()
            };
            match rule.forward_type {
                ForwardType::Local => {
                    let remote_host = if rule.remote_host.trim().is_empty() {
                        "127.0.0.1"
                    } else {
                        rule.remote_host.trim()
                    };
                    args.push("-L".to_string());
                    args.push(format!(
                        "{bind}:{}:{remote_host}:{}",
                        rule.local_port, rule.remote_port
                    ));
                }
                ForwardType::Remote => {
                    let remote_host = if rule.remote_host.trim().is_empty() {
                        "127.0.0.1"
                    } else {
                        rule.remote_host.trim()
                    };
                    args.push("-R".to_string());
                    args.push(format!(
                        "{bind}:{}:{remote_host}:{}",
                        rule.local_port, rule.remote_port
                    ));
                }
                ForwardType::Dynamic => {
                    args.push("-D".to_string());
                    args.push(format!("{bind}:{}", rule.local_port));
                }
            }
        }

        for extra in &env.connection.extra_args {
            let cleaned = extra.trim();
            if !cleaned.is_empty() {
                args.push(cleaned.to_string());
            }
        }

        args.push(host.to_string());
        Ok(args)
    }

    pub fn format_ssh_command(env: &SshEnvironment) -> String {
        match Self::build_ssh_args(env, false) {
            Ok(args) => {
                let formatted = args
                    .into_iter()
                    .map(|a| {
                        if a.contains(' ') || a.contains('\t') {
                            let escaped = a.replace('"', "\\\"");
                            format!("\"{escaped}\"")
                        } else {
                            a
                        }
                    })
                    .collect::<Vec<_>>()
                    .join(" ");
                format!("ssh {formatted}")
            }
            Err(e) => format!("# {e}"),
        }
    }

    pub fn get_all_states(&self) -> Vec<EnvRuntimeState> {
        let inner = self.lock_inner();
        inner.states.values().cloned().collect()
    }

    pub fn get_logs(&self, env_id: &str) -> Vec<LogEntry> {
        let inner = self.lock_inner();
        inner
            .logs
            .get(env_id)
            .map(|q| q.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn clear_logs(&self, env_id: &str) {
        let mut inner = self.lock_inner();
        if let Some(q) = inner.logs.get_mut(env_id) {
            q.clear();
        }
    }

    fn append_log(&self, app: &AppHandle, env_id: &str, level: &str, message: impl Into<String>) {
        let entry = LogEntry {
            timestamp: now_iso(),
            env_id: env_id.to_string(),
            level: level.to_string(),
            message: message.into(),
        };
        {
            let mut inner = self.lock_inner();
            let buf = inner
                .logs
                .entry(env_id.to_string())
                .or_insert_with(VecDeque::new);
            if buf.len() >= MAX_LOGS_PER_ENV {
                buf.pop_front();
            }
            buf.push_back(entry.clone());
        }
        let _ = app.emit("ssh-log", &entry);
    }

    fn emit_state(&self, app: &AppHandle, state: &EnvRuntimeState) {
        let _ = app.emit("ssh-state-changed", state);
        crate::tray::refresh_tray(app);
    }

    fn local_listen_addrs(tunnels: &[TunnelRule]) -> Vec<(String, u16, String)> {
        tunnels
            .iter()
            .filter(|t| {
                t.enabled && matches!(t.forward_type, ForwardType::Local | ForwardType::Dynamic)
            })
            .map(|t| {
                let bind = if t.local_bind.trim().is_empty() {
                    "127.0.0.1"
                } else {
                    t.local_bind.trim()
                };
                (bind.to_string(), t.local_port, t.name.clone())
            })
            .collect()
    }

    /// Check if local ports needed by this environment are already bound.
    fn check_local_ports_available(env: &SshEnvironment) -> Result<(), String> {
        let mut seen = Vec::new();
        for (bind, port, name) in Self::local_listen_addrs(&env.tunnels) {
            if seen.contains(&(bind.clone(), port)) {
                return Err(format!("规则配置中存在重复的本地端口 {bind}:{port}"));
            }
            seen.push((bind.clone(), port));

            let addr = format!("{bind}:{port}");
            if TcpListener::bind(&addr).is_err() {
                return Err(format!("本地端口 {addr} ({name}) 已被其他进程占用"));
            }
        }
        Ok(())
    }

    pub fn start_environment(
        &self,
        app: &AppHandle,
        project: &SshProject,
        env: &SshEnvironment,
    ) -> Result<EnvRuntimeState, String> {
        let env_id = env.id.clone();
        let project_id = project.id.clone();

        // Already running?
        {
            let inner = self.lock_inner();
            if inner.processes.contains_key(&env_id) {
                if let Some(state) = inner.states.get(&env_id) {
                    return Ok(state.clone());
                }
            }
        }

        // If exclusive mode is enabled on the project, stop other active envs in the same project first.
        if project.exclusive_env_mode {
            let other_active_ids: Vec<String> = {
                let inner = self.lock_inner();
                inner
                    .processes
                    .values()
                    .filter(|p| p.project_id == project_id && p.env_id != env_id)
                    .map(|p| p.env_id.clone())
                    .collect()
            };

            for other_id in other_active_ids {
                self.append_log(
                    app,
                    &env_id,
                    "info",
                    format!("互斥模式：正在自动停止同项目下其他活跃环境 ({other_id})..."),
                );
                let _ = self.stop_environment(app, &other_id);
            }
        }

        let args = Self::build_ssh_args(env, true)?;
        let command_preview = Self::format_ssh_command(env);

        // Wait briefly if ports are still releasing after an immediate switch
        let mut port_check_err = None;
        for _ in 0..10 {
            match Self::check_local_ports_available(env) {
                Ok(()) => {
                    port_check_err = None;
                    break;
                }
                Err(e) => {
                    port_check_err = Some(e);
                    thread::sleep(Duration::from_millis(120));
                }
            }
        }
        if let Some(err) = port_check_err {
            let err_state = EnvRuntimeState {
                project_id,
                env_id: env_id.clone(),
                status: TunnelStatus::Error,
                pid: None,
                started_at: None,
                last_error: Some(err.clone()),
                command_preview,
                active_ports: Vec::new(),
            };
            {
                let mut inner = self.lock_inner();
                inner.states.insert(env_id.clone(), err_state.clone());
            }
            self.append_log(app, &env_id, "error", &err);
            self.emit_state(app, &err_state);
            return Err(err);
        }

        let local_addrs = Self::local_listen_addrs(&env.tunnels);
        let active_ports: Vec<u16> = local_addrs.iter().map(|(_, port, _)| *port).collect();

        self.append_log(app, &env_id, "info", format!("启动命令: {command_preview}"));

        let mut cmd = Command::new("ssh");
        cmd.args(&args)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        #[cfg(target_os = "windows")]
        {
            const CREATE_NO_WINDOW: u32 = 0x08000000;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }

        let mut child = cmd.spawn().map_err(|e| {
            let msg = format!("拉起 ssh 进程失败: {e}");
            self.append_log(app, &env_id, "error", &msg);
            msg
        })?;

        let run_id = self.allocate_run_id();
        let pid = child.id();
        let started_at = now_iso();
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let child_arc = Arc::new(Mutex::new(child));
        let stopping_flag = Arc::new(AtomicBool::new(false));

        let starting_state = EnvRuntimeState {
            project_id: project_id.clone(),
            env_id: env_id.clone(),
            status: TunnelStatus::Starting,
            pid: Some(pid),
            started_at: Some(started_at.clone()),
            last_error: None,
            command_preview: command_preview.clone(),
            active_ports: active_ports.clone(),
        };

        {
            let mut inner = self.lock_inner();
            inner.processes.insert(
                env_id.clone(),
                RunningProcess {
                    run_id,
                    project_id: project_id.clone(),
                    env_id: env_id.clone(),
                    child: child_arc.clone(),
                    pid,
                    command_preview: command_preview.clone(),
                    stopping: stopping_flag.clone(),
                },
            );
            inner.states.insert(env_id.clone(), starting_state.clone());
        }
        self.emit_state(app, &starting_state);

        // Stream stdout
        if let Some(out) = stdout {
            let manager = self.clone();
            let app_clone = app.clone();
            let env_id_clone = env_id.clone();
            thread::spawn(move || {
                let reader = BufReader::new(out);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() {
                        manager.append_log(&app_clone, &env_id_clone, "ssh", trimmed);
                    }
                }
            });
        }

        // Capture last stderr line for helpful error reporting
        let last_stderr = Arc::new(Mutex::new(Option::<String>::None));
        if let Some(err_stream) = stderr {
            let manager = self.clone();
            let app_clone = app.clone();
            let env_id_clone = env_id.clone();
            let last_stderr_clone = last_stderr.clone();
            thread::spawn(move || {
                let reader = BufReader::new(err_stream);
                for line in reader.lines().map_while(Result::ok) {
                    let trimmed = line.trim();
                    if !trimmed.is_empty() {
                        *last_stderr_clone
                            .lock()
                            .unwrap_or_else(|e| e.into_inner()) = Some(trimmed.to_string());
                        manager.append_log(&app_clone, &env_id_clone, "warn", trimmed);
                    }
                }
            });
        }

        // Watcher thread: transitions Starting -> Running once ALL local ports bind (or delay for remote-only),
        // and updates state when the SSH process terminates without racing against stop_environment / restarts.
        let manager = self.clone();
        let app_clone = app.clone();
        let env_id_clone = env_id.clone();
        let project_id_clone = project_id.clone();
        let preview_clone = command_preview.clone();
        let ports_clone = active_ports.clone();
        let local_addrs_clone = local_addrs;

        thread::spawn(move || {
            let start_instant = Instant::now();
            let mut promoted_to_running = false;

            loop {
                let exit_status = {
                    let mut guard = child_arc.lock().unwrap_or_else(|e| e.into_inner());
                    guard.try_wait()
                };

                match exit_status {
                    Ok(Some(status)) => {
                        let was_stopping = stopping_flag.load(Ordering::SeqCst);

                        // Brief delay so stderr reader finishes capturing the last line
                        if !was_stopping {
                            thread::sleep(Duration::from_millis(80));
                        }
                        let err_msg = last_stderr
                            .lock()
                            .unwrap_or_else(|e| e.into_inner())
                            .clone();

                        // Only apply final state if this watcher still owns the current run_id
                        let mut should_emit = false;
                        let final_state = if was_stopping || status.success() {
                            EnvRuntimeState {
                                project_id: project_id_clone.clone(),
                                env_id: env_id_clone.clone(),
                                status: TunnelStatus::Stopped,
                                pid: None,
                                started_at: None,
                                last_error: None,
                                command_preview: preview_clone.clone(),
                                active_ports: Vec::new(),
                            }
                        } else {
                            let detail = err_msg.unwrap_or_else(|| {
                                format!("SSH 进程异常退出 (exit code: {:?})", status.code())
                            });
                            EnvRuntimeState {
                                project_id: project_id_clone.clone(),
                                env_id: env_id_clone.clone(),
                                status: TunnelStatus::Error,
                                pid: None,
                                started_at: None,
                                last_error: Some(detail),
                                command_preview: preview_clone.clone(),
                                active_ports: Vec::new(),
                            }
                        };

                        {
                            let mut inner = manager.lock_inner();
                            let still_current = inner
                                .processes
                                .get(&env_id_clone)
                                .map(|p| p.run_id == run_id)
                                .unwrap_or(false);
                            if still_current {
                                inner.processes.remove(&env_id_clone);
                                inner
                                    .states
                                    .insert(env_id_clone.clone(), final_state.clone());
                                should_emit = true;
                            }
                        }

                        if should_emit {
                            if final_state.status == TunnelStatus::Error {
                                if let Some(err) = &final_state.last_error {
                                    manager.append_log(&app_clone, &env_id_clone, "error", err);
                                }
                            } else {
                                manager.append_log(
                                    &app_clone,
                                    &env_id_clone,
                                    "info",
                                    format!("SSH 隧道已停止 (PID {pid})"),
                                );
                            }
                            manager.emit_state(&app_clone, &final_state);
                        }
                        break;
                    }
                    Ok(None) => {
                        if !promoted_to_running && !stopping_flag.load(Ordering::SeqCst) {
                            let ready = if local_addrs_clone.is_empty() {
                                // Remote-only (-R) rules cannot be probed locally; wait briefly for handshake
                                start_instant.elapsed()
                                    >= Duration::from_millis(REMOTE_ONLY_READY_DELAY_MS)
                            } else {
                                // Require ALL enabled local/dynamic forward ports to be actively bound
                                local_addrs_clone.iter().all(|(bind, port, _)| {
                                    TcpListener::bind(format!("{bind}:{port}")).is_err()
                                })
                            };

                            if ready {
                                promoted_to_running = true;
                                let running_state = EnvRuntimeState {
                                    project_id: project_id_clone.clone(),
                                    env_id: env_id_clone.clone(),
                                    status: TunnelStatus::Running,
                                    pid: Some(pid),
                                    started_at: Some(started_at.clone()),
                                    last_error: None,
                                    command_preview: preview_clone.clone(),
                                    active_ports: ports_clone.clone(),
                                };
                                let updated = {
                                    let mut inner = manager.lock_inner();
                                    let still_current = inner
                                        .processes
                                        .get(&env_id_clone)
                                        .map(|p| p.run_id == run_id)
                                        .unwrap_or(false);
                                    if still_current && !stopping_flag.load(Ordering::SeqCst) {
                                        inner
                                            .states
                                            .insert(env_id_clone.clone(), running_state.clone());
                                        true
                                    } else {
                                        false
                                    }
                                };
                                if updated {
                                    manager.append_log(
                                        &app_clone,
                                        &env_id_clone,
                                        "info",
                                        format!("SSH 隧道已建立 (PID {pid})"),
                                    );
                                    manager.emit_state(&app_clone, &running_state);
                                }
                            }
                        }
                        thread::sleep(Duration::from_millis(160));
                    }
                    Err(e) => {
                        manager.append_log(
                            &app_clone,
                            &env_id_clone,
                            "error",
                            format!("监控 SSH 进程出错: {e}"),
                        );
                        break;
                    }
                }
            }
        });

        Ok(starting_state)
    }

    pub fn stop_environment(&self, app: &AppHandle, env_id: &str) -> Result<EnvRuntimeState, String> {
        let proc_info = {
            let inner = self.lock_inner();
            inner.processes.get(env_id).map(|proc| {
                proc.stopping.store(true, Ordering::SeqCst);
                (
                    proc.run_id,
                    proc.project_id.clone(),
                    proc.child.clone(),
                    proc.pid,
                    proc.command_preview.clone(),
                )
            })
        };

        if let Some((run_id, project_id, child_arc, pid, command_preview)) = proc_info {
            self.append_log(
                app,
                env_id,
                "info",
                format!("正在停止 SSH 隧道 (PID {pid})..."),
            );
            {
                let mut child = child_arc.lock().unwrap_or_else(|e| e.into_inner());
                let _ = child.kill();
            }

            // Wait up to 1.5s for clean termination so local ports are freed before switching
            for _ in 0..15 {
                let exited = {
                    let mut child = child_arc.lock().unwrap_or_else(|e| e.into_inner());
                    matches!(child.try_wait(), Ok(Some(_)))
                };
                if exited {
                    break;
                }
                thread::sleep(Duration::from_millis(100));
            }

            let stopped_state = EnvRuntimeState {
                project_id,
                env_id: env_id.to_string(),
                status: TunnelStatus::Stopped,
                pid: None,
                started_at: None,
                last_error: None,
                command_preview,
                active_ports: Vec::new(),
            };
            {
                let mut inner = self.lock_inner();
                let same_run = inner
                    .processes
                    .get(env_id)
                    .map(|p| p.run_id == run_id)
                    .unwrap_or(false);
                if same_run {
                    inner.processes.remove(env_id);
                    inner.states.insert(env_id.to_string(), stopped_state.clone());
                }
            }
            self.append_log(app, env_id, "info", format!("SSH 隧道已停止 (PID {pid})"));
            self.emit_state(app, &stopped_state);
            return Ok(stopped_state);
        }

        // Not running; normalize state to Stopped
        let stopped_state = {
            let mut inner = self.lock_inner();
            let existing = inner.states.get(env_id).cloned();
            let state = EnvRuntimeState {
                project_id: existing
                    .as_ref()
                    .map(|s| s.project_id.clone())
                    .unwrap_or_default(),
                env_id: env_id.to_string(),
                status: TunnelStatus::Stopped,
                pid: None,
                started_at: None,
                last_error: None,
                command_preview: existing
                    .as_ref()
                    .map(|s| s.command_preview.clone())
                    .unwrap_or_default(),
                active_ports: Vec::new(),
            };
            inner.states.insert(env_id.to_string(), state.clone());
            state
        };
        self.emit_state(app, &stopped_state);
        Ok(stopped_state)
    }

    pub fn stop_project_environments(
        &self,
        app: &AppHandle,
        project_id: &str,
    ) -> Result<usize, String> {
        let env_ids: Vec<String> = {
            let inner = self.lock_inner();
            inner
                .processes
                .values()
                .filter(|p| p.project_id == project_id)
                .map(|p| p.env_id.clone())
                .collect()
        };
        let count = env_ids.len();
        for env_id in env_ids {
            let _ = self.stop_environment(app, &env_id);
        }
        Ok(count)
    }

    pub fn stop_all_sync(&self) {
        let procs: Vec<Arc<Mutex<Child>>> = {
            let inner = self.lock_inner();
            for p in inner.processes.values() {
                p.stopping.store(true, Ordering::SeqCst);
            }
            inner.processes.values().map(|p| p.child.clone()).collect()
        };
        for child_arc in procs {
            let mut child = child_arc.lock().unwrap_or_else(|e| e.into_inner());
            let _ = child.kill();
            let _ = child.wait();
        }
        let mut inner = self.lock_inner();
        inner.processes.clear();
        for state in inner.states.values_mut() {
            state.status = TunnelStatus::Stopped;
            state.pid = None;
            state.started_at = None;
            state.last_error = None;
            state.active_ports.clear();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{SshConnectionConfig, TunnelRule};

    #[test]
    fn builds_ssh_args_for_local_remote_and_dynamic_forwards() {
        let env = SshEnvironment {
            id: "env-1".into(),
            name: "dev".into(),
            tag: "dev".into(),
            description: String::new(),
            connection: SshConnectionConfig {
                host: "bastion.internal".into(),
                port: 2222,
                username: "ops".into(),
                identity_file: "~/.ssh/id_ed25519".into(),
                proxy_jump: "jump@gw:22".into(),
                server_alive_interval: 30,
                server_alive_count_max: 3,
                strict_host_key_checking: "accept-new".into(),
                extra_args: vec!["-C".into(), "-o".into(), "Compression=yes".into()],
            },
            tunnels: vec![
                TunnelRule {
                    id: "r1".into(),
                    name: "MySQL".into(),
                    enabled: true,
                    forward_type: ForwardType::Local,
                    local_bind: "127.0.0.1".into(),
                    local_port: 13306,
                    remote_host: "10.0.1.5".into(),
                    remote_port: 3306,
                },
                TunnelRule {
                    id: "r2".into(),
                    name: "Disabled".into(),
                    enabled: false,
                    forward_type: ForwardType::Local,
                    local_bind: "127.0.0.1".into(),
                    local_port: 16379,
                    remote_host: "10.0.1.6".into(),
                    remote_port: 6379,
                },
                TunnelRule {
                    id: "r3".into(),
                    name: "Socks".into(),
                    enabled: true,
                    forward_type: ForwardType::Dynamic,
                    local_bind: "127.0.0.1".into(),
                    local_port: 10808,
                    remote_host: String::new(),
                    remote_port: 0,
                },
                TunnelRule {
                    id: "r4".into(),
                    name: "Callback".into(),
                    enabled: true,
                    forward_type: ForwardType::Remote,
                    local_bind: "127.0.0.1".into(),
                    local_port: 9000,
                    remote_host: "127.0.0.1".into(),
                    remote_port: 3000,
                },
            ],
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        let args = SshManager::build_ssh_args(&env, false).expect("valid args");
        assert!(args.contains(&"-N".to_string()));
        assert!(args.contains(&"127.0.0.1:13306:10.0.1.5:3306".to_string()));
        assert!(!args.contains(&"127.0.0.1:16379:10.0.1.6:6379".to_string()));
        assert!(args.contains(&"127.0.0.1:10808".to_string()));
        assert!(args.contains(&"-R".to_string()));
        assert!(args.contains(&"127.0.0.1:9000:127.0.0.1:3000".to_string()));
        assert!(args.contains(&"-J".to_string()));
        assert!(args.contains(&"-C".to_string()));
        assert_eq!(args.last().map(String::as_str), Some("bastion.internal"));
    }

    #[test]
    fn formats_quoted_args_cleanly() {
        let env = SshEnvironment {
            id: "env-2".into(),
            name: "test".into(),
            tag: "test".into(),
            description: String::new(),
            connection: SshConnectionConfig {
                host: "example.com".into(),
                port: 22,
                username: String::new(),
                identity_file: String::new(),
                proxy_jump: String::new(),
                server_alive_interval: 30,
                server_alive_count_max: 3,
                strict_host_key_checking: "accept-new".into(),
                extra_args: vec!["-o".into(), "ProxyCommand ssh -W %h:%p bastion".into()],
            },
            tunnels: vec![TunnelRule {
                id: "r1".into(),
                name: "Web".into(),
                enabled: true,
                forward_type: ForwardType::Local,
                local_bind: "127.0.0.1".into(),
                local_port: 8080,
                remote_host: "127.0.0.1".into(),
                remote_port: 80,
            }],
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        let preview = SshManager::format_ssh_command(&env);
        assert!(preview.contains("\"ProxyCommand ssh -W %h:%p bastion\""));
    }
}
