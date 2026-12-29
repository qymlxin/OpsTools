mod config_store;
mod db_tester;
mod machine_monitor;
mod models;
mod ssh_manager;
mod tray;

use config_store::{
    build_export_json, config_file_path, discover_local_ssh_keys, export_config_to_path,
    get_config_metadata, load_config, merge_or_replace_config, normalize_portable_path,
    parse_config_json, parse_system_ssh_config, save_config,
};
use db_tester::test_database_connection;
use machine_monitor::fetch_machine_metrics;
use models::{
    AppConfig, ConfigMetadata, DatabaseAsset, DbTestResult, ImportSummary, LogEntry,
    MachineMetricsSnapshot, MachineRuntimeState, ProjectBatchResult, SshConfigHostEntry,
    SshMachine,
};
use ssh_manager::SshManager;
use std::collections::HashSet;
use std::fs;
use std::process::Command;
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};
use tray::{
    hide_to_background, quit_application, refresh_tray, setup_tray, show_main_window, AppQuitFlag,
};

#[tauri::command]
fn get_app_config(app: AppHandle) -> Result<AppConfig, String> {
    load_config(&app)
}

#[tauri::command]
fn save_app_config(app: AppHandle, config: AppConfig) -> Result<AppConfig, String> {
    let saved = save_config(&app, &config)?;
    refresh_tray(&app);
    Ok(saved)
}

#[tauri::command]
fn get_config_info(app: AppHandle) -> Result<ConfigMetadata, String> {
    get_config_metadata(&app)
}

#[tauri::command]
fn get_export_json(app: AppHandle, mask_secrets: Option<bool>) -> Result<String, String> {
    let config = load_config(&app)?;
    build_export_json(&config, mask_secrets.unwrap_or(true))
}

#[tauri::command]
fn export_config_file(
    app: AppHandle,
    target_path: String,
    mask_secrets: Option<bool>,
) -> Result<String, String> {
    let config = load_config(&app)?;
    export_config_to_path(&config, &target_path, mask_secrets.unwrap_or(true))
}

#[tauri::command]
fn import_config_file(
    app: AppHandle,
    source_path: String,
    mode: String,
) -> Result<(AppConfig, ImportSummary), String> {
    let raw = fs::read_to_string(&source_path).map_err(|e| format!("读取导入文件失败: {e}"))?;
    let (incoming, _) = parse_config_json(&raw)?;
    let current = load_config(&app)?;
    let (next, summary) = merge_or_replace_config(&current, incoming, &mode);
    let saved = save_config(&app, &next)?;
    refresh_tray(&app);
    Ok((saved, summary))
}

#[tauri::command]
fn import_config_json(
    app: AppHandle,
    raw_json: String,
    mode: String,
) -> Result<(AppConfig, ImportSummary), String> {
    let (incoming, _) = parse_config_json(&raw_json)?;
    let current = load_config(&app)?;
    let (next, summary) = merge_or_replace_config(&current, incoming, &mode);
    let saved = save_config(&app, &next)?;
    refresh_tray(&app);
    Ok((saved, summary))
}

