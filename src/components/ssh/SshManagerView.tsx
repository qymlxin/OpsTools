import { useEffect, useMemo, useState } from "react";
import {
  Banner,
  Button,
  Dropdown,
  Empty,
  Input,
  Modal,
  Space,
  Spin,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from "@douyinfe/semi-ui-19";
import {
  IconBolt,
  IconCopy,
  IconCopyAdd,
  IconDeleteStroked,
  IconEditStroked,
  IconExport,
  IconLayers,
  IconMore,
  IconPlay,
  IconPlus,
  IconQuit,
  IconSearch,
  IconServerStroked,
  IconStop,
  IconSync,
  IconTerminal,
  IconTick,
} from "@douyinfe/semi-icons";
import { ProjectDialog } from "@/components/ssh/ProjectDialog";
import { EnvironmentDialog } from "@/components/ssh/EnvironmentDialog";
import { TunnelLogPanel } from "@/components/ssh/TunnelLogPanel";
import {
  buildSshCommandPreview,
  createId,
  ENV_TAG_META,
  formatDurationSince,
  formatRuleEndpoints,
  PROJECT_COLORS,
} from "@/lib/utils";
import type {
  AppConfig,
  EnvRuntimeState,
  LogEntry,
  SshEnvironment,
  SshProject,
} from "@/types/ssh";

interface SshManagerViewProps {
  config: AppConfig;
  runtimeStates: Record<string, EnvRuntimeState>;
  logsByEnv: Record<string, LogEntry[]>;
  onSaveConfig: (next: AppConfig) => Promise<void>;
  onStartEnv: (projectId: string, envId: string) => Promise<void>;
  onStopEnv: (envId: string) => Promise<void>;
  onSwitchEnv: (projectId: string, targetEnvId: string) => Promise<void>;
  onRestartEnv: (projectId: string, envId: string) => Promise<void>;
  onStopProject: (projectId: string) => Promise<void>;
  onStopAll: () => Promise<void>;
  onOpenLogEnv: (envId: string) => Promise<void>;
  onClearLogs: (envId: string) => Promise<void>;
  onOpenConfigTransfer: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const { Text, Title } = Typography;

function createDemoProject(): SshProject {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: "示例 · 订单中心",
    description: "演示多环境共用同一组本地端口，点顶部环境卡片即可一键切换隧道",
    color: "blue",
    exclusiveEnvMode: true,
    createdAt: now,
    updatedAt: now,
    environments: [
      {
        id: createId(),
        name: "dev",
        tag: "dev",
        description: "开发联调跳板机",
        connection: {
          host: "dev-bastion.example.com",
          port: 22,
          username: "devuser",
          identityFile: "~/.ssh/id_ed25519",
          proxyJump: "",
          serverAliveInterval: 30,
          serverAliveCountMax: 3,
          strictHostKeyChecking: "accept-new",
          extraArgs: [],
        },
        tunnels: [
          {
            id: createId(),
            name: "MySQL",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 13306,
            remoteHost: "10.10.1.20",
            remotePort: 3306,
          },
          {
            id: createId(),
            name: "Redis",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 16379,
            remoteHost: "10.10.1.21",
            remotePort: 6379,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: createId(),
        name: "test",
        tag: "test",
        description: "测试环境跳板机（与 dev 共用本地 13306 / 16379 端口）",
        connection: {
          host: "test-bastion.example.com",
          port: 22,
          username: "qauser",
          identityFile: "~/.ssh/id_ed25519",
          proxyJump: "",
          serverAliveInterval: 30,
          serverAliveCountMax: 3,
          strictHostKeyChecking: "accept-new",
          extraArgs: [],
        },
        tunnels: [
          {
            id: createId(),
            name: "MySQL",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 13306,
            remoteHost: "10.20.2.30",
            remotePort: 3306,
          },
          {
            id: createId(),
            name: "Redis",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 16379,
            remoteHost: "10.20.2.31",
            remotePort: 6379,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}

function formatSshTarget(env: SshEnvironment): string {
  const user = env.connection.username ? `${env.connection.username}@` : "";
  const port =
    env.connection.port && env.connection.port !== 22
      ? `:${env.connection.port}`
      : "";
  return `${user}${env.connection.host}${port}`;
}

export function SshManagerView({
  config,
  runtimeStates,
  logsByEnv,
  onSaveConfig,
  onStartEnv,
  onStopEnv,
  onSwitchEnv,
  onRestartEnv,
  onStopProject,
  onStopAll,
  onOpenLogEnv,
  onClearLogs,
  onOpenConfigTransfer,
  onNotify,
}: SshManagerViewProps) {
  const projects = config.ssh.projects;

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    projects[0]?.id ?? null,
  );
  const [selectedEnvId, setSelectedEnvId] = useState<string | null>(
    projects[0]?.environments[0]?.id ?? null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<SshProject | null>(null);
  const [envDialogOpen, setEnvDialogOpen] = useState(false);
  const [editingEnv, setEditingEnv] = useState<SshEnvironment | null>(null);
  const [logExpanded, setLogExpanded] = useState(false);
  const [busyEnvIds, setBusyEnvIds] = useState<Record<string, boolean>>({});
  const [dirtyEnvIds, setDirtyEnvIds] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [, setTick] = useState(0);

  // Keep selected project valid
  useEffect(() => {
    if (!projects.length) {
      setSelectedProjectId(null);
      return;
    }
    if (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId],
  );

  // Keep selected environment valid within selected project; prefer active env on project change
  useEffect(() => {
    if (!selectedProject || selectedProject.environments.length === 0) {
      setSelectedEnvId(null);
      return;
    }
    const stillExists = selectedProject.environments.some(
      (e) => e.id === selectedEnvId,
    );
    if (!stillExists) {
      const running = selectedProject.environments.find((e) => {
        const st = runtimeStates[e.id]?.status;
        return st === "running" || st === "starting";
      });
      setSelectedEnvId(running?.id ?? selectedProject.environments[0].id);
    }
  }, [selectedProject, selectedEnvId, runtimeStates]);

  // Sync logs when inspected environment changes
  useEffect(() => {
    if (selectedEnvId) {
      onOpenLogEnv(selectedEnvId).catch(() => {});
    }
  }, [selectedEnvId, onOpenLogEnv]);

  const runningCount = useMemo(
    () =>
      Object.values(runtimeStates).filter(
        (s) => s.status === "running" || s.status === "starting",
      ).length,
    [runtimeStates],
  );

  useEffect(() => {
    if (runningCount === 0) return;
    const timer = window.setInterval(() => setTick((t) => t + 1), 5000);
    return () => window.clearInterval(timer);
  }, [runningCount]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.environments.some(
          (e) =>
            e.name.toLowerCase().includes(q) ||
            e.connection.host.toLowerCase().includes(q),
        ),
    );
  }, [projects, searchQuery]);

  const activeEnvsInProject = useMemo(() => {
    if (!selectedProject) return [];
    return selectedProject.environments.filter((e) => {
      const st = runtimeStates[e.id]?.status;
      return st === "running" || st === "starting";
    });
  }, [selectedProject, runtimeStates]);

  const selectedEnv = useMemo(
    () =>
      selectedProject?.environments.find((e) => e.id === selectedEnvId) ?? null,
    [selectedProject, selectedEnvId],
  );

  const selectedEnvState = selectedEnv
    ? runtimeStates[selectedEnv.id]
    : undefined;

  const handleCopyText = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`已复制${label}`);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const handleSaveProject = async (project: SshProject) => {
    const exists = projects.some((p) => p.id === project.id);
    const nextProjects = exists
      ? projects.map((p) => (p.id === project.id ? project : p))
      : [...projects, project];
    await onSaveConfig({ ...config, ssh: { projects: nextProjects } });
    setSelectedProjectId(project.id);
    onNotify(
      exists
        ? `已更新项目「${project.name}」`
        : `已创建项目「${project.name}」`,
    );
  };

  const confirmDeleteProject = (project: SshProject) => {
    Modal.confirm({
      title: `删除项目「${project.name}」？`,
      content: "该项目下的所有环境与转发规则将被移除，运行中的隧道会自动停止。",
      okText: "确认删除",
      cancelText: "取消",
      okType: "danger",
      centered: true,
      onOk: async () => {
        await onStopProject(project.id);
        const nextProjects = projects.filter((p) => p.id !== project.id);
        await onSaveConfig({ ...config, ssh: { projects: nextProjects } });
        onNotify(`已删除项目「${project.name}」`);
      },
    });
  };

  const runEnvAction = async (envId: string, action: () => Promise<void>) => {
    setBusyEnvIds((prev) => ({ ...prev, [envId]: true }));
    try {
      await action();
      setDirtyEnvIds((prev) => {
        if (!prev[envId]) return prev;
        const copy = { ...prev };
        delete copy[envId];
        return copy;
      });
    } finally {
      setBusyEnvIds((prev) => ({ ...prev, [envId]: false }));
    }
  };

  const triggerEnvToggle = (project: SshProject, env: SshEnvironment) => {
    const status = runtimeStates[env.id]?.status ?? "stopped";
    const isActive = status === "running" || status === "starting";
    if (isActive) {
      return runEnvAction(env.id, () => onStopEnv(env.id));
    }
    const otherActive = project.environments.some((e) => {
      if (e.id === env.id) return false;
      const st = runtimeStates[e.id]?.status;
      return st === "running" || st === "starting";
    });
    if (project.exclusiveEnvMode && otherActive) {
      return runEnvAction(env.id, () => onSwitchEnv(project.id, env.id));
    }
    return runEnvAction(env.id, () => onStartEnv(project.id, env.id));
  };

  const handleSaveEnv = async (env: SshEnvironment) => {
    if (!selectedProject) return;
    const exists = selectedProject.environments.some((e) => e.id === env.id);
    const nextEnvs = exists
      ? selectedProject.environments.map((e) => (e.id === env.id ? env : e))
      : [...selectedProject.environments, env];
    const nextProjects = projects.map((p) =>
      p.id === selectedProject.id
        ? { ...p, environments: nextEnvs, updatedAt: new Date().toISOString() }
        : p,
    );
    await onSaveConfig({ ...config, ssh: { projects: nextProjects } });
    setSelectedEnvId(env.id);

    const rtStatus = runtimeStates[env.id]?.status;
    if (exists && (rtStatus === "running" || rtStatus === "starting")) {
      setDirtyEnvIds((prev) => ({ ...prev, [env.id]: true }));
      Modal.confirm({
        title: `环境「${env.name}」配置已保存`,
        content: "该环境的 SSH 隧道正在运行中，是否立即重启隧道以应用新配置？",
        okText: "立即重启",
        cancelText: "稍后手动重启",
        centered: true,
        onOk: () =>
          runEnvAction(env.id, () => onRestartEnv(selectedProject.id, env.id)),
      });
    } else {
      onNotify(
        exists ? `已更新环境「${env.name}」` : `已添加环境「${env.name}」`,
      );
    }
  };

  const handleCloneEnv = async (env: SshEnvironment) => {
    if (!selectedProject) return;
    const now = new Date().toISOString();
    const cloned: SshEnvironment = {
      ...structuredClone(env),
      id: createId(),
      name: `${env.name}-copy`,
      tunnels: env.tunnels.map((t) => ({ ...t, id: createId() })),
      createdAt: now,
      updatedAt: now,
    };
    const nextProjects = projects.map((p) =>
      p.id === selectedProject.id
        ? {
            ...p,
            environments: [...p.environments, cloned],
            updatedAt: now,
          }
        : p,
    );
    await onSaveConfig({ ...config, ssh: { projects: nextProjects } });
    setSelectedEnvId(cloned.id);
    setEditingEnv(cloned);
    setEnvDialogOpen(true);
    onNotify(`已克隆环境「${env.name}」，可修改目标主机后保存`);
  };

  const confirmDeleteEnv = (env: SshEnvironment) => {
    if (!selectedProject) return;
    Modal.confirm({
      title: `删除环境「${env.name}」？`,
      content: "删除后将停止该环境正在运行的隧道，配置不可恢复。",
      okText: "确认删除",
      cancelText: "取消",
      okType: "danger",
      centered: true,
      onOk: async () => {
        await onStopEnv(env.id);
        const nextProjects = projects.map((p) =>
          p.id === selectedProject.id
            ? {
                ...p,
                environments: p.environments.filter((e) => e.id !== env.id),
                updatedAt: new Date().toISOString(),
              }
            : p,
        );
        await onSaveConfig({ ...config, ssh: { projects: nextProjects } });
        onNotify(`已删除环境「${env.name}」`);
      },
    });
  };

  const handleToggleRuleEnabled = async (
    env: SshEnvironment,
    ruleId: string,
    enabled: boolean,
  ) => {
    if (!selectedProject) return;
    const nextProjects = projects.map((p) =>
      p.id === selectedProject.id
        ? {
            ...p,
            environments: p.environments.map((e) =>
              e.id === env.id
                ? {
                    ...e,
                    tunnels: e.tunnels.map((r) =>
                      r.id === ruleId ? { ...r, enabled } : r,
                    ),
                    updatedAt: new Date().toISOString(),
                  }
                : e,
            ),
          }
        : p,
    );
    await onSaveConfig({ ...config, ssh: { projects: nextProjects } });
    const st = runtimeStates[env.id]?.status;
    if (st === "running" || st === "starting") {
      setDirtyEnvIds((prev) => ({ ...prev, [env.id]: true }));
      onNotify("规则已保存，点击上方「重启生效」即可应用");
    }
  };

  const handleLoadDemo = async () => {
    const demo = createDemoProject();
    await onSaveConfig({
      ...config,
      ssh: { projects: [...projects, demo] },
    });
    setSelectedProjectId(demo.id);
    setSelectedEnvId(demo.environments[0]?.id ?? null);
    onNotify("已载入示例项目（包含 dev / test 环境配置）");
  };

  const selectedStatus = selectedEnvState?.status ?? "stopped";
  const isSelectedRunning = selectedStatus === "running";
  const isSelectedStarting = selectedStatus === "starting";
  const isSelectedActive = isSelectedRunning || isSelectedStarting;
  const isSelectedBusy = selectedEnv ? Boolean(busyEnvIds[selectedEnv.id]) : false;
  const isSelectedDirty = selectedEnv ? Boolean(dirtyEnvIds[selectedEnv.id]) : false;
  const otherActiveInProject = Boolean(
    selectedProject?.exclusiveEnvMode &&
      selectedEnv &&
      activeEnvsInProject.some((ae) => ae.id !== selectedEnv.id),
  );

  return (
    <div className="ssh-layout">
      {/* Left Project Sidebar */}
      <aside className="project-sidebar">
        <div className="project-sidebar-header">
          <div>
            <Text strong style={{ display: "block", fontSize: 14 }}>
              SSH 隧道
            </Text>
            <Text type="tertiary" size="small">
              {projects.length} 个项目 · {runningCount} 组运行中
            </Text>
          </div>
          <Tooltip content="新建项目">
            <Button
              size="small"
              theme="light"
              type="primary"
              icon={<IconPlus />}
              onClick={() => {
                setEditingProject(null);
                setProjectDialogOpen(true);
              }}
            />
          </Tooltip>
        </div>

        <div className="project-sidebar-search">
          <Input
            size="small"
            prefix={<IconSearch />}
            showClear
            value={searchQuery}
            onChange={(val) => setSearchQuery(val)}
            placeholder="搜索项目、环境或主机..."
          />
        </div>

        {runningCount > 0 && (
          <div className="global-active-banner">
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span className="status-dot running" />
              <Text size="small" strong style={{ color: "var(--semi-color-success)" }}>
                {runningCount} 组隧道活跃
              </Text>
            </div>
            <Button
              size="small"
              theme="borderless"
              type="danger"
              icon={<IconQuit />}
              onClick={() => onStopAll()}
              style={{ height: 22, padding: "0 6px", fontSize: 12 }}
            >
              全停
            </Button>
          </div>
        )}

        <div className="project-list">
          {filteredProjects.length === 0 ? (
            <div className="project-list-empty">
              {projects.length === 0 ? "暂无项目配置" : "未找到匹配的项目"}
            </div>
          ) : (
            filteredProjects.map((project) => {
              const colorCfg =
                PROJECT_COLORS[project.color] ?? PROJECT_COLORS.blue;
              const activeEnvs = project.environments.filter((e) => {
                const st = runtimeStates[e.id]?.status;
                return st === "running" || st === "starting";
              });
              const isSelected = project.id === selectedProjectId;

              return (
                <div
                  key={project.id}
                  onClick={() => setSelectedProjectId(project.id)}
                  className={`project-item ${isSelected ? "selected" : ""}`}
                >
                  <span
                    className="project-color-bar"
                    style={{ backgroundColor: colorCfg.hex }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="project-item-title-row">
                      <Text
                        strong={isSelected}
                        ellipsis={{ showTooltip: false }}
                        style={{ fontSize: 13 }}
                      >
                        {project.name}
                      </Text>
                      <Text type="tertiary" size="small" className="font-mono">
                        {project.environments.length}
                      </Text>
                    </div>
                    {activeEnvs.length > 0 ? (
                      <div className="project-item-tags">
                        {activeEnvs.map((ae) => (
                          <span key={ae.id} className="project-active-chip">
                            <span className="status-dot running" />
                            {ae.name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <Text
                        type="tertiary"
                        size="small"
                        ellipsis={{ showTooltip: false }}
                        style={{ display: "block", marginTop: 2, fontSize: 11.5 }}
                      >
                        {project.description || "暂无运行中环境"}
                      </Text>
                    )}
                  </div>

                  <div
                    className="project-item-more"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Dropdown
                      trigger="click"
                      position="bottomRight"
                      render={
                        <Dropdown.Menu>
                          <Dropdown.Item
                            icon={<IconEditStroked />}
                            onClick={() => {
                              setEditingProject(project);
                              setProjectDialogOpen(true);
                            }}
                          >
                            编辑项目
                          </Dropdown.Item>
                          {activeEnvs.length > 0 && (
                            <Dropdown.Item
                              icon={<IconStop />}
                              onClick={() => onStopProject(project.id)}
                            >
                              停止该项目隧道
                            </Dropdown.Item>
                          )}
                          <Dropdown.Divider />
                          <Dropdown.Item
                            type="danger"
                            icon={<IconDeleteStroked />}
                            onClick={() => confirmDeleteProject(project)}
                          >
                            删除项目
                          </Dropdown.Item>
                        </Dropdown.Menu>
                      }
                    >
                      <Button
                        size="small"
                        theme="borderless"
                        type="tertiary"
                        icon={<IconMore />}
                      />
                    </Dropdown>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="project-sidebar-footer">
          <Button
            block
            theme="light"
            type="tertiary"
            size="small"
            icon={<IconExport />}
            onClick={onOpenConfigTransfer}
          >
            配置导出 / 迁移
          </Button>
        </div>
      </aside>

      {/* Right Main Workspace */}
      <main className="ssh-main">
        {!selectedProject ? (
          <div className="workspace-empty-center">
            <Empty
              image={
                <div className="empty-hero-icon">
                  <IconLayers size="extra-large" />
                </div>
              }
              title="多项目、多环境 SSH 隧道管理"
              description="按项目组织 dev / test / staging / prod 跳板机与端口转发规则，一键启停或无缝切换同一套本地端口；配置可导出 JSON 轻松换机迁移。"
              style={{ maxWidth: 440 }}
            >
              <Space spacing={10} style={{ justifyContent: "center" }}>
                <Button
                  theme="solid"
                  type="primary"
                  icon={<IconPlus />}
                  onClick={() => {
                    setEditingProject(null);
                    setProjectDialogOpen(true);
                  }}
                >
                  新建项目
                </Button>
                <Button
                  theme="light"
                  icon={<IconExport />}
                  onClick={onOpenConfigTransfer}
                >
                  导入配置
                </Button>
                <Button
                  theme="light"
                  type="secondary"
                  icon={<IconBolt />}
                  onClick={handleLoadDemo}
                >
                  载入示例
                </Button>
              </Space>
            </Empty>
          </div>
        ) : (
          <>
            {/* Top Project Bar + Horizontal Environment Switcher Tiles */}
            <header className="ssh-main-header">
              <div className="project-header-top">
                <div style={{ minWidth: 0 }}>
                  <Space spacing={8} align="center">
                    <span
                      className="project-header-dot"
                      style={{
                        backgroundColor: (
                          PROJECT_COLORS[selectedProject.color] ??
                          PROJECT_COLORS.blue
                        ).hex,
                      }}
                    />
                    <Title heading={5} style={{ margin: 0 }}>
                      {selectedProject.name}
                    </Title>
                    <Tag
                      size="small"
                      color={selectedProject.exclusiveEnvMode ? "cyan" : "grey"}
                      type="light"
                    >
                      {selectedProject.exclusiveEnvMode
                        ? "互斥切换"
                        : "多环境并行"}
                    </Tag>
                  </Space>
                  {selectedProject.description && (
                    <Text
                      type="tertiary"
                      size="small"
                      style={{ display: "block", marginTop: 3 }}
                    >
                      {selectedProject.description}
                    </Text>
                  )}
                </div>

                <Space spacing={8}>
                  {activeEnvsInProject.length > 0 && (
                    <Button
                      size="small"
                      theme="light"
                      type="danger"
                      icon={<IconStop />}
                      onClick={() => onStopProject(selectedProject.id)}
                    >
                      停止本项目 ({activeEnvsInProject.length})
                    </Button>
                  )}
                  <Button
                    size="small"
                    theme="light"
                    type="tertiary"
                    icon={<IconEditStroked />}
                    onClick={() => {
                      setEditingProject(selectedProject);
                      setProjectDialogOpen(true);
                    }}
                  >
                    项目设置
                  </Button>
                  <Button
                    size="small"
                    theme="solid"
                    type="primary"
                    icon={<IconPlus />}
                    onClick={() => {
                      setEditingEnv(null);
                      setEnvDialogOpen(true);
                    }}
                  >
                    新建环境
                  </Button>
                </Space>
              </div>

              {/* Environment Selector Tiles */}
              {selectedProject.environments.length > 0 && (
                <div className="env-tile-strip">
                  {selectedProject.environments.map((env) => {
                    const rt = runtimeStates[env.id];
                    const status = rt?.status ?? "stopped";
                    const isActive =
                      status === "running" || status === "starting";
                    const isBusy = Boolean(busyEnvIds[env.id]);
                    const isFocused = env.id === selectedEnvId;
                    const tagMeta =
                      ENV_TAG_META[env.tag] ?? ENV_TAG_META.custom;
                    const enabledCount = env.tunnels.filter(
                      (t) => t.enabled,
                    ).length;

                    return (
                      <div
                        key={env.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedEnvId(env.id)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedEnvId(env.id);
                          }
                        }}
                        className={`env-tile ${status} ${isFocused ? "focused" : ""}`}
                      >
                        <div className="env-tile-head">
                          <div className="env-tile-name-wrap">
                            <span className={`status-dot ${status}`} />
                            <Text
                              strong
                              ellipsis={{ showTooltip: false }}
                              style={{ fontSize: 13.5 }}
                            >
                              {env.name}
                            </Text>
                            <Tag
                              size="small"
                              color={tagMeta.color}
                              type="light"
                              style={{ flexShrink: 0 }}
                            >
                              {tagMeta.label}
                            </Tag>
                          </div>

                          <Tooltip
                            content={
                              isActive
                                ? `停止 ${env.name}`
                                : selectedProject.exclusiveEnvMode &&
                                    activeEnvsInProject.length > 0
                                  ? `切换至 ${env.name}`
                                  : `启动 ${env.name}`
                            }
                          >
                            <button
                              type="button"
                              disabled={isBusy}
                              className={`env-tile-action ${isActive ? "stop" : "start"}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEnvId(env.id);
                                triggerEnvToggle(selectedProject, env);
                              }}
                            >
                              {isBusy || status === "starting" ? (
                                <Spin size="small" />
                              ) : isActive ? (
                                <IconStop size="small" />
                              ) : selectedProject.exclusiveEnvMode &&
                                activeEnvsInProject.length > 0 ? (
                                <IconSync size="small" />
                              ) : (
                                <IconPlay size="small" />
                              )}
                            </button>
                          </Tooltip>
                        </div>

                        <div className="env-tile-meta">
                          <span className="env-tile-host font-mono">
                            {env.connection.host || "未配置主机"}
                          </span>
                          <span className="env-tile-stat font-mono">
                            {status === "running" && rt?.startedAt
                              ? formatDurationSince(rt.startedAt)
                              : status === "starting"
                                ? "连接中..."
                                : status === "error"
                                  ? "异常"
                                  : `${enabledCount} 规则`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </header>

            {/* Focused Environment Inspector */}
            <div className="env-inspector-wrap">
              {selectedProject.environments.length === 0 ? (
                <div className="env-empty-box">
                  <Empty
                    image={
                      <IconServerStroked
                        size="extra-large"
                        style={{ color: "var(--semi-color-text-3)" }}
                      />
                    }
                    title="该项目还没有环境配置"
                    description="添加 dev / test / staging / prod 等环境，每个环境可配置独立跳板机与多条端口转发规则。"
                  >
                    <Button
                      theme="solid"
                      type="primary"
                      icon={<IconPlus />}
                      onClick={() => {
                        setEditingEnv(null);
                        setEnvDialogOpen(true);
                      }}
                    >
                      创建第一个环境
                    </Button>
                  </Empty>
                </div>
              ) : selectedEnv ? (
                <div className="env-inspector-card">
                  {/* Inspector Header: Title + Status + Primary Actions */}
                  <div className="inspector-head">
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <Space spacing={8} align="center" wrap>
                        <span className={`status-dot lg ${selectedStatus}`} />
                        <Title heading={5} style={{ margin: 0 }}>
                          {selectedEnv.name}
                        </Title>
                        <Tag
                          size="small"
                          color={
                            (ENV_TAG_META[selectedEnv.tag] ?? ENV_TAG_META.custom)
                              .color
                          }
                          type="light"
                        >
                          {(ENV_TAG_META[selectedEnv.tag] ?? ENV_TAG_META.custom).label}
                        </Tag>
                        <Tag
                          size="small"
                          type="light"
                          color={
                            isSelectedRunning
                              ? "green"
                              : isSelectedStarting
                                ? "amber"
                                : selectedStatus === "error"
                                  ? "red"
                                  : "grey"
                          }
                          className="font-mono"
                        >
                          {isSelectedRunning
                            ? `运行中${selectedEnvState?.startedAt ? ` · ${formatDurationSince(selectedEnvState.startedAt)}` : ""}${selectedEnvState?.pid ? ` · PID ${selectedEnvState.pid}` : ""}`
                            : isSelectedStarting
                              ? "正在建立隧道..."
                              : selectedStatus === "error"
                                ? "连接异常"
                                : "未启动"}
                        </Tag>
                        {isSelectedDirty && isSelectedActive && (
                          <Button
                            size="small"
                            theme="light"
                            type="warning"
                            icon={<IconSync />}
                            loading={isSelectedBusy}
                            onClick={() =>
                              runEnvAction(selectedEnv.id, () =>
                                onRestartEnv(selectedProject.id, selectedEnv.id),
                              )
                            }
                          >
                            配置已变 · 重启生效
                          </Button>
                        )}
                      </Space>
                      {selectedEnv.description && (
                        <Text
                          type="tertiary"
                          size="small"
                          style={{ display: "block", marginTop: 4 }}
                        >
                          {selectedEnv.description}
                        </Text>
                      )}
                    </div>

                    <Space spacing={8}>
                      {isSelectedActive ? (
                        <>
                          <Button
                            size="small"
                            theme="light"
                            type="tertiary"
                            icon={<IconSync />}
                            loading={isSelectedBusy}
                            onClick={() =>
                              runEnvAction(selectedEnv.id, () =>
                                onRestartEnv(selectedProject.id, selectedEnv.id),
                              )
                            }
                          >
                            重启
                          </Button>
                          <Button
                            size="small"
                            theme="solid"
                            type="danger"
                            icon={<IconStop />}
                            loading={isSelectedBusy}
                            onClick={() =>
                              runEnvAction(selectedEnv.id, () =>
                                onStopEnv(selectedEnv.id),
                              )
                            }
                          >
                            停止隧道
                          </Button>
                        </>
                      ) : otherActiveInProject ? (
                        <Button
                          size="small"
                          theme="solid"
                          type="primary"
                          icon={<IconSync />}
                          loading={isSelectedBusy}
                          onClick={() =>
                            runEnvAction(selectedEnv.id, () =>
                              onSwitchEnv(selectedProject.id, selectedEnv.id),
                            )
                          }
                        >
                          切换至此环境
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          theme="solid"
                          type="primary"
                          icon={<IconPlay />}
                          loading={isSelectedBusy}
                          onClick={() =>
                            runEnvAction(selectedEnv.id, () =>
                              onStartEnv(selectedProject.id, selectedEnv.id),
                            )
                          }
                        >
                          启动隧道
                        </Button>
                      )}

                      <Button
                        size="small"
                        theme="light"
                        type="tertiary"
                        icon={<IconEditStroked />}
                        onClick={() => {
                          setEditingEnv(selectedEnv);
                          setEnvDialogOpen(true);
                        }}
                      >
                        编辑
                      </Button>

                      <Dropdown
                        trigger="click"
                        position="bottomRight"
                        render={
                          <Dropdown.Menu>
                            <Dropdown.Item
                              icon={<IconCopyAdd />}
                              onClick={() => handleCloneEnv(selectedEnv)}
                            >
                              克隆为新环境
                            </Dropdown.Item>
                            <Dropdown.Item
                              icon={<IconCopy />}
                              onClick={() =>
                                handleCopyText(
                                  `cmd-${selectedEnv.id}`,
                                  buildSshCommandPreview(selectedEnv),
                                  " SSH 命令",
                                )
                              }
                            >
                              复制等效 SSH 命令
                            </Dropdown.Item>
                            <Dropdown.Item
                              icon={<IconTerminal />}
                              onClick={() => {
                                setLogExpanded(true);
                                onOpenLogEnv(selectedEnv.id);
                              }}
                            >
                              展开实时日志
                            </Dropdown.Item>
                            <Dropdown.Divider />
                            <Dropdown.Item
                              type="danger"
                              icon={<IconDeleteStroked />}
                              onClick={() => confirmDeleteEnv(selectedEnv)}
                            >
                              删除此环境
                            </Dropdown.Item>
                          </Dropdown.Menu>
                        }
                      >
                        <Button
                          size="small"
                          theme="light"
                          type="tertiary"
                          icon={<IconMore />}
                        />
                      </Dropdown>
                    </Space>
                  </div>

                  {/* Connection Metadata Strip */}
                  <div className="inspector-conn-bar">
                    <div className="conn-chips">
                      <div className="conn-chip">
                        <span className="conn-chip-label">HOST</span>
                        <span className="conn-chip-val font-mono select-text">
                          {formatSshTarget(selectedEnv)}
                        </span>
                      </div>
                      {selectedEnv.connection.proxyJump && (
                        <div className="conn-chip">
                          <span className="conn-chip-label">JUMP</span>
                          <span className="conn-chip-val font-mono select-text">
                            {selectedEnv.connection.proxyJump}
                          </span>
                        </div>
                      )}
                      {selectedEnv.connection.identityFile && (
                        <div className="conn-chip">
                          <span className="conn-chip-label">KEY</span>
                          <span className="conn-chip-val font-mono select-text">
                            {selectedEnv.connection.identityFile}
                          </span>
                        </div>
                      )}
                      <div className="conn-chip">
                        <span className="conn-chip-label">KEEPALIVE</span>
                        <span className="conn-chip-val font-mono">
                          {selectedEnv.connection.serverAliveInterval}s ×{" "}
                          {selectedEnv.connection.serverAliveCountMax}
                        </span>
                      </div>
                    </div>

                    <Tooltip content="复制完整 SSH 启动命令">
                      <Button
                        size="small"
                        theme="borderless"
                        type="tertiary"
                        icon={
                          copiedKey === `cmd-${selectedEnv.id}` ? (
                            <IconTick
                              style={{ color: "var(--semi-color-success)" }}
                            />
                          ) : (
                            <IconCopy />
                          )
                        }
                        onClick={() =>
                          handleCopyText(
                            `cmd-${selectedEnv.id}`,
                            buildSshCommandPreview(selectedEnv),
                            " SSH 命令",
                          )
                        }
                      >
                        SSH 命令
                      </Button>
                    </Tooltip>
                  </div>

                  {/* Error Banner */}
                  {selectedStatus === "error" && selectedEnvState?.lastError && (
                    <div style={{ padding: "12px 18px 0 18px" }}>
                      <Banner
                        type="danger"
                        fullMode={false}
                        closeIcon={null}
                        description={
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 12,
                              flexWrap: "wrap",
                            }}
                          >
                            <span className="select-text">
                              {selectedEnvState.lastError}
                            </span>
                            <Space spacing={6}>
                              <Button
                                size="small"
                                theme="borderless"
                                type="danger"
                                onClick={() => setLogExpanded(true)}
                              >
                                查看日志
                              </Button>
                              <Button
                                size="small"
                                theme="solid"
                                type="danger"
                                loading={isSelectedBusy}
                                onClick={() =>
                                  triggerEnvToggle(selectedProject, selectedEnv)
                                }
                              >
                                重试连接
                              </Button>
                            </Space>
                          </div>
                        }
                      />
                    </div>
                  )}

                  {/* Structured Port Forwarding Table */}
                  <div className="rules-section">
                    <div className="rules-section-head">
                      <Space spacing={8}>
                        <Text strong size="small">
                          端口转发规则
                        </Text>
                        <Tag size="small" type="light" color="grey" className="font-mono">
                          已启用{" "}
                          {selectedEnv.tunnels.filter((t) => t.enabled).length} /{" "}
                          {selectedEnv.tunnels.length}
                        </Tag>
                      </Space>
                      <Button
                        size="small"
                        theme="borderless"
                        type="primary"
                        icon={<IconEditStroked />}
                        onClick={() => {
                          setEditingEnv(selectedEnv);
                          setEnvDialogOpen(true);
                        }}
                      >
                        管理规则
                      </Button>
                    </div>

                    <div className="rules-table">
                      <div className="rules-table-header">
                        <span>启用</span>
                        <span>类型</span>
                        <span>服务名称</span>
                        <span>监听地址</span>
                        <span style={{ textAlign: "center" }}>方向</span>
                        <span>目标地址</span>
                        <span style={{ textAlign: "right" }}>快捷操作</span>
                      </div>

                      <div className="rules-table-body">
                        {selectedEnv.tunnels.map((rule) => {
                          const ep = formatRuleEndpoints(rule);
                          const copyId = `rule-${rule.id}`;
                          const isPortLive =
                            isSelectedRunning &&
                            rule.enabled &&
                            rule.forwardType !== "remote";

                          return (
                            <div
                              key={rule.id}
                              className={`rules-table-row ${rule.enabled ? "" : "disabled"}`}
                            >
                              <div>
                                <Switch
                                  size="small"
                                  checked={rule.enabled}
                                  onChange={(checked) =>
                                    handleToggleRuleEnabled(
                                      selectedEnv,
                                      rule.id,
                                      checked,
                                    )
                                  }
                                />
                              </div>

                              <div>
                                <Tag
                                  size="small"
                                  color={
                                    rule.forwardType === "local"
                                      ? "blue"
                                      : rule.forwardType === "remote"
                                        ? "orange"
                                        : "purple"
                                  }
                                  type="ghost"
                                  className="font-mono"
                                >
                                  {ep.typeLabel}
                                </Tag>
                              </div>

                              <div style={{ minWidth: 0 }}>
                                <Text
                                  strong
                                  size="small"
                                  ellipsis={{ showTooltip: true }}
                                >
                                  {rule.name || "未命名规则"}
                                </Text>
                              </div>

                              <div className="endpoint-cell">
                                {isPortLive && (
                                  <span
                                    className="status-dot running"
                                    title="端口转发活跃中"
                                  />
                                )}
                                <span className="font-mono select-text">
                                  {ep.listen}
                                </span>
                              </div>

                              <div className="direction-cell font-mono">
                                {ep.direction}
                              </div>

                              <div className="endpoint-cell target">
                                <span className="font-mono select-text">
                                  {ep.target}
                                </span>
                              </div>

                              <div style={{ textAlign: "right" }}>
                                <Tooltip content={`复制监听地址 ${ep.listen}`}>
                                  <Button
                                    size="small"
                                    theme="borderless"
                                    type="tertiary"
                                    icon={
                                      copiedKey === copyId ? (
                                        <IconTick
                                          style={{
                                            color: "var(--semi-color-success)",
                                          }}
                                        />
                                      ) : (
                                        <IconCopy />
                                      )
                                    }
                                    onClick={() =>
                                      handleCopyText(
                                        copyId,
                                        ep.listen,
                                        `地址 ${ep.listen}`,
                                      )
                                    }
                                  >
                                    复制
                                  </Button>
                                </Tooltip>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Integrated Collapsible Log Drawer */}
            <TunnelLogPanel
              env={selectedEnv}
              runtimeState={selectedEnvState}
              logs={selectedEnv ? logsByEnv[selectedEnv.id] ?? [] : []}
              expanded={logExpanded}
              onToggleExpanded={() => setLogExpanded((v) => !v)}
              onClear={(envId) => onClearLogs(envId)}
              onCopyCommand={(cmd) =>
                handleCopyText("log-cmd", cmd, " SSH 命令")
              }
            />
          </>
        )}
      </main>

      <ProjectDialog
        open={projectDialogOpen}
        onOpenChange={setProjectDialogOpen}
        editingProject={editingProject}
        onSave={handleSaveProject}
      />

      <EnvironmentDialog
        open={envDialogOpen}
        onOpenChange={setEnvDialogOpen}
        editingEnv={editingEnv}
        projectName={selectedProject?.name ?? ""}
        onSave={handleSaveEnv}
        onNotify={(msg) => onNotify(msg)}
      />
    </div>
  );
}
