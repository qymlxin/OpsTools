use crate::models::{
    new_id, now_iso, AppConfig, ConfigMetadata, ExportBundle, ImportSummary, LegacyAppConfigV1,
    LegacySshWorkspaceV1, Project, ProjectMachineBinding, SshConfigHostEntry, SshMachine, Tag,
    CURRENT_SCHEMA_VERSION,
};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const CONFIG_FILE_NAME: &str = "ops-tools-config.json";

pub fn config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    Ok(dir.join(CONFIG_FILE_NAME))
}

pub fn normalize_portable_path(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.is_empty() || trimmed.starts_with("~/") || trimmed == "~" {
        return trimmed.to_string();
    }

    if let Some(home) = dirs::home_dir() {
        let input_path = Path::new(trimmed);
        if let Ok(rel) = input_path.strip_prefix(&home) {
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            if rel_str.is_empty() {
                return "~".to_string();
            }
            return format!("~/{rel_str}");
        }
    }

    trimmed.to_string()
}

pub fn expand_tilde_path(input: &str) -> String {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(home) = dirs::home_dir() {
        if trimmed == "~" {
            return home.to_string_lossy().to_string();
        }
        if let Some(rest) = trimmed.strip_prefix("~/") {
            return home.join(rest).to_string_lossy().to_string();
        }
    }
    trimmed.to_string()
}

fn legacy_color_to_hex(color: &str) -> String {
    match color.trim().to_ascii_lowercase().as_str() {
        "emerald" => "#10b981".to_string(),
        "blue" => "#3b82f6".to_string(),
        "violet" => "#8b5cf6".to_string(),
        "amber" => "#f59e0b".to_string(),
        "rose" => "#f43f5e".to_string(),
        "cyan" => "#06b6d4".to_string(),
        other if other.starts_with('#') => other.to_string(),
        _ => "#3b82f6".to_string(),
    }
}

fn default_tag_color_for_name(name: &str) -> String {
    match name.trim().to_ascii_lowercase().as_str() {
        "dev" => "#3b82f6".to_string(),
        "test" => "#8b5cf6".to_string(),
        "staging" => "#f59e0b".to_string(),
        "prod" => "#ef4444".to_string(),
        _ => "#06b6d4".to_string(),
    }
}

/// Convert legacy v1 `ssh.projects[].environments[]` into v2 `tags + machines + projects`.
pub fn migrate_v1_workspace(legacy: LegacySshWorkspaceV1) -> AppConfig {
    let mut tags: Vec<Tag> = Vec::new();
    let mut tag_map: HashMap<String, String> = HashMap::new();
    let mut machines: Vec<SshMachine> = Vec::new();
    let mut projects: Vec<Project> = Vec::new();

    for proj in legacy.projects {
        let mut bindings: Vec<ProjectMachineBinding> = Vec::new();

        for (idx, env) in proj.environments.into_iter().enumerate() {
            let tag_key = if env.tag.trim().is_empty() {
                "dev".to_string()
            } else {
                env.tag.trim().to_ascii_lowercase()
            };
            let tag_id = if let Some(existing_id) = tag_map.get(&tag_key) {
                existing_id.clone()
            } else {
                let id = format!("tag-{tag_key}-{}", &new_id()[..6]);
                let label = match tag_key.as_str() {
                    "dev" => "DEV 开发环境".to_string(),
                    "test" => "TEST 测试环境".to_string(),
                    "staging" => "STAGING 预发环境".to_string(),
                    "prod" => "PROD 生产环境".to_string(),
                    other => other.to_uppercase(),
                };
                tags.push(Tag {
                    id: id.clone(),
                    name: label,
                    color: default_tag_color_for_name(&tag_key),
                    description: String::new(),
                    sort_order: tags.len() as i32,
                });
                tag_map.insert(tag_key, id.clone());
                id
            };

            let machine_name = if env.name.contains(&proj.name) {
                env.name.clone()
            } else {
                format!("{} · {}", proj.name, env.name)
            };

            let machine_id = env.id.clone();
            machines.push(SshMachine {
                id: machine_id.clone(),
                name: machine_name,
                description: env.description,
                tag_ids: vec![tag_id],
                connection: env.connection,
                tunnels: env.tunnels,
                created_at: env.created_at,
                updated_at: env.updated_at,
            });

            bindings.push(ProjectMachineBinding {
                machine_id,
                auto_start: idx == 0 || !proj.exclusive_env_mode,
                disabled_tunnel_ids: Vec::new(),
                note: String::new(),
            });
        }

        projects.push(Project {
            id: proj.id,
            name: proj.name,
            description: proj.description,
            color: legacy_color_to_hex(&proj.color),
            exclusive_tag_mode: proj.exclusive_env_mode,
            machine_bindings: bindings,
            database_bindings: Vec::new(),
            created_at: proj.created_at,
            updated_at: proj.updated_at,
        });
    }

    let mut cfg = AppConfig {
        schema_version: CURRENT_SCHEMA_VERSION,
        updated_at: now_iso(),
        tags,
        machines,
        databases: Vec::new(),
        projects,
    };
    normalize_config(&mut cfg);
    cfg
}