#[tauri::command]
fn reveal_config_file(app: AppHandle) -> Result<(), String> {
    let path = config_file_path(&app)?;
    if !path.exists() {
        let _ = load_config(&app)?;
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .args(["-R", &path.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("打开 Finder 失败: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .args([format!("/select,{}", path.to_string_lossy())])
            .spawn()
            .map_err(|e| format!("打开资源管理器失败: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if let Some(parent) = path.parent() {
            Command::new("xdg-open")
                .arg(parent)
                .spawn()
                .map_err(|e| format!("打开目录失败: {e}"))?;
        }
    }

    Ok(())
}

#[tauri::command]
fn normalize_path(path: String) -> String {
    normalize_portable_path(&path)
}

#[tauri::command]
fn list_system_ssh_hosts() -> Vec<SshConfigHostEntry> {
    parse_system_ssh_config()
}

#[tauri::command]
fn list_local_ssh_keys() -> Vec<String> {
    discover_local_ssh_keys()
}

#[tauri::command]
fn preview_ssh_command(machine: SshMachine, disabled_tunnel_ids: Option<Vec<String>>) -> String {
    SshManager::format_ssh_command(&machine, &disabled_tunnel_ids.unwrap_or_default())
}

#[tauri::command]
fn get_tunnel_states(manager: State<'_, SshManager>) -> Vec<MachineRuntimeState> {
    manager.get_all_states()
}

#[tauri::command]
fn get_tunnel_logs(manager: State<'_, SshManager>, machine_id: String) -> Vec<LogEntry> {
    manager.get_logs(&machine_id)
}

#[tauri::command]
fn clear_tunnel_logs(manager: State<'_, SshManager>, machine_id: String) {
    manager.clear_logs(&machine_id);
}

#[tauri::command]
fn start_ssh_machine(
    app: AppHandle,
    manager: State<'_, SshManager>,
    machine_id: String,
    disabled_tunnel_ids: Option<Vec<String>>,
) -> Result<MachineRuntimeState, String> {
    let config = load_config(&app)?;
    let machine = config
        .machines
        .iter()
        .find(|m| m.id == machine_id)
        .ok_or_else(|| "未找到对应的 SSH 机器配置".to_string())?;
    manager.start_machine(&app, machine, &disabled_tunnel_ids.unwrap_or_default())
}

#[tauri::command]
fn stop_ssh_machine(
    app: AppHandle,
    manager: State<'_, SshManager>,
    machine_id: String,
) -> Result<MachineRuntimeState, String> {
    manager.stop_machine(&app, &machine_id)
}

#[tauri::command]
fn restart_ssh_machine(
    app: AppHandle,
    manager: State<'_, SshManager>,
    machine_id: String,
    disabled_tunnel_ids: Option<Vec<String>>,
) -> Result<MachineRuntimeState, String> {
    let config = load_config(&app)?;
    let machine = config
        .machines
        .iter()
        .find(|m| m.id == machine_id)
        .ok_or_else(|| "未找到对应的 SSH 机器配置".to_string())?;
    let _ = manager.stop_machine(&app, &machine_id);
    manager.start_machine(&app, machine, &disabled_tunnel_ids.unwrap_or_default())
}

#[tauri::command]
fn start_project_tunnels(
    app: AppHandle,
    manager: State<'_, SshManager>,
    project_id: String,
    tag_id: Option<String>,
) -> Result<ProjectBatchResult, String> {
    let config = load_config(&app)?;
    let proj = config
        .projects
        .iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| "未找到对应的项目配置".to_string())?;

    let mut targets: Vec<(&SshMachine, Vec<String>)> = Vec::new();
    for b in &proj.machine_bindings {
        if let Some(m) = config.machines.iter().find(|m| m.id == b.machine_id) {
            if let Some(ref filter_tag) = tag_id {
                if m.tag_ids.contains(filter_tag) {
                    targets.push((m, b.disabled_tunnel_ids.clone()));
                }
            } else if b.auto_start {
                targets.push((m, b.disabled_tunnel_ids.clone()));
            }
        }
    }

    if targets.is_empty() {
        return Err("该项目下没有符合条件的待启动机器".to_string());
    }

    let mut stopped_ids = Vec::new();
    if tag_id.is_some() && proj.exclusive_tag_mode {
        let target_set: HashSet<&str> = targets.iter().map(|(m, _)| m.id.as_str()).collect();
        for b in &proj.machine_bindings {
            if !target_set.contains(b.machine_id.as_str())
                && manager.is_machine_active(&b.machine_id)
            {
                let _ = manager.stop_machine(&app, &b.machine_id);
                stopped_ids.push(b.machine_id.clone());
            }
        }
    }

    let mut started_ids = Vec::new();
    let mut errors = Vec::new();
    for (m, disabled) in targets {
        match manager.start_machine(&app, m, &disabled) {
            Ok(_) => started_ids.push(m.id.clone()),
            Err(e) => errors.push(format!("{}: {e}", m.name)),
        }
    }

    refresh_tray(&app);
    Ok(ProjectBatchResult {
        started_ids,
        stopped_ids,
        errors,
    })
}

#[tauri::command]
fn stop_project_tunnels(
    app: AppHandle,
    manager: State<'_, SshManager>,
    project_id: String,
) -> Result<usize, String> {
    let config = load_config(&app)?;
    let proj = config
        .projects
        .iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| "未找到对应的项目配置".to_string())?;
    let ids: Vec<String> = proj
        .machine_bindings
        .iter()
        .map(|b| b.machine_id.clone())
        .collect();
    let count = manager.stop_machines(&app, &ids);
    refresh_tray(&app);
    Ok(count)
}

#[tauri::command]
fn stop_machines_batch(
    app: AppHandle,
    manager: State<'_, SshManager>,
    machine_ids: Vec<String>,
) -> Result<usize, String> {
    let count = manager.stop_machines(&app, &machine_ids);
    refresh_tray(&app);
    Ok(count)
}

#[tauri::command]
fn stop_all_tunnels(app: AppHandle, manager: State<'_, SshManager>) -> Result<(), String> {
    manager.stop_all_sync();
    for st in manager.get_all_states() {
        let _ = tauri::Emitter::emit(&app, "ssh-state-changed", &st);
    }
    refresh_tray(&app);
    Ok(())
}

#[tauri::command]
async fn get_machine_metrics(
    app: AppHandle,
    machine_id: String,
) -> Result<MachineMetricsSnapshot, String> {
    let config = load_config(&app)?;
    let machine = config
        .machines
        .into_iter()
        .find(|m| m.id == machine_id)
        .ok_or_else(|| "未找到对应的 SSH 机器配置".to_string())?;

    tauri::async_runtime::spawn_blocking(move || fetch_machine_metrics(&machine))
        .await
        .map_err(|e| format!("监控采集任务异常: {e}"))?
}

#[tauri::command]
async fn test_db_connection(app: AppHandle, database: DatabaseAsset) -> Result<DbTestResult, String> {
    let config = load_config(&app)?;
    let machines = config.machines;
    tauri::async_runtime::spawn_blocking(move || test_database_connection(&database, &machines))
        .await
        .map_err(|e| format!("数据库连通性测试任务异常: {e}"))
}

#[tauri::command]
fn hide_window_to_tray(app: AppHandle) {
    hide_to_background(&app);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    quit_application(&app);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let manager = SshManager::new();
    let quit_flag = AppQuitFlag::default();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(manager)
        .manage(quit_flag)
        .setup(|app| {
            setup_tray(app.handle())?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let app = window.app_handle();
                let allow_exit = app
                    .try_state::<AppQuitFlag>()
                    .map(|f| f.is_allowed())
                    .unwrap_or(false);
                if !allow_exit {
                    api.prevent_close();
                    hide_to_background(app);
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_config,
            save_app_config,
            get_config_info,
            get_export_json,
            export_config_file,
            import_config_file,
            import_config_json,
            reveal_config_file,
            normalize_path,
            list_system_ssh_hosts,
            list_local_ssh_keys,
            preview_ssh_command,
            get_tunnel_states,
            get_tunnel_logs,
            clear_tunnel_logs,
            start_ssh_machine,
            stop_ssh_machine,
            restart_ssh_machine,
            start_project_tunnels,
            stop_project_tunnels,
            stop_machines_batch,
            stop_all_tunnels,
            get_machine_metrics,
            test_db_connection,
            hide_window_to_tray,
            quit_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| match event {
        #[cfg(target_os = "macos")]
        RunEvent::Reopen {
            has_visible_windows,
            ..
        } => {
            if !has_visible_windows {
                show_main_window(app_handle);
            }
        }
        RunEvent::Exit => {
            let manager = app_handle.state::<SshManager>();
            manager.stop_all_sync();
        }
        _ => {}
    });
}
