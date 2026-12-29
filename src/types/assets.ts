export type ForwardType = "local" | "remote" | "dynamic";
export type TunnelStatus = "stopped" | "starting" | "running" | "error";

export type DatabaseType =
  | "mysql"
  | "mariadb"
  | "postgresql"
  | "redis"
  | "mongodb"
  | "sqlite"
  | "sqlserver"
  | "oracle"
  | "clickhouse"
  | "oceanbase"
  | "polardb";

export type DbSshTunnelMode = "machine" | "custom";

export interface Tag {
  id: string;
  name: string;
  color: string;
  description: string;
  sortOrder: number;
}

export interface TunnelRule {
  id: string;
  name: string;
  enabled: boolean;
  forwardType: ForwardType;
  localBind: string;
  localPort: number;
  remoteHost: string;
  remotePort: number;
}

export interface SshConnectionConfig {
  host: string;
  port: number;
  username: string;
  identityFile: string;
  proxyJump: string;
  serverAliveInterval: number;
  serverAliveCountMax: number;
  strictHostKeyChecking: string;
  extraArgs: string[];
}

export interface SshMachine {
  id: string;
  name: string;
  description: string;
  tagIds: string[];
  connection: SshConnectionConfig;
  tunnels: TunnelRule[];
  createdAt: string;
  updatedAt: string;
}

export interface DbSshTunnelConfig {
  enabled: boolean;
  mode: DbSshTunnelMode;
  machineId: string;
  host: string;
  port: number;
  username: string;
  identityFile: string;
}

export interface DbSslConfig {
  enabled: boolean;
  mode: string;
  caCert: string;
  clientCert: string;
  clientKey: string;
}

export interface DbAdvancedConfig {
  connectTimeoutSecs: number;
  readOnly: boolean;
  charset: string;
  schema: string;
  authSource: string;
  replicaSet: string;
  serviceName: string;
  tenant: string;
  extraParams: Record<string, string>;
}

export interface DatabaseAsset {
  id: string;
  name: string;
  dbType: DatabaseType;
  description: string;
  tagIds: string[];
  host: string;
  port: number;
  database: string;
  filePath: string;
  username: string;
  password: string;
  sshTunnel: DbSshTunnelConfig;
  ssl: DbSslConfig;
  advanced: DbAdvancedConfig;
  createdAt: string;
  updatedAt: string;
}

export interface DbTestResult {
  success: boolean;
  latencyMs: number;
  serverInfo: string | null;
  message: string;
  viaSshTunnel: boolean;
}

export interface ProjectMachineBinding {
  machineId: string;
  autoStart: boolean;
  disabledTunnelIds: string[];
  note: string;
}

export interface ProjectDatabaseBinding {
  databaseId: string;
  note: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  exclusiveTagMode: boolean;
  machineBindings: ProjectMachineBinding[];
  databaseBindings: ProjectDatabaseBinding[];
  createdAt: string;
  updatedAt: string;
}

export interface AppConfig {
  schemaVersion: number;
  updatedAt: string;
  tags: Tag[];
  machines: SshMachine[];
  databases: DatabaseAsset[];
  projects: Project[];
}

export interface MachineRuntimeState {
  machineId: string;
  status: TunnelStatus;
  pid: number | null;
  startedAt: string | null;
  lastError: string | null;
  commandPreview: string;
  activePorts: number[];
}

export interface LogEntry {
  timestamp: string;
  machineId: string;
  level: string;
  message: string;
}

export interface ProjectBatchResult {
  startedIds: string[];
  stoppedIds: string[];
  errors: string[];
}

export interface SystemInfo {
  hostname: string;
  osName: string;
  kernel: string;
  arch: string;
  uptimeSecs: number;
  cpuModel: string;
  cpuCores: number;
  ipAddrs: string[];
}

export interface CpuMetrics {
  usagePercent: number;
  userPercent: number;
  systemPercent: number;
  iowaitPercent: number;
  load1: number;
  load5: number;
  load15: number;
}

export interface MemoryMetrics {
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  cachedBytes: number;
  usagePercent: number;
  swapTotalBytes: number;
  swapUsedBytes: number;
  swapPercent: number;
}

export interface DiskMountMetric {
  filesystem: string;
  mountPoint: string;
  totalBytes: number;
  usedBytes: number;
  availableBytes: number;
  usagePercent: number;
}

export interface NetworkInterfaceMetric {
  interface: string;
  rxBytesPerSec: number;
  txBytesPerSec: number;
  rxTotalBytes: number;
  txTotalBytes: number;
}

export interface ProcessMetric {
  pid: number;
  user: string;
  cpuPercent: number;
  memPercent: number;
  command: string;
}

export interface MachineMetricsSnapshot {
  machineId: string;
  collectedAt: string;
  rttMs: number;
  system: SystemInfo;
  cpu: CpuMetrics;
  memory: MemoryMetrics;
  disks: DiskMountMetric[];
  networks: NetworkInterfaceMetric[];
  topProcesses: ProcessMetric[];
}

export interface ConfigMetadata {
  path: string;
  exists: boolean;
  sizeBytes: number;
  updatedAt: string | null;
  schemaVersion: number;
}

export interface SshConfigHostEntry {
  alias: string;
  hostName: string | null;
  user: string | null;
  port: number | null;
  identityFile: string | null;
  proxyJump: string | null;
}

export interface ImportSummary {
  mode: string;
  tagsImported: number;
  machinesImported: number;
  databasesImported: number;
  projectsImported: number;
}