pub fn normalize_config(config: &mut AppConfig) {
    let valid_tag_ids: HashSet<String> = config.tags.iter().map(|t| t.id.clone()).collect();
    let valid_machine_ids: HashSet<String> = config.machines.iter().map(|m| m.id.clone()).collect();
    let valid_db_ids: HashSet<String> = config.databases.iter().map(|d| d.id.clone()).collect();

    for machine in &mut config.machines {
        machine.connection.identity_file = normalize_portable_path(&machine.connection.identity_file);
        let mut seen = HashSet::new();
        machine
            .tag_ids
            .retain(|tid| valid_tag_ids.contains(tid) && seen.insert(tid.clone()));
    }

    for db in &mut config.databases {
        db.file_path = normalize_portable_path(&db.file_path);
        db.ssh_tunnel.identity_file = normalize_portable_path(&db.ssh_tunnel.identity_file);
        db.ssl.ca_cert = normalize_portable_path(&db.ssl.ca_cert);
        db.ssl.client_cert = normalize_portable_path(&db.ssl.client_cert);
        db.ssl.client_key = normalize_portable_path(&db.ssl.client_key);
        let mut seen = HashSet::new();
        db.tag_ids
            .retain(|tid| valid_tag_ids.contains(tid) && seen.insert(tid.clone()));
    }

    for proj in &mut config.projects {
        proj.color = legacy_color_to_hex(&proj.color);
        let mut seen_m = HashSet::new();
        proj.machine_bindings
            .retain(|b| valid_machine_ids.contains(&b.machine_id) && seen_m.insert(b.machine_id.clone()));
        let mut seen_d = HashSet::new();
        proj.database_bindings
            .retain(|b| valid_db_ids.contains(&b.database_id) && seen_d.insert(b.database_id.clone()));
    }
}

pub fn parse_config_json(raw: &str) -> Result<(AppConfig, bool), String> {
    let val: serde_json::Value =
        serde_json::from_str(raw).map_err(|e| format!("配置文件 JSON 格式无效: {e}"))?;

    let version = val
        .get("schemaVersion")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);

    // Detect legacy v1 format (has top-level `ssh.projects` and schemaVersion < 2)
    if version < 2 && val.get("ssh").is_some() {
        let legacy: LegacyAppConfigV1 =
            serde_json::from_value(val).map_err(|e| format!("解析旧版 v1 配置失败: {e}"))?;
        let migrated = migrate_v1_workspace(legacy.ssh);
        return Ok((migrated, true));
    }

    // Standard v2 AppConfig or ExportBundle
    if let Ok(mut cfg) = serde_json::from_value::<AppConfig>(val.clone()) {
        normalize_config(&mut cfg);
        return Ok((cfg, false));
    }

    if let Ok(bundle) = serde_json::from_value::<ExportBundle>(val) {
        let mut cfg = AppConfig {
            schema_version: CURRENT_SCHEMA_VERSION,
            updated_at: now_iso(),
            tags: bundle.tags,
            machines: bundle.machines,
            databases: bundle.databases,
            projects: bundle.projects,
        };
        normalize_config(&mut cfg);
        return Ok((cfg, false));
    }

    Err("无法识别的配置文件格式，请确认是 Ops Tools 导出的 JSON 配置文件".to_string())
}

