import { useCallback, useEffect, useState } from "react";
import {
  Boxes,
  EyeOff,
  FolderUp,
  Moon,
  Power,
  Server,
  Sun,
  Terminal,
} from "lucide-react";
import {
  ConfirmDialog,
  ToastProvider,
  Tooltip,
  TooltipProvider,
  useToast,
} from "@/components/ui/primitives";
import { AssetManagerView } from "@/components/assets/AssetManagerView";
import type { AssetSelection } from "@/components/assets/AssetTreeSidebar";
import { ProjectManagerView } from "@/components/projects/ProjectManagerView";
import { ConfigTransferDialog } from "@/components/common/ConfigTransferDialog";
import {
  clearTunnelLogs,
  getAppConfig,
  getTunnelLogs,
  getTunnelStates,
  hideWindowToTray,
  isTauriRuntime,
  listenSshLog,
  listenSshStateChanged,
  quitApp,
  restartSshMachine,
  saveAppConfig,
  startProjectTunnels,
  startSshMachine,
  stopAllTunnels,
  stopMachinesBatch,
  stopProjectTunnels,
  stopSshMachine,
} from "@/lib/tauri";
import { cn } from "@/lib/utils";
import type {
  AppConfig,
  ImportSummary,
  LogEntry,
  MachineRuntimeState,
} from "@/types/assets";

type ModuleId = "assets" | "projects";

