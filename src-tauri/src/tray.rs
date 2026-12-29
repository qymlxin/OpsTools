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
const PREFIX_MACHINE_TOGGLE: &str = "machine_toggle::";
const PREFIX_PROJ_START: &str = "proj_start::";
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
        .map(|s| (s.machine_id.clone(), s.status.clone()))
        .collect();

    let active_count = states
        .iter()
        .filter(|s| matches!(s.status, TunnelStatus::Running | TunnelStatus::Starting))
        .count();

    let menu = Menu::new(app)?;

    let status_label = if active_count > 0 {
        format!("SSH 隧道运行中：{active_count} 台机器")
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

    if let Ok(config) = load_config(app) {
        let machine_map: HashMap<String, &crate::models::SshMachine> = config
            .machines
            .iter()
            .map(|m| (m.id.clone(), m))
            .collect();

        // 1. Projects quick orchestration submenus
        if !config.projects.is_empty() {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
            let header = MenuItem::with_id(app, "hdr_proj", "项目一键环境", false, None::<&str>)?;
            menu.append(&header)?;

            for proj in &config.projects {
                let active_in_proj = proj
                    .machine_bindings
                    .iter()
                    .filter(|b| {
                        matches!(
                            state_map.get(&b.machine_id),
                            Some(TunnelStatus::Running | TunnelStatus::Starting)
                        )
                    })
                    .count();

                let title = if active_in_proj > 0 {
                    format!("● {} ({active_in_proj} 运行中)", proj.name)
                } else {
                    proj.name.clone()
                };
                let submenu = Submenu::new(app, title, true)?;

                let start_proj = MenuItem::with_id(
                    app,
                    format!("{PREFIX_PROJ_START}{}", proj.id),
                    "⚡ 一键开启项目隧道",
                    !proj.machine_bindings.is_empty(),
                    None::<&str>,
                )?;
                submenu.append(&start_proj)?;

                if active_in_proj > 0 {
                    let stop_proj = MenuItem::with_id(
                        app,
                        format!("{PREFIX_PROJ_STOP}{}", proj.id),
                        "停止该项目全部隧道",
                        true,
                        None::<&str>,
                    )?;
                    submenu.append(&stop_proj)?;
                }

                if !proj.machine_bindings.is_empty() {
                    submenu.append(&PredefinedMenuItem::separator(app)?)?;
                    for b in &proj.machine_bindings {
                        if let Some(m) = machine_map.get(&b.machine_id) {
                            let st = state_map.get(&m.id).unwrap_or(&TunnelStatus::Stopped);
                            let label = match st {
                                TunnelStatus::Running => format!("● {} — 运行中（点击停止）", m.name),
                                TunnelStatus::Starting => format!("◐ {} — 连接中（点击停止）", m.name),
                                TunnelStatus::Error => format!("✕ {} — 异常（点击重试）", m.name),
                                TunnelStatus::Stopped => format!("○ {} — 启动", m.name),
                            };
                            let item = MenuItem::with_id(
                                app,
                                format!("{PREFIX_MACHINE_TOGGLE}{}", m.id),
                                label,
                                true,
                                None::<&str>,
                            )?;
                            submenu.append(&item)?;
                        }
                    }
                }
                menu.append(&submenu)?;
            }
        }

        // 2. Direct SSH machine quick toggle submenu
        if !config.machines.is_empty() {
            menu.append(&PredefinedMenuItem::separator(app)?)?;
            let machines_menu = Submenu::new(app, format!("SSH 机器 ({})", config.machines.len()), true)?;
            for m in &config.machines {
                let st = state_map.get(&m.id).unwrap_or(&TunnelStatus::Stopped);
                let label = match st {
                    TunnelStatus::Running => format!("● {} — 运行中", m.name),
                    TunnelStatus::Starting => format!("◐ {} — 连接中", m.name),
                    TunnelStatus::Error => format!("✕ {} — 异常", m.name),
                    TunnelStatus::Stopped => format!("○ {} — 启动", m.name),
                };
                let item = MenuItem::with_id(
                    app,
                    format!("{PREFIX_MACHINE_TOGGLE}{}", m.id),
                    label,
                    true,
                    None::<&str>,
                )?;
                machines_menu.append(&item)?;
            }
            menu.append(&machines_menu)?;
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
            format!("Ops Tools · {active_count} 台机器隧道运行中")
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
                MENU_SHOW_WINDOW => show_main_window(app),
                MENU_HIDE_WINDOW => hide_to_background(app),
                MENU_STOP_ALL => {
                    let app_clone = app.clone();
                    thread::spawn(move || {
                        let manager = app_clone.state::<SshManager>();
                        manager.stop_all_sync();
                        for st in manager.get_all_states() {
                            let _ = tauri::Emitter::emit(&app_clone, "ssh-state-changed", &st);
                        }
                        refresh_tray(&app_clone);
                    });
                }
                MENU_QUIT => quit_application(app),
                _ if id.starts_with(PREFIX_MACHINE_TOGGLE) => {
                    let machine_id = id[PREFIX_MACHINE_TOGGLE.len()..].to_string();
                    let app_clone = app.clone();
                    thread::spawn(move || {
                        let manager = app_clone.state::<SshManager>();
                        if manager.is_machine_active(&machine_id) {
                            let _ = manager.stop_machine(&app_clone, &machine_id);
                        } else if let Ok(cfg) = load_config(&app_clone) {
                            if let Some(m) = cfg.machines.iter().find(|m| m.id == machine_id) {
                                let _ = manager.start_machine(&app_clone, m, &[]);
                            }
                        }
                        refresh_tray(&app_clone);
                    });
                }
                _ if id.starts_with(PREFIX_PROJ_START) => {
                    let project_id = id[PREFIX_PROJ_START.len()..].to_string();
                    let app_clone = app.clone();
                    thread::spawn(move || {
                        let manager = app_clone.state::<SshManager>();
                        if let Ok(cfg) = load_config(&app_clone) {
                            if let Some(proj) = cfg.projects.iter().find(|p| p.id == project_id) {
                                for b in proj.machine_bindings.iter().filter(|b| b.auto_start) {
                                    if let Some(m) =
                                        cfg.machines.iter().find(|m| m.id == b.machine_id)
                                    {
                                        let _ = manager.start_machine(
                                            &app_clone,
                                            m,
                                            &b.disabled_tunnel_ids,
                                        );
                                    }
                                }
                            }
                        }
                        refresh_tray(&app_clone);
                    });
                }
                _ if id.starts_with(PREFIX_PROJ_STOP) => {
                    let project_id = id[PREFIX_PROJ_STOP.len()..].to_string();
                    let app_clone = app.clone();
                    thread::spawn(move || {
                        let manager = app_clone.state::<SshManager>();
                        if let Ok(cfg) = load_config(&app_clone) {
                            if let Some(proj) = cfg.projects.iter().find(|p| p.id == project_id) {
                                let ids: Vec<String> = proj
                                    .machine_bindings
                                    .iter()
                                    .map(|b| b.machine_id.clone())
                                    .collect();
                                manager.stop_machines(&app_clone, &ids);
                            }
                        }
                        refresh_tray(&app_clone);
                    });
                }
                _ => {}
            }
        });

    builder.build(app)?;
    Ok(())
}
