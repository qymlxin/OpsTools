use crate::models::{
    now_iso, AppConfig, ConfigMetadata, ExportBundle, ImportSummary, SshConfigHostEntry,
    SshWorkspaceConfig, CURRENT_SCHEMA_VERSION,
};
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const CONFIG_FILE_NAME: &str = "ops-tools-config.json";

/// Resolve the canonical configuration file path inside Tauri's app_data_dir.
pub fn config_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建配置目录失败: {e}"))?;
    Ok(dir.join(CONFIG_FILE_NAME))
}

/// Convert paths inside the user's home directory into portable `~/...` format
/// so exported configs migrate cleanly across machines and OS usernames.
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

/// Expand leading `~` or `~/` to the current machine's home directory when launching SSH.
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

/// Normalize all identity file paths across the config to keep it portable.
pub fn normalize_config_paths(config: &mut AppConfig) {
    for project in &mut config.ssh.projects {
        for env in &mut project.environments {
            env.connection.identity_file = normalize_portable_path(&env.connection.identity_file);
        }
    }
}

pub fn load_config(app: &AppHandle) -> Result<AppConfig, String> {
    let path = config_file_path(app)?;
    if !path.exists() {
        let default_cfg = AppConfig::default();
        save_config(app, &default_cfg)?;
        return Ok(default_cfg);
    }

    let raw = fs::read_to_string(&path).map_err(|e| format!("读取配置文件失败: {e}"))?;
    let mut cfg: AppConfig =
        serde_json::from_str(&raw).map_err(|e| format!("配置文件 JSON 格式无效: {e}"))?;
    normalize_config_paths(&mut cfg);
    Ok(cfg)
}