function AppShell() {
  const { notify } = useToast();
  const [activeModule, setActiveModule] = useState<ModuleId>("assets");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("ops_tools_theme");
    return saved === "light" ? "light" : "dark";
  });

  const [config, setConfig] = useState<AppConfig>({
    schemaVersion: 2,
    updatedAt: new Date().toISOString(),
    tags: [],
    machines: [],
    databases: [],
    projects: [],
  });
  const [loaded, setLoaded] = useState(false);
  const [runtimeStates, setRuntimeStates] = useState<
    Record<string, MachineRuntimeState>
  >({});
  const [logsByMachine, setLogsByMachine] = useState<
    Record<string, LogEntry[]>
  >({});
  const [transferOpen, setTransferOpen] = useState(false);
  const [quitConfirmOpen, setQuitConfirmOpen] = useState(false);

  // Cross-module navigation bridges
  const [externalAssetSel, setExternalAssetSel] =
    useState<AssetSelection | null>(null);
  const [externalProjectId, setExternalProjectId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("ops_tools_theme", theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    Promise.all([getAppConfig(), getTunnelStates()])
      .then(([cfg, states]) => {
        if (!active) return;
        setConfig(cfg);
        const stateMap: Record<string, MachineRuntimeState> = {};
        for (const st of states) {
          stateMap[st.machineId] = st;
        }
        setRuntimeStates(stateMap);
        setLoaded(true);
      })
      .catch((e) => {
        notify(`初始化加载配置失败: ${String(e)}`, "error");
        setLoaded(true);
      });

    let unlistenState: (() => void) | undefined;
    let unlistenLog: (() => void) | undefined;

    listenSshStateChanged((state) => {
      setRuntimeStates((prev) => ({ ...prev, [state.machineId]: state }));
    }).then((fn) => {
      unlistenState = fn;
    });

    listenSshLog((entry) => {
      setLogsByMachine((prev) => {
        const current = prev[entry.machineId] ?? [];
        const next = [...current, entry].slice(-300);
        return { ...prev, [entry.machineId]: next };
      });
    }).then((fn) => {
      unlistenLog = fn;
    });

    return () => {
      active = false;
      unlistenState?.();
      unlistenLog?.();
    };
  }, [notify]);

  const handleSaveConfig = useCallback(async (next: AppConfig) => {
    const saved = await saveAppConfig(next);
    setConfig(saved);
  }, []);

  const handleStartMachine = useCallback(
    async (machineId: string, disabledTunnelIds?: string[]) => {
      try {
        const st = await startSshMachine(machineId, disabledTunnelIds);
        setRuntimeStates((prev) => ({ ...prev, [st.machineId]: st }));
      } catch (e) {
        notify(String(e), "error");
      }
    },
    [notify],
  );

  const handleStopMachine = useCallback(
    async (machineId: string) => {
      try {
        const st = await stopSshMachine(machineId);
        setRuntimeStates((prev) => ({ ...prev, [st.machineId]: st }));
      } catch (e) {
        notify(String(e), "error");
      }
    },
    [notify],
  );

  const handleRestartMachine = useCallback(
    async (machineId: string, disabledTunnelIds?: string[]) => {
      try {
        const st = await restartSshMachine(machineId, disabledTunnelIds);
        setRuntimeStates((prev) => ({ ...prev, [st.machineId]: st }));
        notify("正在重启 SSH 隧道...", "info");
      } catch (e) {
        notify(String(e), "error");
      }
    },
    [notify],
  );

  const handleStartProject = useCallback(
    async (projectId: string, tagId?: string | null) => {
      try {
        const res = await startProjectTunnels(projectId, tagId);
        const states = await getTunnelStates();
        const map: Record<string, MachineRuntimeState> = {};
        for (const st of states) map[st.machineId] = st;
        setRuntimeStates(map);

        if (res.errors.length > 0) {
          notify(
            `已启动 ${res.startedIds.length} 台，失败 ${res.errors.length} 台：${res.errors[0]}`,
            "error",
          );
        } else {
          notify(`项目已一键启动 ${res.startedIds.length} 台机器隧道`);
        }
      } catch (e) {
        notify(String(e), "error");
      }
    },
    [notify],
  );

  const handleStopProject = useCallback(
    async (projectId: string) => {
      try {
        const stopped = await stopProjectTunnels(projectId);
        if (stopped > 0) notify(`已停止该项目下的 ${stopped} 台机器隧道`);
      } catch (e) {
        notify(String(e), "error");
      }
    },
    [notify],
  );

  const handleStopMachinesBatch = useCallback(
    async (machineIds: string[]) => {
      try {
        const stopped = await stopMachinesBatch(machineIds);
        if (stopped > 0) notify(`已停止 ${stopped} 台机器隧道`);
      } catch (e) {
        notify(String(e), "error");
      }
    },
    [notify],
  );

  const handleStopAll = useCallback(async () => {
    try {
      await stopAllTunnels();
      const states = await getTunnelStates();
      const map: Record<string, MachineRuntimeState> = {};
      for (const st of states) map[st.machineId] = st;
      setRuntimeStates(map);
      notify("已停止所有运行中的 SSH 隧道");
    } catch (e) {
      notify(String(e), "error");
    }
  }, [notify]);

  const handleOpenLogMachine = useCallback(async (machineId: string) => {
    const logs = await getTunnelLogs(machineId);
    setLogsByMachine((prev) => ({ ...prev, [machineId]: logs }));
  }, []);

  const handleClearLogs = useCallback(async (machineId: string) => {
    await clearTunnelLogs(machineId);
    setLogsByMachine((prev) => ({ ...prev, [machineId]: [] }));
  }, []);

  const handleConfigImported = useCallback(
    (nextCfg: AppConfig, summary: ImportSummary) => {
      setConfig(nextCfg);
      notify(
        `导入成功（${summary.mode === "replace" ? "覆盖" : "合并"}：${summary.tagsImported} TAG · ${summary.machinesImported} SSH · ${summary.databasesImported} DB · ${summary.projectsImported} 项目）`,
      );
    },
    [notify],
  );

  const runningCount = Object.values(runtimeStates).filter(
    (s) => s.status === "running" || s.status === "starting",
  ).length;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg-app)] text-[var(--text-primary)]">
      {/* Far-left Slim Icon Rail */}
      <nav className="w-12 shrink-0 flex flex-col items-center justify-between py-3 bg-[var(--bg-sidebar)] border-r border-[var(--border)]">
        <div className="flex flex-col items-center gap-1.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center mb-2 text-white"
            style={{
              background: "linear-gradient(145deg, #2563eb 0%, #0d9488 100%)",
            }}
            title="Ops Tools"
          >
            <Terminal className="w-4 h-4" />
          </div>

          <Tooltip content="资产目录（SSH / 数据库）" side="right">
            <button
              type="button"
              onClick={() => setActiveModule("assets")}
              className={cn(
                "relative w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                activeModule === "assets"
                  ? "bg-[var(--bg-selected)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              )}
            >
              <Server className="w-[17px] h-[17px]" />
              {runningCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-[14px] h-3.5 px-1 rounded-full bg-[var(--success)] text-white text-[9.5px] font-mono font-bold flex items-center justify-center">
                  {runningCount}
                </span>
              )}
            </button>
          </Tooltip>

          <Tooltip content="项目管理" side="right">
            <button
              type="button"
              onClick={() => setActiveModule("projects")}
              className={cn(
                "w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer",
                activeModule === "projects"
                  ? "bg-[var(--bg-selected)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              )}
            >
              <Boxes className="w-[17px] h-[17px]" />
            </button>
          </Tooltip>
        </div>

        <div className="flex flex-col items-center gap-1">
          <Tooltip content="配置迁移" side="right">
            <button
              type="button"
              onClick={() => setTransferOpen(true)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <FolderUp className="w-4 h-4" />
            </button>
          </Tooltip>

          <Tooltip
            content={theme === "dark" ? "浅色模式" : "深色模式"}
            side="right"
          >
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </Tooltip>

          {isTauriRuntime() && (
            <>
              <div className="w-4 h-px bg-[var(--border)] my-1" />
              <Tooltip content="隐藏到状态栏" side="right">
                <button
                  type="button"
                  onClick={() => hideWindowToTray()}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <EyeOff className="w-4 h-4" />
                </button>
              </Tooltip>

              <Tooltip content="退出" side="right">
                <button
                  type="button"
                  onClick={() => {
                    if (runningCount > 0) setQuitConfirmOpen(true);
                    else quitApp();
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] cursor-pointer"
                >
                  <Power className="w-4 h-4" />
                </button>
              </Tooltip>
            </>
          )}
        </div>
      </nav>

      {/* Active Module Stage */}
      <div className="flex-1 flex min-w-0 h-full overflow-hidden">
        {!loaded ? (
          <div className="flex-1 flex items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="w-4 h-4 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
            正在加载配置...
          </div>
        ) : activeModule === "assets" ? (
          <AssetManagerView
            config={config}
            runtimeStates={runtimeStates}
            logsByMachine={logsByMachine}
            externalSelection={externalAssetSel}
            onClearExternalSelection={() => setExternalAssetSel(null)}
            onSaveConfig={handleSaveConfig}
            onStartMachine={handleStartMachine}
            onStopMachine={handleStopMachine}
            onRestartMachine={handleRestartMachine}
            onStopMachinesBatch={handleStopMachinesBatch}
            onStopAll={handleStopAll}
            onOpenLogMachine={handleOpenLogMachine}
            onClearLogs={handleClearLogs}
            onJumpToProject={(projectId) => {
              setExternalProjectId(projectId);
              setActiveModule("projects");
            }}
            onOpenConfigTransfer={() => setTransferOpen(true)}
            onNotify={notify}
          />
        ) : (
          <ProjectManagerView
            config={config}
            runtimeStates={runtimeStates}
            externalProjectId={externalProjectId}
            onClearExternalProject={() => setExternalProjectId(null)}
            onSaveConfig={handleSaveConfig}
            onStartMachine={handleStartMachine}
            onStopMachine={handleStopMachine}
            onStartProject={handleStartProject}
            onStopProject={handleStopProject}
            onJumpToMachine={(machineId) => {
              setExternalAssetSel({
                type: "machine",
                machineId,
                fromGroupKey: null,
              });
              setActiveModule("assets");
            }}
            onJumpToDatabase={(databaseId) => {
              setExternalAssetSel({
                type: "database",
                databaseId,
                fromGroupKey: null,
              });
              setActiveModule("assets");
            }}
            onNotify={notify}
          />
        )}
      </div>

      <ConfigTransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfigImported={handleConfigImported}
        onNotify={notify}
      />

      <ConfirmDialog
        open={quitConfirmOpen}
        onOpenChange={setQuitConfirmOpen}
        title="退出 Ops Tools？"
        description={`当前仍有 ${runningCount} 台机器的 SSH 隧道正在运行，退出会自动停止所有隧道。如需保持后台运行，可点击左侧「隐藏到后台」。`}
        confirmText="停止隧道并退出"
        danger
        onConfirm={() => quitApp()}
      />
    </div>
  );
}

export function App() {
  return (
    <TooltipProvider delayDuration={150}>
      <ToastProvider>
        <AppShell />
      </ToastProvider>
    </TooltipProvider>
  );
}

export default App;
