use crate::config_store::load_config;
use crate::models::TunnelStatus;
use crate::ssh_manager::SshManager;
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager};

pub const TRAY_ID: &str = "ops-tools-tray";

const MENU_SHOW_WINDOW: &str = "tray_show_window";
const MENU_HIDE_WINDOW: &str = "tray_hide_window";
const MENU_STOP_ALL: &str = "tray_stop_all";
const MENU_QUIT: &str = "tray_quit";
const PREFIX_ENV_TOGGLE: &str = "env_toggle::";
const PREFIX_PROJ_STOP: &str = "proj_stop::";

#[derive(Clone, Default)]
pub struct AppQuitFlag {
    allow_exit: Arc<AtomicBool>,
}

impl AppQuitFlag {
    pub fn allow(&self) {
        self.allow_exit.store(true, Ordering::SeqCst);
    }

    pub fn is_allowed(&self) -> bool {
        self.allow_exit.load(Ordering::SeqCst)
    }
}

pub fn show_main_window(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    {
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Regular);
    }

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn hide_to_background(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }

    #[cfg(target_os = "macos")]
    {
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    }
}

pub fn quit_application(app: &AppHandle) {
    if let Some(flag) = app.try_state::<AppQuitFlag>() {
        flag.allow();
    }
    if let Some(manager) = app.try_state::<SshManager>() {
        manager.stop_all_sync();
    }
    app.exit(0);
}

fn build_tray_menu(app: &AppHandle) -> tauri::Result<(Menu<tauri::Wry>, usize)> {
    let manager = app.state::<SshManager>();
    let states = manager.get_all_states();
    let state_map: HashMap<String, TunnelStatus> = states
        .iter()
        .map(|s| (s.env_id.clone(), s.status.clone()))
        .collect();

    let active_count = states
        .iter()
        .filter(|s| matches!(s.status, TunnelStatus::Running | TunnelStatus::Starting))
        .count();

    let menu = Menu::new(app)?;

    let status_label = if active_count > 0 {
        format!("SSH 隧道运行中：{active_count} 组")
    } else {
        "Ops Tools · 暂无活跃隧道".to_string()
    };
    let status_item = MenuItem::with_id(app, "tray_status", status_label, false, None::<&str>)?;
    menu.append(&status_item)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;

    let show_item = MenuItem::with_id(app, MENU_SHOW_WINDOW, "打开主界面", true, None::<&str>)?;
    let hide_item = MenuItem::with_id(
        app,
        MENU_HIDE_WINDOW,
        "隐藏到后台（状态栏运行）",
        true,
        None::<&str>,
    )?;
    menu.append(&show_item)?;
    menu.append(&hide_item)?;

    // Dynamically list projects and their environments for one-click toggle/switch from menu bar
    if let Ok(config) = load_config(app) {
        if !config.ssh.projects.is_empty() {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
            for project in &config.ssh.projects {
                let active_env_names: Vec<&str> = project
                    .environments
                    .iter()
                    .filter(|e| {
                        matches!(
                            state_map.get(&e.id),
                            Some(TunnelStatus::Running | TunnelStatus::Starting)
                        )
                    })
                    .map(|e| e.name.as_str())
                    .collect();

                let submenu_title = if active_env_names.is_empty() {
                    project.name.clone()
                } else {
                    format!("● {} ({})", project.name, active_env_names.join(", "))
                };

                let submenu = Submenu::new(app, submenu_title, true)?;
                if project.environments.is_empty() {
                    let empty = MenuItem::with_id(
                        app,
                        format!("empty::{}", project.id),
                        "（暂无环境配置）",
                        false,
                        None::<&str>,
                    )?;
                    submenu.append(&empty)?;
                } else {
                    for env in &project.environments {
                        let st = state_map.get(&env.id).unwrap_or(&TunnelStatus::Stopped);
                        let idle_action = if project.exclusive_env_mode && !active_env_names.is_empty() {
                            "切换至此环境"
                        } else {
                            "启动"
                        };
                        let label = match st {
                            TunnelStatus::Running => format!("● {}  —  运行中（点击停止）", env.name),
                            TunnelStatus::Starting => format!("◐ {}  —  连接中（点击停止）", env.name),
                            TunnelStatus::Error => format!("✕ {}  —  异常（点击重试）", env.name),
                            TunnelStatus::Stopped => format!("○ {}  —  {idle_action}", env.name),
                        };
                        let item = MenuItem::with_id(
                            app,
                            format!("{PREFIX_ENV_TOGGLE}{}::{}", project.id, env.id),
                            label,
                            true,
                            None::<&str>,
                        )?;
                        submenu.append(&item)?;
                    }

                    if !active_env_names.is_empty() {
                        submenu.append(&PredefinedMenuItem::separator(app)?)?;
                        let stop_proj = MenuItem::with_id(
                            app,
                            format!("{PREFIX_PROJ_STOP}{}", project.id),
                            "停止该项目全部隧道",
                            true,
                            None::<&str>,
                        )?;
                        submenu.append(&stop_proj)?;
                    }
                }
                menu.append(&submenu)?;
            }
        }
    }

    menu.append(&PredefinedMenuItem::separator(app)?)?;

    let stop_all_label = if active_count > 0 {
        format!("停止全部隧道 ({active_count})")
    } else {
        "停止全部隧道".to_string()
    };
    let stop_all_item = MenuItem::with_id(
        app,
        MENU_STOP_ALL,
        stop_all_label,
        active_count > 0,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "退出 Ops Tools", true, None::<&str>)?;
    menu.append(&stop_all_item)?;
    menu.append(&quit_item)?;

    Ok((menu, active_count))
}