pub fn save_config(app: &AppHandle, config: &AppConfig) -> Result<AppConfig, String> {
    let path = config_file_path(app)?;
    let mut normalized = config.clone();
    normalized.schema_version = CURRENT_SCHEMA_VERSION;
    normalized.updated_at = now_iso();
    normalize_config_paths(&mut normalized);

    let json = serde_json::to_string_pretty(&normalized)
        .map_err(|e| format!("序列化配置失败: {e}"))?;

    // Atomic write via temporary file to avoid partial writes on crash
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &json).map_err(|e| format!("写入临时配置文件失败: {e}"))?;

    if let Err(rename_err) = fs::rename(&tmp_path, &path) {
        // On Windows, fs::rename may fail if destination exists; fall back to direct replace.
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

pub fn build_export_json(config: &AppConfig) -> Result<String, String> {
    let mut normalized = config.clone();
    normalize_config_paths(&mut normalized);
    let bundle = ExportBundle {
        schema_version: CURRENT_SCHEMA_VERSION,
        exported_at: now_iso(),
        app: "ops-tools".to_string(),
        ssh: normalized.ssh,
    };
    serde_json::to_string_pretty(&bundle).map_err(|e| format!("导出配置序列化失败: {e}"))
}

pub fn export_config_to_path(config: &AppConfig, target_path: &str) -> Result<String, String> {
    let json = build_export_json(config)?;
    let path = PathBuf::from(target_path);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() {
            fs::create_dir_all(parent).map_err(|e| format!("创建导出目录失败: {e}"))?;
        }
    }
    fs::write(&path, &json).map_err(|e| format!("写入导出文件失败: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

/// Accept either ExportBundle format or raw AppConfig format when importing.
pub fn parse_import_workspace(raw_json: &str) -> Result<SshWorkspaceConfig, String> {
    if let Ok(bundle) = serde_json::from_str::<ExportBundle>(raw_json) {
        return Ok(bundle.ssh);
    }
    if let Ok(cfg) = serde_json::from_str::<AppConfig>(raw_json) {
        return Ok(cfg.ssh);
    }
    if let Ok(ws) = serde_json::from_str::<SshWorkspaceConfig>(raw_json) {
        return Ok(ws);
    }
    Err("无法识别的配置文件格式，请确认是 Ops Tools 导出的 JSON 配置文件".to_string())
}

pub fn merge_or_replace_config(
    current: &AppConfig,
    incoming: SshWorkspaceConfig,
    mode: &str,
) -> (AppConfig, ImportSummary) {
    let incoming_projects_count = incoming.projects.len();
    let incoming_envs_count: usize = incoming
        .projects
        .iter()
        .map(|p| p.environments.len())
        .sum();

    let mut next = current.clone();
    if mode == "replace" {
        next.ssh = incoming;
    } else {
        // Merge by project id or project name; merge environments within matching projects
        for inc_proj in incoming.projects {
            if let Some(existing_proj) = next
                .ssh
                .projects
                .iter_mut()
                .find(|p| p.id == inc_proj.id || p.name.eq_ignore_ascii_case(&inc_proj.name))
            {
                existing_proj.description = inc_proj.description;
                existing_proj.color = inc_proj.color;
                existing_proj.exclusive_env_mode = inc_proj.exclusive_env_mode;
                existing_proj.updated_at = now_iso();

                for inc_env in inc_proj.environments {
                    if let Some(existing_env) = existing_proj
                        .environments
                        .iter_mut()
                        .find(|e| e.id == inc_env.id || e.name.eq_ignore_ascii_case(&inc_env.name))
                    {
                        *existing_env = inc_env;
                    } else {
                        existing_proj.environments.push(inc_env);
                    }
                }
            } else {
                next.ssh.projects.push(inc_proj);
            }
        }
    }

    normalize_config_paths(&mut next);
    let summary = ImportSummary {
        mode: mode.to_string(),
        projects_imported: incoming_projects_count,
        environments_imported: incoming_envs_count,
        total_projects: next.ssh.projects.len(),
    };
    (next, summary)
}

fn split_ssh_config_directive(line: &str) -> Option<(&str, &str)> {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return None;
    }
    // Support both `Key Value` and `Key=Value` (with optional spaces around `=`)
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

                            // Support simple trailing wildcard such as `config.d/*`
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
                // End active Host group when entering a Match block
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

/// Parse `~/.ssh/config` (including `Include`, `Key=Value`, and multi-alias `Host`) for one-click import.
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

/// Discover common private key files in `~/.ssh/` as portable `~/...` suggestions.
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
    use crate::models::{
        ForwardType, SshConnectionConfig, SshEnvironment, SshProject, TunnelRule,
    };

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
        assert_eq!(entries[0].user.as_deref(), Some("deploy"));
        assert_eq!(entries[0].identity_file.as_deref(), Some("~/.ssh/id_ed25519"));
        assert_eq!(entries[0].proxy_jump.as_deref(), Some("bastion.internal"));

        assert_eq!(entries[1].alias, "dev-web");
        assert_eq!(entries[1].host_name.as_deref(), Some("10.1.2.3"));

        assert_eq!(entries[2].alias, "prod");
        assert_eq!(entries[2].host_name.as_deref(), Some("10.9.9.9"));
        assert_eq!(entries[2].user.as_deref(), Some("root"));
    }

    #[test]
    fn merge_and_replace_import_work() {
        let env_dev = SshEnvironment {
            id: "env-1".into(),
            name: "dev".into(),
            tag: "dev".into(),
            description: String::new(),
            connection: SshConnectionConfig {
                host: "dev.example.com".into(),
                port: 22,
                username: "root".into(),
                identity_file: "~/.ssh/id_ed25519".into(),
                proxy_jump: String::new(),
                server_alive_interval: 30,
                server_alive_count_max: 3,
                strict_host_key_checking: "accept-new".into(),
                extra_args: vec![],
            },
            tunnels: vec![TunnelRule {
                id: "rule-1".into(),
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
            schema_version: CURRENT_SCHEMA_VERSION,
            updated_at: now_iso(),
            ssh: SshWorkspaceConfig {
                projects: vec![SshProject {
                    id: "proj-1".into(),
                    name: "Order".into(),
                    description: String::new(),
                    color: "emerald".into(),
                    exclusive_env_mode: true,
                    environments: vec![env_dev.clone()],
                    created_at: now_iso(),
                    updated_at: now_iso(),
                }],
            },
        };

        let mut env_test = env_dev;
        env_test.id = "env-2".into();
        env_test.name = "test".into();

        let incoming = SshWorkspaceConfig {
            projects: vec![SshProject {
                id: "proj-1".into(),
                name: "Order".into(),
                description: "updated".into(),
                color: "blue".into(),
                exclusive_env_mode: true,
                environments: vec![env_test],
                created_at: now_iso(),
                updated_at: now_iso(),
            }],
        };

        let (merged, summary) = merge_or_replace_config(&existing, incoming.clone(), "merge");
        assert_eq!(summary.total_projects, 1);
        assert_eq!(merged.ssh.projects[0].environments.len(), 2);

        let (replaced, _) = merge_or_replace_config(&existing, incoming, "replace");
        assert_eq!(replaced.ssh.projects[0].environments.len(), 1);
        assert_eq!(replaced.ssh.projects[0].environments[0].name, "test");
    }
}
