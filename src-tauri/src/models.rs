use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use uuid::Uuid;

pub const CURRENT_SCHEMA_VERSION: u32 = 2;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppConfig {
    #[serde(default = "default_schema_version")]
    pub schema_version: u32,
    #[serde(default = "now_iso")]
    pub updated_at: String,
    #[serde(default)]
    pub tags: Vec<Tag>,
    #[serde(default)]
    pub machines: Vec<SshMachine>,
    #[serde(default)]
    pub databases: Vec<DatabaseAsset>,
    #[serde(default)]
    pub projects: Vec<Project>,
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            schema_version: CURRENT_SCHEMA_VERSION,
            updated_at: now_iso(),
            tags: Vec::new(),
            machines: Vec::new(),
            databases: Vec::new(),
            projects: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default = "default_tag_color")]
    pub color: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub sort_order: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshMachine {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tag_ids: Vec<String>,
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

// ==================== Database Assets (Navicat-inspired) ====================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DatabaseType {
    Mysql,
    Mariadb,
    Postgresql,
    Redis,
    Mongodb,
    Sqlite,
    Sqlserver,
    Oracle,
    Clickhouse,
    Oceanbase,
    Polardb,
}

impl Default for DatabaseType {
    fn default() -> Self {
        Self::Mysql
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DbSshTunnelMode {
    Machine,
    Custom,
}

impl Default for DbSshTunnelMode {
    fn default() -> Self {
        Self::Machine
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbSshTunnelConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub mode: DbSshTunnelMode,
    /// When mode == "machine", reuse an existing SshMachine asset as jump host
    #[serde(default)]
    pub machine_id: String,
    /// When mode == "custom", specify standalone SSH parameters
    #[serde(default)]
    pub host: String,
    #[serde(default = "default_ssh_port")]
    pub port: u16,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub identity_file: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbSslConfig {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_ssl_mode")]
    pub mode: String,
    #[serde(default)]
    pub ca_cert: String,
    #[serde(default)]
    pub client_cert: String,
    #[serde(default)]
    pub client_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbAdvancedConfig {
    #[serde(default = "default_db_timeout")]
    pub connect_timeout_secs: u32,
    #[serde(default)]
    pub read_only: bool,
    #[serde(default)]
    pub charset: String,
    #[serde(default)]
    pub schema: String,
    #[serde(default)]
    pub auth_source: String,
    #[serde(default)]
    pub replica_set: String,
    #[serde(default)]
    pub service_name: String,
    #[serde(default)]
    pub tenant: String,
    #[serde(default)]
    pub extra_params: HashMap<String, String>,
}

impl Default for DbAdvancedConfig {
    fn default() -> Self {
        Self {
            connect_timeout_secs: default_db_timeout(),
            read_only: false,
            charset: String::new(),
            schema: String::new(),
            auth_source: String::new(),
            replica_set: String::new(),
            service_name: String::new(),
            tenant: String::new(),
            extra_params: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseAsset {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub db_type: DatabaseType,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub tag_ids: Vec<String>,
    #[serde(default = "default_local_bind")]
    pub host: String,
    #[serde(default = "default_mysql_port")]
    pub port: u16,
    #[serde(default)]
    pub database: String,
    #[serde(default)]
    pub file_path: String,
    #[serde(default)]
    pub username: String,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub ssh_tunnel: DbSshTunnelConfig,
    #[serde(default)]
    pub ssl: DbSslConfig,
    #[serde(default)]
    pub advanced: DbAdvancedConfig,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DbTestResult {
    pub success: bool,
    pub latency_ms: u64,
    pub server_info: Option<String>,
    pub message: String,
    pub via_ssh_tunnel: bool,
}

// ==================== Projects (Orchestration) ====================

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMachineBinding {
    pub machine_id: String,
    #[serde(default = "default_true")]
    pub auto_start: bool,
    #[serde(default)]
    pub disabled_tunnel_ids: Vec<String>,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectDatabaseBinding {
    pub database_id: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_tag_color")]
    pub color: String,
    #[serde(default = "default_true")]
    pub exclusive_tag_mode: bool,
    #[serde(default)]
    pub machine_bindings: Vec<ProjectMachineBinding>,
    #[serde(default)]
    pub database_bindings: Vec<ProjectDatabaseBinding>,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

// ==================== Runtime State & Logs ====================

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
pub struct MachineRuntimeState {
    pub machine_id: String,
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
    pub machine_id: String,
    pub level: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectBatchResult {
    pub started_ids: Vec<String>,
    pub stopped_ids: Vec<String>,
    pub errors: Vec<String>,
}

// ==================== HexHub-style Machine Monitor ====================

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub hostname: String,
    pub os_name: String,
    pub kernel: String,
    pub arch: String,
    pub uptime_secs: u64,
    pub cpu_model: String,
    pub cpu_cores: u32,
    pub ip_addrs: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuMetrics {
    pub usage_percent: f64,
    pub user_percent: f64,
    pub system_percent: f64,
    pub iowait_percent: f64,
    pub load_1: f64,
    pub load_5: f64,
    pub load_15: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryMetrics {
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub cached_bytes: u64,
    pub usage_percent: f64,
    pub swap_total_bytes: u64,
    pub swap_used_bytes: u64,
    pub swap_percent: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskMountMetric {
    pub filesystem: String,
    pub mount_point: String,
    pub total_bytes: u64,
    pub used_bytes: u64,
    pub available_bytes: u64,
    pub usage_percent: f64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkInterfaceMetric {
    pub interface: String,
    pub rx_bytes_per_sec: u64,
    pub tx_bytes_per_sec: u64,
    pub rx_total_bytes: u64,
    pub tx_total_bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessMetric {
    pub pid: u32,
    pub user: String,
    pub cpu_percent: f64,
    pub mem_percent: f64,
    pub command: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MachineMetricsSnapshot {
    pub machine_id: String,
    pub collected_at: String,
    pub rtt_ms: u64,
    pub system: SystemInfo,
    pub cpu: CpuMetrics,
    pub memory: MemoryMetrics,
    pub disks: Vec<DiskMountMetric>,
    pub networks: Vec<NetworkInterfaceMetric>,
    pub top_processes: Vec<ProcessMetric>,
}

// ==================== Metadata / Import / Export ====================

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
    #[serde(default)]
    pub tags: Vec<Tag>,
    #[serde(default)]
    pub machines: Vec<SshMachine>,
    #[serde(default)]
    pub databases: Vec<DatabaseAsset>,
    #[serde(default)]
    pub projects: Vec<Project>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub mode: String,
    pub tags_imported: usize,
    pub machines_imported: usize,
    pub databases_imported: usize,
    pub projects_imported: usize,
}

// ==================== Legacy v1 Schema (for automatic migration) ====================

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyAppConfigV1 {
    #[allow(dead_code)]
    #[serde(default)]
    pub schema_version: u32,
    pub ssh: LegacySshWorkspaceV1,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacySshWorkspaceV1 {
    #[serde(default)]
    pub projects: Vec<LegacySshProjectV1>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacySshProjectV1 {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "default_tag_color")]
    pub color: String,
    #[serde(default = "default_true")]
    pub exclusive_env_mode: bool,
    #[serde(default)]
    pub environments: Vec<LegacySshEnvironmentV1>,
    #[serde(default = "now_iso")]
    pub created_at: String,
    #[serde(default = "now_iso")]
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacySshEnvironmentV1 {
    #[serde(default = "new_id")]
    pub id: String,
    pub name: String,
    #[serde(default)]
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

// ==================== Defaults ====================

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

fn default_tag_color() -> String {
    "#3b82f6".to_string()
}

fn default_ssh_port() -> u16 {
    22
}

fn default_mysql_port() -> u16 {
    3306
}

fn default_db_timeout() -> u32 {
    10
}

fn default_ssl_mode() -> String {
    "prefer".to_string()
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
