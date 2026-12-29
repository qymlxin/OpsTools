export type ForwardType = "local" | "remote" | "dynamic";

export type TunnelStatus = "stopped" | "starting" | "running" | "error";

export type EnvTag = "dev" | "test" | "staging" | "prod" | "custom";

export type ProjectColor =
  | "emerald"
  | "blue"
  | "violet"
  | "amber"
  | "rose"
  | "cyan";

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

export interface SshEnvironment {
  id: string;
  name: string;
  tag: EnvTag | string;
  description: string;
  connection: SshConnectionConfig;
  tunnels: TunnelRule[];
  createdAt: string;
  updatedAt: string;
}

export interface SshProject {
  id: string;
  name: string;
  description: string;
  color: ProjectColor | string;
  exclusiveEnvMode: boolean;
  environments: SshEnvironment[];
  createdAt: string;
  updatedAt: string;
}

export interface SshWorkspaceConfig {
  projects: SshProject[];
}

export interface AppConfig {
  schemaVersion: number;
  updatedAt: string;
  ssh: SshWorkspaceConfig;
}

export interface EnvRuntimeState {
  projectId: string;
  envId: string;
  status: TunnelStatus;
  pid: number | null;
  startedAt: string | null;
  lastError: string | null;
  commandPreview: string;
  activePorts: number[];
}

export interface LogEntry {
  timestamp: string;
  envId: string;
  level: "info" | "warn" | "error" | "ssh" | string;
  message: string;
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
  projectsImported: number;
  environmentsImported: number;
  totalProjects: number;
}