pub fn refresh_tray(app: &AppHandle) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    if let Ok((menu, active_count)) = build_tray_menu(app) {
        let _ = tray.set_menu(Some(menu));
        let title = if active_count > 0 {
            format!(" {active_count}")
        } else {
            String::new()
        };
        let _ = tray.set_title(Some(title));
        let tooltip = if active_count > 0 {
            format!("Ops Tools · {active_count} 组 SSH 隧道运行中")
        } else {
            "Ops Tools · 后台运行中".to_string()
        };
        let _ = tray.set_tooltip(Some(tooltip));
    }
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let icon = Image::from_bytes(include_bytes!("../icons/tray-icon.png"))?;
    let (menu, _) = build_tray_menu(app)?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID);
    #[cfg(target_os = "macos")]
    {
        builder = builder.icon_templated(icon);
    }
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.icon(icon);
    }

    builder = builder
        .menu(&menu)
        .tooltip("Ops Tools · 后台运行中")
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| {
            let id = event.id().as_ref().to_string();
            match id.as_str() {
                MENU_SHOW_WINDOW => {
                    show_main_window(app);
                }
                MENU_HIDE_WINDOW => {
                    hide_to_background(app);
                }
                MENU_STOP_ALL => {
                    let app_clone = app.clone();
                    thread::spawn(move || {
                        let manager = app_clone.state::<SshManager>();
                        manager.stop_all_sync();
                        // Emit stopped state for frontend sync & refresh tray
                        for st in manager.get_all_states() {
                            let _ = tauri::Emitter::emit(&app_clone, "ssh-state-changed", &st);
                        }
                        refresh_tray(&app_clone);
                    });
                }
                MENU_QUIT => {
                    quit_application(app);
                }
                _ if id.starts_with(PREFIX_ENV_TOGGLE) => {
                    let rest = &id[PREFIX_ENV_TOGGLE.len()..];
                    if let Some((project_id, env_id)) = rest.split_once("::") {
                        let project_id = project_id.to_string();
                        let env_id = env_id.to_string();
                        let app_clone = app.clone();
                        thread::spawn(move || {
                            let manager = app_clone.state::<SshManager>();
                            let is_active = manager.get_all_states().iter().any(|s| {
                                s.env_id == env_id
                                    && matches!(
                                        s.status,
                                        TunnelStatus::Running | TunnelStatus::Starting
                                    )
                            });

                            if is_active {
                                let _ = manager.stop_environment(&app_clone, &env_id);
                            } else if let Ok(cfg) = load_config(&app_clone) {
                                if let Some(project) = cfg
                                    .ssh
                                    .projects
                                    .into_iter()
                                    .find(|p| p.id == project_id)
                                {
                                    if let Some(env) = project
                                        .environments
                                        .iter()
                                        .find(|e| e.id == env_id)
                                        .cloned()
                                    {
                                        // Respect project.exclusive_env_mode instead of overriding it
                                        let _ = manager.start_environment(&app_clone, &project, &env);
                                    }
                                }
                            }
                            refresh_tray(&app_clone);
                        });
                    }
                }
                _ if id.starts_with(PREFIX_PROJ_STOP) => {
                    let project_id = id[PREFIX_PROJ_STOP.len()..].to_string();
                    let app_clone = app.clone();
                    thread::spawn(move || {
                        let manager = app_clone.state::<SshManager>();
                        let _ = manager.stop_project_environments(&app_clone, &project_id);
                        refresh_tray(&app_clone);
                    });
                }
                _ => {}
            }
        });

    builder.build(app)?;
    Ok(())
}
