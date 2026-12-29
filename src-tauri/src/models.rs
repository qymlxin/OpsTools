use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

pub const CURRENT_SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default = "now_iso")]
    pub updated_at: String,
    #[serde(default)]
    pub ssh: SshWorkspaceConfig,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SCHEMA_VERSION,
            updated_at: now_iso(),
            ssh: SshWorkspaceConfig::default(),
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshWorkspaceConfig {
    #[serde(default)]
    pub projects: Vec<SshProject>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshProject {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_project_color")]
    pub color: String,
    /// When enabled, starting an environment automatically stops other active environments in this project.
    #[serde(default = "default_true")]
    pub exclusive_env_mode: bool,
    #[serde(default)]
    pub environments: Vec<SshEnvironment>,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshEnvironment {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default = "default_env_tag")]
    pub tag: String,
    #[serde(default)]
    pub description: String,
    pub connection: SshConnectionConfig,
    #[serde(default)]
    pub tunnels: Vec<TunnelRule>,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshConnectionConfig {
    pub host: String,
    #[serde(default = "default_ssh_port")]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub identity_file: String,
    #[serde(default)]
    pub proxy_jump: String,
    #[serde(default = "default_alive_interval")]
    pub server_alive_interval: u32,
    #[serde(default = "default_alive_count")]
    pub server_alive_count_max: u32,
    #[serde(default = "default_strict_host_key")]
    pub strict_host_key_checking: String,
    #[serde(default)]
    pub extra_args: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ForwardType {
    Local,
    Remote,
    Dynamic,
}

impl Default for ForwardType {
    fn default() -> Self {
        Self::Local
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TunnelRule {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub forward_type: ForwardType,
    #[serde(default = "default_local_bind")]
    pub local_bind: String,
    pub local_port: u16,
    #[serde(default = "default_remote_host")]
    pub remote_host: String,
    #[serde(default)]
    pub remote_port: u16,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum TunnelStatus {
    Stopped,
    Starting,
    Running,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EnvRuntimeState {
    pub project_id: String,
    pub env_id: String,
    pub status: TunnelStatus,
    pub pid: Option<u32>,
    pub started_at: Option<String>,
    pub last_error: Option<String>,
    pub command_preview: String,
    pub active_ports: Vec<u16>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LogEntry {
    pub timestamp: String,
    pub env_id: String,
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigMetadata {
    pub path: String,
    pub exists: bool,
    pub size_bytes: u64,
    pub updated_at: Option<String>,
    pub schema_version: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshConfigHostEntry {
    pub alias: String,
    pub host_name: Option<String>,
    pub user: Option<String>,
    pub port: Option<u16>,
    pub identity_file: Option<String>,
    pub proxy_jump: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportBundle {
    pub schema_version: u32,
    pub exported_at: String,
    pub app: String,
    pub ssh: SshWorkspaceConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub mode: String,
    pub projects_imported: usize,
    pub environments_imported: usize,
    pub total_projects: usize,
}

pub fn default_schema_version() -> u32 {
    CURRENT_SCHEMA_VERSION
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

pub fn new_id() -> String {
    Uuid::new_v4().to_string()
}

fn default_true() -> bool {
    true
}

fn default_project_color() -> String {
    "emerald".to_string()
}

fn default_env_tag() -> String {
    "dev".to_string()
}

fn default_ssh_port() -> u16 {
    22
}

fn default_alive_interval() -> u32 {
    30
}

fn default_alive_count() -> u32 {
    3
}

fn default_strict_host_key() -> String {
    "accept-new".to_string()
}

fn default_local_bind() -> String {
    "127.0.0.1".to_string()
}

fn default_remote_host() -> String {
    "127.0.0.1".to_string()
}