pub fn load_config(app: &AppHandle) -> Result<AppConfig, String> {
    let path = config_file_path(app)?;
    if !path.exists() {
        let default_cfg = AppConfig::default();
        save_config(app, &default_cfg)?;
        return Ok(default_cfg);
    }

    let raw = fs::read_to_string(&path).map_err(|e| format!("读取配置文件失败: {e}"))?;
    let (cfg, was_migrated) = parse_config_json(&raw)?;
    if was_migrated {
        // Backup v1 config once before saving v2
        let backup_path = path.with_file_name("ops-tools-config.v1.bak.json");
        if !backup_path.exists() {
            let _ = fs::write(&backup_path, &raw);
        }
        let saved = save_config(app, &cfg)?;
        return Ok(saved);
    }
    Ok(cfg)
}

pub fn save_config(app: &AppHandle, config: &AppConfig) -> Result<AppConfig, String> {
    let path = config_file_path(app)?;
    let mut normalized = config.clone();
    normalized.schema_version = CURRENT_SCHEMA_VERSION;
    normalized.updated_at = now_iso();
    normalize_config(&mut normalized);

    let json = serde_json::to_string_pretty(&normalized)
        .map_err(|e| format!("序列化配置失败: {e}"))?;

    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &json).map_err(|e| format!("写入临时配置文件失败: {e}"))?;

    if let Err(rename_err) = fs::rename(&tmp_path, &path) {
        #[cfg(target_os = "windows")]
        {
            let _ = fs::remove_file(&path);
            fs::rename(&tmp_path, &path).map_err(|e| format!("保存配置文件失败: {e}"))?;
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = fs::remove_file(&tmp_path);
            return Err(format!("保存配置文件失败: {rename_err}"));
        }
    }

    Ok(normalized)
}

pub fn get_config_metadata(app: &AppHandle) -> Result<ConfigMetadata, String> {
    let path = config_file_path(app)?;
    let exists = path.exists();
    let size_bytes = if exists {
        fs::metadata(&path).map(|m| m.len()).unwrap_or(0)
    } else {
        0
    };
    let (updated_at, schema_version) = if exists {
        match load_config(app) {
            Ok(cfg) => (Some(cfg.updated_at), cfg.schema_version),
            Err(_) => (None, CURRENT_SCHEMA_VERSION),
        }
    } else {
        (None, CURRENT_SCHEMA_VERSION)
    };

    Ok(ConfigMetadata {
        path: path.to_string_lossy().to_string(),
        exists,
        size_bytes,
        updated_at,
        schema_version,
    })
}

pub fn build_export_json(config: &AppConfig, mask_secrets: bool) -> Result<String, String> {
    let mut normalized = config.clone();
    normalize_config(&mut normalized);
    if mask_secrets {
        for db in &mut normalized.databases {
            db.password.clear();
        }
    }
    let bundle = ExportBundle {
        schema_version: CURRENT_SCHEMA_VERSION,
        exported_at: now_iso(),
        app: "ops-tools".to_string(),
        tags: normalized.tags,
        machines: normalized.machines,
        databases: normalized.databases,
        projects: normalized.projects,
    };
    serde_json::to_string_pretty(&bundle).map_err(|e| format!("导出配置序列化失败: {e}"))
}

