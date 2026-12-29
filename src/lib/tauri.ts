import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AppConfig,
  ConfigMetadata,
  DatabaseAsset,
  DbTestResult,
  ImportSummary,
  LogEntry,
  MachineMetricsSnapshot,
  MachineRuntimeState,
  ProjectBatchResult,
  SshConfigHostEntry,
} from "@/types/assets";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const FALLBACK_STORAGE_KEY = "ops_tools_dev_config_v2";

function loadFallbackConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppConfig;
      return {
        schemaVersion: 2,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        tags: parsed.tags ?? [],
        machines: parsed.machines ?? [],
        databases: parsed.databases ?? [],
        projects: parsed.projects ?? [],
      };
    }
  } catch {
    // ignore
  }
  return {
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
    tags: [],
    machines: [],
    databases: [],
    projects: [],
  };
}

function saveFallbackConfig(config: AppConfig): AppConfig {
  const next: AppConfig = {
    ...config,
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
  };
  localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function getAppConfig(): Promise<AppConfig> {
  if (!isTauriRuntime()) return loadFallbackConfig();
  return invoke<AppConfig>("get_app_config");
}

export async function saveAppConfig(config: AppConfig): Promise<AppConfig> {
  if (!isTauriRuntime()) return saveFallbackConfig(config);
  return invoke<AppConfig>("save_app_config", { config });
}

export async function getConfigInfo(): Promise<ConfigMetadata> {
  if (!isTauriRuntime()) {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY) || "{}";
    return {
      path: "browser://localStorage/ops_tools_dev_config_v2",
      exists: true,
      sizeBytes: new Blob([raw]).size,
      updatedAt: new Date().toISOString(),
      schemaVersion: 2,
    };
  }
  return invoke<ConfigMetadata>("get_config_info");
}

export async function getExportJson(maskSecrets = true): Promise<string> {
  if (!isTauriRuntime()) {
    const cfg = loadFallbackConfig();
    const dbs = maskSecrets
      ? cfg.databases.map((d) => ({ ...d, password: "" }))
      : cfg.databases;
    return JSON.stringify(
      {
        schemaVersion: 2,
        exportedAt: new Date().toISOString(),
        app: "ops-tools",
        tags: cfg.tags,
        machines: cfg.machines,
        databases: dbs,
        projects: cfg.projects,
      },
      null,
      2,
    );
  }
  return invoke<string>("get_export_json", { maskSecrets });
}

export async function exportConfigWithDialog(
  maskSecrets = true,
): Promise<string | null> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const defaultName = `ops-tools-config-${dateStr}.json`;

  if (!isTauriRuntime()) {
    const json = await getExportJson(maskSecrets);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = defaultName;
    a.click();
    URL.revokeObjectURL(url);
    return defaultName;
  }

  const selected = await save({
    title: "导出 Ops Tools 配置文件",
    defaultPath: defaultName,
    filters: [{ name: "JSON 配置文件", extensions: ["json"] }],
  });
  if (!selected) return null;
  return invoke<string>("export_config_file", {
    targetPath: selected,
    maskSecrets,
  });
}

export async function importConfigWithDialog(
  mode: "merge" | "replace",
): Promise<{ config: AppConfig; summary: ImportSummary } | null> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Tauri 桌面端或使用「粘贴 JSON 导入」功能");
  }
  const selected = await open({
    title: "选择要导入的 Ops Tools 配置文件",
    multiple: false,
    filters: [{ name: "JSON 配置文件", extensions: ["json"] }],
  });
  if (!selected || Array.isArray(selected)) return null;
  const [config, summary] = await invoke<[AppConfig, ImportSummary]>(
    "import_config_file",
    { sourcePath: selected, mode },
  );
  return { config, summary };
}

