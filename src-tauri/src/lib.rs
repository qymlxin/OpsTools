mod config_store;
mod models;
mod ssh_manager;
mod tray;

use config_store::{
    build_export_json, config_file_path, discover_local_ssh_keys, export_config_to_path,
    get_config_metadata, load_config, merge_or_replace_config, normalize_portable_path,
    parse_import_workspace, parse_system_ssh_config, save_config,
};
use models::{
    AppConfig, ConfigMetadata, EnvRuntimeState, ImportSummary, LogEntry, SshConfigHostEntry,
    SshEnvironment,
};
use ssh_manager::SshManager;
use std::fs;
use std::process::Command;
use tauri::{AppHandle, Manager, RunEvent, State, WindowEvent};
use tray::{hide_to_background, quit_application, refresh_tray, setup_tray, show_main_window, AppQuitFlag};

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
fn get_export_json(app: AppHandle) -> Result<String, String> {
    let config = load_config(&app)?;
    build_export_json(&config)
}

#[tauri::command]
fn export_config_file(app: AppHandle, target_path: String) -> Result<String, String> {
    let config = load_config(&app)?;
    export_config_to_path(&config, &target_path)
}

#[tauri::command]
fn import_config_file(
    app: AppHandle,
    source_path: String,
    mode: String,
) -> Result<(AppConfig, ImportSummary), String> {
    let raw = fs::read_to_string(&source_path).map_err(|e| format!("读取导入文件失败: {e}"))?;
    let incoming = parse_import_workspace(&raw)?;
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
    let incoming = parse_import_workspace(&raw_json)?;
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
fn preview_ssh_command(env: SshEnvironment) -> String {
    SshManager::format_ssh_command(&env)
}

#[tauri::command]
fn get_tunnel_states(manager: State<'_, SshManager>) -> Vec<EnvRuntimeState> {
    manager.get_all_states()
}

#[tauri::command]
fn get_tunnel_logs(manager: State<'_, SshManager>, env_id: String) -> Vec<LogEntry> {
    manager.get_logs(&env_id)
}

#[tauri::command]
fn clear_tunnel_logs(manager: State<'_, SshManager>, env_id: String) {
    manager.clear_logs(&env_id);
}

#[tauri::command]
fn start_ssh_env(
    app: AppHandle,
    manager: State<'_, SshManager>,
    project_id: String,
    env_id: String,
) -> Result<EnvRuntimeState, String> {
    let config = load_config(&app)?;
    let project = config
        .ssh
        .projects
        .iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| "未找到对应的项目配置".to_string())?;
    let env = project
        .environments
        .iter()
        .find(|e| e.id == env_id)
        .ok_or_else(|| "未找到对应的环境配置".to_string())?;
    manager.start_environment(&app, project, env)
}

#[tauri::command]
fn stop_ssh_env(
    app: AppHandle,
    manager: State<'_, SshManager>,
    env_id: String,
) -> Result<EnvRuntimeState, String> {
    manager.stop_environment(&app, &env_id)
}

#[tauri::command]
fn switch_ssh_env(
    app: AppHandle,
    manager: State<'_, SshManager>,
    project_id: String,
    target_env_id: String,
) -> Result<EnvRuntimeState, String> {
    let config = load_config(&app)?;
    let mut project = config
        .ssh
        .projects
        .iter()
        .find(|p| p.id == project_id)
        .cloned()
        .ok_or_else(|| "未找到对应的项目配置".to_string())?;
    let env = project
        .environments
        .iter()
        .find(|e| e.id == target_env_id)
        .cloned()
        .ok_or_else(|| "未找到对应的目标环境配置".to_string())?;

    project.exclusive_env_mode = true;
    manager.start_environment(&app, &project, &env)
}

#[tauri::command]
fn restart_ssh_env(
    app: AppHandle,
    manager: State<'_, SshManager>,
    project_id: String,
    env_id: String,
) -> Result<EnvRuntimeState, String> {
    let config = load_config(&app)?;
    let project = config
        .ssh
        .projects
        .iter()
        .find(|p| p.id == project_id)
        .ok_or_else(|| "未找到对应的项目配置".to_string())?;
    let env = project
        .environments
        .iter()
        .find(|e| e.id == env_id)
        .ok_or_else(|| "未找到对应的环境配置".to_string())?;
    let _ = manager.stop_environment(&app, &env_id);
    manager.start_environment(&app, project, env)
}

#[tauri::command]
fn stop_project_tunnels(
    app: AppHandle,
    manager: State<'_, SshManager>,
    project_id: String,
) -> Result<usize, String> {
    let count = manager.stop_project_environments(&app, &project_id)?;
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
            start_ssh_env,
            stop_ssh_env,
            switch_ssh_env,
            restart_ssh_env,
            stop_project_tunnels,
            stop_all_tunnels,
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