pub fn export_config_to_path(
    config: &AppConfig,
    target_path: &str,
    mask_secrets: bool,
) -> Result<String, String> {
    let json = build_export_json(config, mask_secrets)?;
    let path = PathBuf::from(target_path);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("创建导出目录失败: {e}"))?;
        }
    }
    fs::write(&path, &json).map_err(|e| format!("写入导出文件失败: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

pub fn merge_or_replace_config(
    current: &AppConfig,
    incoming: AppConfig,
    mode: &str,
) -> (AppConfig, ImportSummary) {
    let tags_imported = incoming.tags.len();
    let machines_imported = incoming.machines.len();
    let databases_imported = incoming.databases.len();
    let projects_imported = incoming.projects.len();

    let mut next = if mode == "replace" {
        incoming
    } else {
        let mut merged = current.clone();

        for tag in incoming.tags {
            if let Some(ex) = merged
                .tags
                .iter_mut()
                .find(|t| t.id == tag.id || t.name.eq_ignore_ascii_case(&tag.name))
            {
                ex.name = tag.name;
                ex.color = tag.color;
                ex.description = tag.description;
            } else {
                merged.tags.push(tag);
            }
        }

        for machine in incoming.machines {
            if let Some(ex) = merged
                .machines
                .iter_mut()
                .find(|m| m.id == machine.id || m.name.eq_ignore_ascii_case(&machine.name))
            {
                *ex = machine;
            } else {
                merged.machines.push(machine);
            }
        }

        for db in incoming.databases {
            if let Some(ex) = merged
                .databases
                .iter_mut()
                .find(|d| d.id == db.id || d.name.eq_ignore_ascii_case(&db.name))
            {
                *ex = db;
            } else {
                merged.databases.push(db);
            }
        }

        for proj in incoming.projects {
            if let Some(ex) = merged
                .projects
                .iter_mut()
                .find(|p| p.id == proj.id || p.name.eq_ignore_ascii_case(&proj.name))
            {
                *ex = proj;
            } else {
                merged.projects.push(proj);
            }
        }

        merged
    };

    normalize_config(&mut next);
    let summary = ImportSummary {
        mode: mode.to_string(),
        tags_imported,
        machines_imported,
        databases_imported,
        projects_imported,
    };
    (next, summary)
}

fn split_ssh_config_directive(line: &str) -> Option<(&str, &str)> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }
    let split_idx = trimmed.find(|c: char| c.is_whitespace() || c == '=')?;
    let key = trimmed[..split_idx].trim();
    let rest = trimmed[split_idx..].trim_start();
    let val = rest.strip_prefix('=').unwrap_or(rest).trim();
    if key.is_empty() || val.is_empty() {
        return None;
    }
    Some((key, val))
}

fn parse_ssh_config_content(
    content: &str,
    ssh_dir: Option<&Path>,
    visited: &mut HashSet<PathBuf>,
    depth: usize,
) -> Vec<SshConfigHostEntry> {
    let mut entries: Vec<SshConfigHostEntry> = Vec::new();
    let mut current_group: Vec<SshConfigHostEntry> = Vec::new();

    for raw_line in content.lines() {
        let line = raw_line.split('#').next().unwrap_or("").trim();
        let Some((key, value)) = split_ssh_config_directive(line) else {
            continue;
        };

        match key.to_ascii_lowercase().as_str() {
            "include" => {
                if depth < 3 {
                    if let Some(base_dir) = ssh_dir {
                        for pattern in value.split_whitespace() {
                            let cleaned = pattern.trim_matches('"').trim_matches('\'');
                            let expanded = expand_tilde_path(cleaned);
                            let pat_path = PathBuf::from(&expanded);
                            let resolved = if pat_path.is_absolute() {
                                pat_path
                            } else {
                                base_dir.join(pat_path)
                            };

                            let candidate_files: Vec<PathBuf> = if let Some(file_name) =
                                resolved.file_name().and_then(|n| n.to_str())
                            {
                                if file_name.contains('*') {
                                    if let Some(parent) = resolved.parent() {
                                        fs::read_dir(parent)
                                            .ok()
                                            .into_iter()
                                            .flatten()
                                            .flatten()
                                            .map(|e| e.path())
                                            .filter(|p| p.is_file())
                                            .collect()
                                    } else {
                                        Vec::new()
                                    }
                                } else if resolved.is_file() {
                                    vec![resolved]
                                } else {
                                    Vec::new()
                                }
                            } else {
                                Vec::new()
                            };

                            for inc_file in candidate_files {
                                if visited.insert(inc_file.clone()) {
                                    if let Ok(inc_content) = fs::read_to_string(&inc_file) {
                                        entries.extend(parse_ssh_config_content(
                                            &inc_content,
                                            ssh_dir,
                                            visited,
                                            depth + 1,
                                        ));
                                    }
                                }
                            }
                        }
                    }
                }
            }
            "host" => {
                entries.append(&mut current_group);
                for token in value.split_whitespace() {
                    if !token.is_empty()
                        && !token.starts_with('!')
                        && !token.contains('*')
                        && !token.contains('?')
                    {
                        current_group.push(SshConfigHostEntry {
                            alias: token.to_string(),
                            host_name: None,
                            user: None,
                            port: None,
                            identity_file: None,
                            proxy_jump: None,
                        });
                    }
                }
            }
            "match" => {
                entries.append(&mut current_group);
            }
            "hostname" => {
                for entry in &mut current_group {
                    if entry.host_name.is_none() {
                        entry.host_name = Some(value.to_string());
                    }
                }
            }
            "user" => {
                for entry in &mut current_group {
                    if entry.user.is_none() {
                        entry.user = Some(value.to_string());
                    }
                }
            }
            "port" => {
                if let Ok(port) = value.parse::<u16>() {
                    for entry in &mut current_group {
                        if entry.port.is_none() {
                            entry.port = Some(port);
                        }
                    }
                }
            }
            "identityfile" => {
                let cleaned = value.trim_matches('"').trim_matches('\'');
                let normalized = normalize_portable_path(cleaned);
                for entry in &mut current_group {
                    if entry.identity_file.is_none() {
                        entry.identity_file = Some(normalized.clone());
                    }
                }
            }
            "proxyjump" => {
                for entry in &mut current_group {
                    if entry.proxy_jump.is_none() {
                        entry.proxy_jump = Some(value.to_string());
                    }
                }
            }
            _ => {}
        }
    }

    entries.append(&mut current_group);
    entries
}

