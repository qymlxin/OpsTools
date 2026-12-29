import { useCallback, useEffect, useState } from "react";
import { Badge, Empty, Modal, Spin, Toast, Tooltip } from "@douyinfe/semi-ui-19";
import {
  IconExport,
  IconEyeClosedSolid,
  IconGlobe,
  IconMoon,
  IconQuit,
  IconSun,
  IconTerminal,
  IconWrench,
} from "@douyinfe/semi-icons";
import { SshManagerView } from "@/components/ssh/SshManagerView";
import { ConfigTransferDialog } from "@/components/ssh/ConfigTransferDialog";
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
  restartSshEnv,
  saveAppConfig,
  startSshEnv,
  stopAllTunnels,
  stopProjectTunnels,
  stopSshEnv,
  switchSshEnv,
} from "@/lib/tauri";
import type {
  AppConfig,
  EnvRuntimeState,
  ImportSummary,
  LogEntry,
} from "@/types/ssh";

type ToolId = "ssh" | "upcoming";

export function App() {
  const [activeTool, setActiveTool] = useState<ToolId>("ssh");
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("ops_tools_theme");
    return saved === "light" ? "light" : "dark";
  });

  const [config, setConfig] = useState<AppConfig>({
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    ssh: { projects: [] },
  });
  const [loaded, setLoaded] = useState(false);
  const [runtimeStates, setRuntimeStates] = useState<
    Record<string, EnvRuntimeState>
  >({});
  const [logsByEnv, setLogsByEnv] = useState<Record<string, LogEntry[]>>({});
  const [transferOpen, setTransferOpen] = useState(false);

  // Sync Semi Design official dark/light theme mode
  useEffect(() => {
    const body = document.body;
    if (theme === "dark") {
      body.setAttribute("theme-mode", "dark");
    } else {
      body.removeAttribute("theme-mode");
    }
    localStorage.setItem("ops_tools_theme", theme);
  }, [theme]);

  const notify = useCallback((message: string, isError = false) => {
    if (isError) {
      Toast.error({ content: message, duration: 3.5 });
    } else {
      Toast.success({ content: message, duration: 2.2 });
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([getAppConfig(), getTunnelStates()])
      .then(([cfg, states]) => {
        if (!active) return;
        setConfig(cfg);
        const stateMap: Record<string, EnvRuntimeState> = {};
        for (const st of states) {
          stateMap[st.envId] = st;
        }
        setRuntimeStates(stateMap);
        setLoaded(true);
      })
      .catch((e) => {
        notify(`初始化加载配置失败: ${String(e)}`, true);
        setLoaded(true);
      });

    let unlistenState: (() => void) | undefined;
    let unlistenLog: (() => void) | undefined;

    listenSshStateChanged((state) => {
      setRuntimeStates((prev) => ({ ...prev, [state.envId]: state }));
    }).then((fn) => {
      unlistenState = fn;
    });

    listenSshLog((entry) => {
      setLogsByEnv((prev) => {
        const current = prev[entry.envId] ?? [];
        const next = [...current, entry].slice(-300);
        return { ...prev, [entry.envId]: next };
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

  const handleStartEnv = useCallback(
    async (projectId: string, envId: string) => {
      try {
        const st = await startSshEnv(projectId, envId);
        setRuntimeStates((prev) => ({ ...prev, [st.envId]: st }));
      } catch (e) {
        notify(String(e), true);
      }
    },
    [notify],
  );

  const handleStopEnv = useCallback(
    async (envId: string) => {
      try {
        const st = await stopSshEnv(envId);
        setRuntimeStates((prev) => ({ ...prev, [st.envId]: st }));
      } catch (e) {
        notify(String(e), true);
      }
    },
    [notify],
  );

  const handleSwitchEnv = useCallback(
    async (projectId: string, targetEnvId: string) => {
      try {
        const st = await switchSshEnv(projectId, targetEnvId);
        setRuntimeStates((prev) => ({ ...prev, [st.envId]: st }));
        Toast.info({ content: "正在切换 SSH 隧道环境...", duration: 1.8 });
      } catch (e) {
        notify(String(e), true);
      }
    },
    [notify],
  );

  const handleRestartEnv = useCallback(
    async (projectId: string, envId: string) => {
      try {
        const st = await restartSshEnv(projectId, envId);
        setRuntimeStates((prev) => ({ ...prev, [st.envId]: st }));
        Toast.info({ content: "正在重启 SSH 隧道...", duration: 1.8 });
      } catch (e) {
        notify(String(e), true);
      }
    },
    [notify],
  );

  const handleStopProject = useCallback(
    async (projectId: string) => {
      try {
        const stopped = await stopProjectTunnels(projectId);
        if (stopped > 0) {
          notify(`已停止该项目下的 ${stopped} 组隧道`);
        }
      } catch (e) {
        notify(String(e), true);
      }
    },
    [notify],
  );

  const handleStopAll = useCallback(async () => {
    try {
      await stopAllTunnels();
      const states = await getTunnelStates();
      const map: Record<string, EnvRuntimeState> = {};
      for (const st of states) map[st.envId] = st;
      setRuntimeStates(map);
      notify("已停止所有运行中的 SSH 隧道");
    } catch (e) {
      notify(String(e), true);
    }
  }, [notify]);

  const handleOpenLogEnv = useCallback(async (envId: string) => {
    const logs = await getTunnelLogs(envId);
    setLogsByEnv((prev) => ({ ...prev, [envId]: logs }));
  }, []);

  const handleClearLogs = useCallback(async (envId: string) => {
    await clearTunnelLogs(envId);
    setLogsByEnv((prev) => ({ ...prev, [envId]: [] }));
  }, []);

  const handleConfigImported = useCallback(
    (nextCfg: AppConfig, summary: ImportSummary) => {
      setConfig(nextCfg);
      notify(
        `配置导入成功（${summary.mode === "replace" ? "覆盖" : "合并"} ${summary.projectsImported} 个项目 / ${summary.environmentsImported} 个环境）`,
      );
    },
    [notify],
  );

  const runningCount = Object.values(runtimeStates).filter(
    (s) => s.status === "running" || s.status === "starting",
  ).length;

  const handleQuitClick = () => {
    if (runningCount > 0) {
      Modal.confirm({
        title: "退出 Ops Tools？",
        content: `当前仍有 ${runningCount} 组 SSH 隧道在运行，退出将会自动关闭所有隧道。如需保持后台运行，可点击“隐藏到后台”。`,
        okText: "停止隧道并退出",
        cancelText: "取消",
        okType: "danger",
        centered: true,
        onOk: () => quitApp(),
      });
    } else {
      quitApp();
    }
  };

  return (
    <div className="app-shell">
      {/* Leftmost Tool Navigation Rail */}
      <nav className="app-rail">
        <div className="app-rail-group">
          <div className="app-brand" title="Ops Tools">
            <IconTerminal size="large" />
          </div>

          <Tooltip content="SSH 隧道管理" position="right">
            <Badge
              count={runningCount > 0 ? runningCount : null}
              type="success"
              position="rightTop"
            >
              <button
                type="button"
                onClick={() => setActiveTool("ssh")}
                className={`rail-btn ${activeTool === "ssh" ? "active" : ""}`}
              >
                <IconGlobe size="large" />
              </button>
            </Badge>
          </Tooltip>

          <Tooltip content="更多工具（可扩展）" position="right">
            <button
              type="button"
              onClick={() => setActiveTool("upcoming")}
              className={`rail-btn ${activeTool === "upcoming" ? "active" : ""}`}
            >
              <IconWrench size="large" />
            </button>
          </Tooltip>
        </div>

        <div className="app-rail-group">
          <Tooltip content="配置备份 / 导出 / 导入" position="right">
            <button
              type="button"
              onClick={() => setTransferOpen(true)}
              className="rail-btn"
            >
              <IconExport size="large" />
            </button>
          </Tooltip>

          <Tooltip
            content={`切换为${theme === "dark" ? "浅色" : "深色"}模式`}
            position="right"
          >
            <button
              type="button"
              onClick={() =>
                setTheme((t) => (t === "dark" ? "light" : "dark"))
              }
              className="rail-btn"
            >
              {theme === "dark" ? (
                <IconSun size="large" />
              ) : (
                <IconMoon size="large" />
              )}
            </button>
          </Tooltip>

          {isTauriRuntime() && (
            <>
              <div className="rail-divider" />
              <Tooltip content="隐藏到后台（顶部状态栏常驻）" position="right">
                <button
                  type="button"
                  onClick={() => hideWindowToTray()}
                  className="rail-btn"
                >
                  <IconEyeClosedSolid size="large" />
                </button>
              </Tooltip>

              <Tooltip content="退出应用" position="right">
                <button
                  type="button"
                  onClick={handleQuitClick}
                  className="rail-btn danger"
                >
                  <IconQuit size="large" />
                </button>
              </Tooltip>
            </>
          )}
        </div>
      </nav>

      {/* Main Content */}
      <div style={{ flex: 1, overflow: "hidden", display: "flex" }}>
        {!loaded ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Spin tip="正在加载配置..." />
          </div>
        ) : activeTool === "ssh" ? (
          <SshManagerView
            config={config}
            runtimeStates={runtimeStates}
            logsByEnv={logsByEnv}
            onSaveConfig={handleSaveConfig}
            onStartEnv={handleStartEnv}
            onStopEnv={handleStopEnv}
            onSwitchEnv={handleSwitchEnv}
            onRestartEnv={handleRestartEnv}
            onStopProject={handleStopProject}
            onStopAll={handleStopAll}
            onOpenLogEnv={handleOpenLogEnv}
            onClearLogs={handleClearLogs}
            onOpenConfigTransfer={() => setTransferOpen(true)}
            onNotify={notify}
          />
        ) : (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 32,
            }}
          >
            <Empty
              image={
                <IconWrench
                  size="extra-large"
                  style={{ color: "var(--semi-color-text-3)" }}
                />
              }
              title="工具箱扩展位"
              description="已基于 Semi Design 搭好应用框架与统一 JSON 配置存储，后续可以继续在这里扩充 JSON/YAML 格式化、环境变量切换、端口排查、常用运维脚本等工具。"
              style={{ maxWidth: 400 }}
            />
          </div>
        )}
      </div>

      <ConfigTransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfigImported={handleConfigImported}
        onNotify={notify}
      />
    </div>
  );
}

export default App;
