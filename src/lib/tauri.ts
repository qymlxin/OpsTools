import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AppConfig,
  ConfigMetadata,
  EnvRuntimeState,
  ImportSummary,
  LogEntry,
  SshConfigHostEntry,
} from "@/types/ssh";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const FALLBACK_STORAGE_KEY = "ops_tools_dev_config_v1";

function loadFallbackConfig(): AppConfig {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AppConfig;
  } catch {
    // ignore
  }
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    ssh: { projects: [] },
  };
}

function saveFallbackConfig(config: AppConfig): AppConfig {
  const next: AppConfig = {
    ...config,
    schemaVersion: 1,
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
      path: "browser://localStorage/ops_tools_dev_config_v1",
      exists: true,
      sizeBytes: new Blob([raw]).size,
      updatedAt: new Date().toISOString(),
      schemaVersion: 1,
    };
  }
  return invoke<ConfigMetadata>("get_config_info");
}

export async function getExportJson(): Promise<string> {
  if (!isTauriRuntime()) {
    const cfg = loadFallbackConfig();
    return JSON.stringify(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        app: "ops-tools",
        ssh: cfg.ssh,
      },
      null,
      2,
    );
  }
  return invoke<string>("get_export_json");
}

export async function exportConfigWithDialog(): Promise<string | null> {
  const dateStr = new Date().toISOString().slice(0, 10);
  const defaultName = `ops-tools-config-${dateStr}.json`;

  if (!isTauriRuntime()) {
    const json = await getExportJson();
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
  return invoke<string>("export_config_file", { targetPath: selected });
}

export async function importConfigWithDialog(
  mode: "merge" | "replace",
): Promise<{ config: AppConfig; summary: ImportSummary } | null> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Tauri 桌面端或使用“粘贴 JSON 导入”功能导入配置");
  }
  const selected = await open({
    title: "选择要导入的 Ops Tools 配置文件",
    multiple: false,
    filters: [{ name: "JSON 配置文件", extensions: ["json"] }],
  });
  if (!selected || Array.isArray(selected)) return null;
  const [config, summary] = await invoke<[AppConfig, ImportSummary]>(
    "import_config_file",
    {
      sourcePath: selected,
      mode,
    },
  );
  return { config, summary };
}

export async function importConfigFromJson(
  rawJson: string,
  mode: "merge" | "replace",
): Promise<{ config: AppConfig; summary: ImportSummary }> {
  if (!isTauriRuntime()) {
    const parsed = JSON.parse(rawJson);
    const incoming = parsed.ssh ?? parsed;
    const current = loadFallbackConfig();
    const nextProjects =
      mode === "replace"
        ? incoming.projects || []
        : [...current.ssh.projects, ...(incoming.projects || [])];
    const saved = saveFallbackConfig({ ...current, ssh: { projects: nextProjects } });
    return {
      config: saved,
      summary: {
        mode,
        projectsImported: (incoming.projects || []).length,
        environmentsImported: (incoming.projects || []).reduce(
          (acc: number, p: { environments?: unknown[] }) =>
            acc + (p.environments?.length || 0),
          0,
        ),
        totalProjects: saved.ssh.projects.length,
      },
    };
  }
  const [config, summary] = await invoke<[AppConfig, ImportSummary]>(
    "import_config_json",
    {
      rawJson,
      mode,
    },
  );
  return { config, summary };
}

export async function revealConfigFile(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("reveal_config_file");
}

export async function pickIdentityFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    title: "选择 SSH 私钥文件",
    multiple: false,
  });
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

export async function getTunnelStates(): Promise<EnvRuntimeState[]> {
  if (!isTauriRuntime()) return [];
  return invoke<EnvRuntimeState[]>("get_tunnel_states");
}

export async function getTunnelLogs(envId: string): Promise<LogEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LogEntry[]>("get_tunnel_logs", { envId });
}

export async function clearTunnelLogs(envId: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("clear_tunnel_logs", { envId });
}

export async function startSshEnv(
  projectId: string,
  envId: string,
): Promise<EnvRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("当前为浏览器预览模式，请通过 `npm run tauri dev` 启动桌面端以执行真实 SSH 隧道");
  }
  return invoke<EnvRuntimeState>("start_ssh_env", { projectId, envId });
}

export async function stopSshEnv(envId: string): Promise<EnvRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("当前为浏览器预览模式");
  }
  return invoke<EnvRuntimeState>("stop_ssh_env", { envId });
}

export async function switchSshEnv(
  projectId: string,
  targetEnvId: string,
): Promise<EnvRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("当前为浏览器预览模式，请通过 `npm run tauri dev` 启动桌面端以切换真实 SSH 隧道");
  }
  return invoke<EnvRuntimeState>("switch_ssh_env", { projectId, targetEnvId });
}

export async function restartSshEnv(
  projectId: string,
  envId: string,
): Promise<EnvRuntimeState> {
  if (!isTauriRuntime()) {
    throw new Error("当前为浏览器预览模式，请通过 `npm run tauri dev` 启动桌面端以重启真实 SSH 隧道");
  }
  return invoke<EnvRuntimeState>("restart_ssh_env", { projectId, envId });
}

export async function stopProjectTunnels(projectId: string): Promise<number> {
  if (!isTauriRuntime()) return 0;
  return invoke<number>("stop_project_tunnels", { projectId });
}

export async function stopAllTunnels(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("stop_all_tunnels");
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
  cb: (state: EnvRuntimeState) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<EnvRuntimeState>("ssh-state-changed", (event) => cb(event.payload));
}

export async function listenSshLog(
  cb: (entry: LogEntry) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<LogEntry>("ssh-log", (event) => cb(event.payload));
}