pub fn parse_system_ssh_config() -> Vec<SshConfigHostEntry> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };
    let ssh_dir = home.join(".ssh");
    let ssh_config_path = ssh_dir.join("config");
    let Ok(content) = fs::read_to_string(&ssh_config_path) else {
        return Vec::new();
    };

    let mut visited = HashSet::new();
    visited.insert(ssh_config_path);
    parse_ssh_config_content(&content, Some(&ssh_dir), &mut visited, 0)
}

pub fn discover_local_ssh_keys() -> Vec<String> {
    let Some(home) = dirs::home_dir() else {
        return Vec::new();
    };
    let ssh_dir = home.join(".ssh");
    let Ok(read_dir) = fs::read_dir(&ssh_dir) else {
        return Vec::new();
    };

    let excluded_names = [
        "config",
        "known_hosts",
        "known_hosts.old",
        "authorized_keys",
        "authorized_keys2",
    ];

    let mut keys = Vec::new();
    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.starts_with('.') || name.ends_with(".pub") || excluded_names.contains(&name) {
            continue;
        }
        keys.push(format!("~/.ssh/{name}"));
    }
    keys.sort();
    keys
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{ForwardType, SshConnectionConfig, TunnelRule};

    #[test]
    fn portable_path_roundtrip() {
        if let Some(home) = dirs::home_dir() {
            let abs = home.join(".ssh").join("id_ed25519");
            let normalized = normalize_portable_path(&abs.to_string_lossy());
            assert_eq!(normalized, "~/.ssh/id_ed25519");
            let expanded = expand_tilde_path(&normalized);
            assert_eq!(expanded, abs.to_string_lossy());
        }
    }

    #[test]
    fn migrates_legacy_v1_config_losslessly() {
        let v1_json = r#"{
            "schemaVersion": 1,
            "updatedAt": "2026-12-23T00:00:00Z",
            "ssh": {
                "projects": [
                    {
                        "id": "p1",
                        "name": "Order",
                        "description": "desc",
                        "color": "emerald",
                        "exclusiveEnvMode": true,
                        "environments": [
                            {
                                "id": "e1",
                                "name": "dev",
                                "tag": "dev",
                                "description": "",
                                "connection": {
                                    "host": "dev.example.com",
                                    "port": 22,
                                    "username": "root",
                                    "identityFile": "~/.ssh/id_ed25519",
                                    "proxyJump": "",
                                    "serverAliveInterval": 30,
                                    "serverAliveCountMax": 3,
                                    "strictHostKeyChecking": "accept-new",
                                    "extraArgs": []
                                },
                                "tunnels": [
                                    {
                                        "id": "r1",
                                        "name": "MySQL",
                                        "enabled": true,
                                        "forwardType": "local",
                                        "localBind": "127.0.0.1",
                                        "localPort": 13306,
                                        "remoteHost": "127.0.0.1",
                                        "remotePort": 3306
                                    }
                                ]
                            }
                        ]
                    }
                ]
            }
        }"#;

        let (migrated, was_migrated) = parse_config_json(v1_json).expect("v1 migration");
        assert!(was_migrated);
        assert_eq!(migrated.schema_version, 2);
        assert_eq!(migrated.tags.len(), 1);
        assert_eq!(migrated.machines.len(), 1);
        assert_eq!(migrated.projects.len(), 1);
        assert_eq!(migrated.projects[0].color, "#10b981");
        assert_eq!(migrated.projects[0].machine_bindings.len(), 1);
        assert_eq!(migrated.projects[0].machine_bindings[0].machine_id, "e1");
    }

    #[test]
    fn parses_ssh_config_with_equals_multi_alias_and_match() {
        let sample = r#"
            Host dev-api dev-web
                HostName=10.1.2.3
                User=deploy
                Port=2222
                IdentityFile "~/.ssh/id_ed25519"
                ProxyJump bastion.internal

            Match host *.internal
                User ignored_match_user

            Host *
                ServerAliveInterval 30

            Host prod
                HostName 10.9.9.9
                User root
        "#;
        let mut visited = HashSet::new();
        let entries = parse_ssh_config_content(sample, None, &mut visited, 0);
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].alias, "dev-api");
        assert_eq!(entries[0].host_name.as_deref(), Some("10.1.2.3"));
        assert_eq!(entries[0].port, Some(2222));
        assert_eq!(entries[1].alias, "dev-web");
        assert_eq!(entries[2].alias, "prod");
    }

    #[test]
    fn merge_and_replace_v2_configs() {
        let tag_dev = Tag {
            id: "t1".into(),
            name: "DEV".into(),
            color: "#3b82f6".into(),
            description: String::new(),
            sort_order: 0,
        };
        let m1 = SshMachine {
            id: "m1".into(),
            name: "dev-jump".into(),
            description: String::new(),
            tag_ids: vec!["t1".into()],
            connection: SshConnectionConfig {
                host: "10.0.0.1".into(),
                port: 22,
                username: "ops".into(),
                identity_file: "~/.ssh/id_ed25519".into(),
                proxy_jump: String::new(),
                server_alive_interval: 30,
                server_alive_count_max: 3,
                strict_host_key_checking: "accept-new".into(),
                extra_args: vec![],
            },
            tunnels: vec![TunnelRule {
                id: "r1".into(),
                name: "MySQL".into(),
                enabled: true,
                forward_type: ForwardType::Local,
                local_bind: "127.0.0.1".into(),
                local_port: 13306,
                remote_host: "127.0.0.1".into(),
                remote_port: 3306,
            }],
            created_at: now_iso(),
            updated_at: now_iso(),
        };

        let existing = AppConfig {
            schema_version: 2,
            updated_at: now_iso(),
            tags: vec![tag_dev.clone()],
            machines: vec![m1.clone()],
            databases: vec![],
            projects: vec![],
        };

        let mut m2 = m1;
        m2.id = "m2".into();
        m2.name = "test-jump".into();

        let incoming = AppConfig {
            schema_version: 2,
            updated_at: now_iso(),
            tags: vec![tag_dev],
            machines: vec![m2],
            databases: vec![],
            projects: vec![],
        };

        let (merged, summary) = merge_or_replace_config(&existing, incoming.clone(), "merge");
        assert_eq!(summary.machines_imported, 1);
        assert_eq!(merged.machines.len(), 2);

        let (replaced, _) = merge_or_replace_config(&existing, incoming, "replace");
        assert_eq!(replaced.machines.len(), 1);
        assert_eq!(replaced.machines[0].id, "m2");
    }
}