export async function importConfigFromJson(
  rawJson: string,
  mode: "merge" | "replace",
): Promise<{ config: AppConfig; summary: ImportSummary }> {
  if (!isTauriRuntime()) {
    const parsed = JSON.parse(rawJson);
    const incoming: AppConfig = {
      schemaVersion: 2,
      updatedAt: new Date().toISOString(),
      tags: parsed.tags ?? [],
      machines: parsed.machines ?? [],
      databases: parsed.databases ?? [],
      projects: parsed.projects ?? [],
    };
    const current = loadFallbackConfig();
    const next: AppConfig =
      mode === "replace"
        ? incoming
        : {
            ...current,
            tags: [...current.tags, ...incoming.tags],
            machines: [...current.machines, ...incoming.machines],
            databases: [...current.databases, ...incoming.databases],
            projects: [...current.projects, ...incoming.projects],
          };
    const saved = saveFallbackConfig(next);
    return {
      config: saved,
      summary: {
        mode,
        tagsImported: incoming.tags.length,
        machinesImported: incoming.machines.length,
        databasesImported: incoming.databases.length,
        projectsImported: incoming.projects.length,
      },
    };
  }
  const [config, summary] = await invoke<[AppConfig, ImportSummary]>(
    "import_config_json",
    { rawJson, mode },
  );
  return { config, summary };
}

export async function revealConfigFile(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("reveal_config_file");
}

export async function pickLocalFile(title = "选择文件"): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({ title, multiple: false });
  if (!selected || Array.isArray(selected)) return null;
  return invoke<string>("normalize_path", { path: selected });
}

export async function listSystemSshHosts(): Promise<SshConfigHostEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SshConfigHostEntry[]>("list_system_ssh_hosts");
}

export async function listLocalSshKeys(): Promise<string[]> {
  if (!isTauriRuntime()) return ["~/.ssh/id_ed25519", "~/.ssh/id_rsa"];
  return invoke<string[]>("list_local_ssh_keys");
}

export async function getTunnelStates(): Promise<MachineRuntimeState[]> {
  if (!isTauriRuntime()) return [];
  return invoke<MachineRuntimeState[]>("get_tunnel_states");
}

export async function getTunnelLogs(machineId: string): Promise<LogEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LogEntry[]>("get_tunnel_logs", { machineId });
}

export async function clearTunnelLogs(machineId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("clear_tunnel_logs", { machineId });
}

export async function startSshMachine(
  machineId: string,
  disabledTunnelIds?: string[],
): Promise<MachineRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式下无法执行真实 SSH，请通过 Tauri 桌面端运行");
  }
  return invoke<MachineRuntimeState>("start_ssh_machine", {
    machineId,
    disabledTunnelIds,
  });
}

export async function stopSshMachine(
  machineId: string,
): Promise<MachineRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式");
  }
  return invoke<MachineRuntimeState>("stop_ssh_machine", { machineId });
}

export async function restartSshMachine(
  machineId: string,
  disabledTunnelIds?: string[],
): Promise<MachineRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式");
  }
  return invoke<MachineRuntimeState>("restart_ssh_machine", {
    machineId,
    disabledTunnelIds,
  });
}

export async function startProjectTunnels(
  projectId: string,
  tagId?: string | null,
): Promise<ProjectBatchResult> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览模式下无法执行真实 SSH，请通过 Tauri 桌面端运行");
  }
  return invoke<ProjectBatchResult>("start_project_tunnels", {
    projectId,
    tagId: tagId || null,
  });
}

export async function stopProjectTunnels(projectId: string): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("stop_project_tunnels", { projectId });
}

export async function stopMachinesBatch(machineIds: string[]): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("stop_machines_batch", { machineIds });
}

export async function stopAllTunnels(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("stop_all_tunnels");
}

export async function getMachineMetrics(
  machineId: string,
): Promise<MachineMetricsSnapshot> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Tauri 桌面端连接真实 SSH 主机采集机器状态");
  }
  return invoke<MachineMetricsSnapshot>("get_machine_metrics", { machineId });
}

export async function testDbConnection(
  database: DatabaseAsset,
): Promise<DbTestResult> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Tauri 桌面端测试真实数据库连接");
  }
  return invoke<DbTestResult>("test_db_connection", { database });
}

export async function hideWindowToTray(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("hide_window_to_tray");
}

export async function quitApp(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("quit_app");
}

export async function listenSshStateChanged(
  cb: (state: MachineRuntimeState) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<MachineRuntimeState>("ssh-state-changed", (event) =>
    cb(event.payload),
  );
}

export async function listenSshLog(
  cb: (entry: LogEntry) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<LogEntry>("ssh-log", (event) => cb(event.payload));
}
