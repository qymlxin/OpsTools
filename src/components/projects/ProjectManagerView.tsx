import { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileCode2,
  MoreHorizontal,
  Network,
  Pencil,
  Play,
  PlugZap,
  Plus,
  Search,
  Server,
  Square,
  Trash2,
  Zap,
} from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  ConfirmDialog,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TagDots,
} from "@/components/ui/primitives";
import { ProjectDialog } from "@/components/projects/ProjectDialog";
import { BindAssetsDialog } from "@/components/projects/BindAssetsDialog";
import { buildDatabaseUri, DB_ENGINE_MAP } from "@/lib/db-presets";
import { testDbConnection } from "@/lib/tauri";
import { cn, formatRuleEndpoints, formatSshTarget } from "@/lib/utils";
import type {
  AppConfig,
  DatabaseAsset,
  DbTestResult,
  MachineRuntimeState,
  Project,
  ProjectDatabaseBinding,
  ProjectMachineBinding,
  SshMachine,
  Tag,
} from "@/types/assets";

interface ProjectManagerViewProps {
  config: AppConfig;
  runtimeStates: Record<string, MachineRuntimeState>;
  externalProjectId?: string | null;
  onClearExternalProject?: () => void;
  onSaveConfig: (next: AppConfig) => Promise<void>;
  onStartMachine: (
    machineId: string,
    disabledTunnelIds?: string[],
  ) => Promise<void>;
  onStopMachine: (machineId: string) => Promise<void>;
  onStartProject: (projectId: string, tagId?: string | null) => Promise<void>;
  onStopProject: (projectId: string) => Promise<void>;
  onJumpToMachine: (machineId: string) => void;
  onJumpToDatabase: (databaseId: string) => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function ProjectManagerView({
  config,
  runtimeStates,
  externalProjectId,
  onClearExternalProject,
  onSaveConfig,
  onStartMachine,
  onStopMachine,
  onStartProject,
  onStopProject,
  onJumpToMachine,
  onJumpToDatabase,
  onNotify,
}: ProjectManagerViewProps) {
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    config.projects[0]?.id ?? null,
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState("tunnels");

  const [projectDialogOpen, setProjectDialogOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [bindDialogOpen, setBindDialogOpen] = useState(false);
  const [busyBatch, setBusyBatch] = useState(false);
  const [busyMachineIds, setBusyMachineIds] = useState<Record<string, boolean>>(
    {},
  );
  const [testingDbId, setTestingDbId] = useState<string | null>(null);
  const [dbResults, setDbResults] = useState<Record<string, DbTestResult>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);

  useEffect(() => {
    if (externalProjectId) {
      setSelectedProjectId(externalProjectId);
      setTagFilter("all");
      onClearExternalProject?.();
    }
  }, [externalProjectId, onClearExternalProject]);

  useEffect(() => {
    if (config.projects.length === 0) {
      setSelectedProjectId(null);
    } else if (
      !selectedProjectId ||
      !config.projects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId(config.projects[0].id);
    }
  }, [config.projects, selectedProjectId]);

  const tagsMap = useMemo(
    () => new Map(config.tags.map((t) => [t.id, t])),
    [config.tags],
  );
  const machinesMap = useMemo(
    () => new Map(config.machines.map((m) => [m.id, m])),
    [config.machines],
  );
  const dbsMap = useMemo(
    () => new Map(config.databases.map((d) => [d.id, d])),
    [config.databases],
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return config.projects;
    return config.projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [config.projects, searchQuery]);

  const selectedProject = useMemo(
    () => config.projects.find((p) => p.id === selectedProjectId) ?? null,
    [config.projects, selectedProjectId],
  );

  const boundMachines = useMemo(() => {
    if (!selectedProject) return [];
    return selectedProject.machineBindings
      .map((b) => ({ binding: b, machine: machinesMap.get(b.machineId) }))
      .filter(
        (x): x is { binding: ProjectMachineBinding; machine: SshMachine } =>
          Boolean(x.machine),
      );
  }, [selectedProject, machinesMap]);

  const boundDatabases = useMemo(() => {
    if (!selectedProject) return [];
    return selectedProject.databaseBindings
      .map((b) => ({ binding: b, database: dbsMap.get(b.databaseId) }))
      .filter(
        (x): x is { binding: ProjectDatabaseBinding; database: DatabaseAsset } =>
          Boolean(x.database),
      );
  }, [selectedProject, dbsMap]);

  const projectTags = useMemo(() => {
    const ids = new Set<string>();
    for (const { machine } of boundMachines) {
      for (const tid of machine.tagIds) ids.add(tid);
    }
    return [...ids]
      .map((id) => tagsMap.get(id))
      .filter((t): t is Tag => Boolean(t));
  }, [boundMachines, tagsMap]);

  const visibleMachines = useMemo(() => {
    if (tagFilter === "all") return boundMachines;
    return boundMachines.filter((x) => x.machine.tagIds.includes(tagFilter));
  }, [boundMachines, tagFilter]);

  const activeMachinesInProject = boundMachines.filter(({ machine }) => {
    const st = runtimeStates[machine.id]?.status;
    return st === "running" || st === "starting";
  });

  const totalEffectiveTunnels = boundMachines.reduce((sum, { binding, machine }) => {
    const disabled = new Set(binding.disabledTunnelIds);
    return (
      sum +
      machine.tunnels.filter((t) => t.enabled && !disabled.has(t.id)).length
    );
  }, 0);

  const handleCopy = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`已复制${label}`);
    setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1500);
  };

  const handleSaveProject = async (project: Project) => {
    const exists = config.projects.some((p) => p.id === project.id);
    const nextProjects = exists
      ? config.projects.map((p) => (p.id === project.id ? project : p))
      : [...config.projects, project];
    await onSaveConfig({ ...config, projects: nextProjects });
    setSelectedProjectId(project.id);
    onNotify(
      exists
        ? `已更新项目「${project.name}」`
        : `已创建项目「${project.name}」`,
    );
  };

  const updateSelectedProject = async (updater: (p: Project) => Project) => {
    if (!selectedProject) return;
    const nextProjects = config.projects.map((p) =>
      p.id === selectedProject.id
        ? { ...updater(p), updatedAt: new Date().toISOString() }
        : p,
    );
    await onSaveConfig({ ...config, projects: nextProjects });
  };

  const handleSaveBindings = async (
    machineBindings: ProjectMachineBinding[],
    databaseBindings: ProjectDatabaseBinding[],
  ) => {
    await updateSelectedProject((p) => ({
      ...p,
      machineBindings,
      databaseBindings,
    }));
    onNotify("项目关联资产已更新");
  };

  const handleOneClickStart = async () => {
    if (!selectedProject) return;
    setBusyBatch(true);
    try {
      await onStartProject(
        selectedProject.id,
        tagFilter === "all" ? null : tagFilter,
      );
    } finally {
      setBusyBatch(false);
    }
  };

  const handleOneClickStop = async () => {
    if (!selectedProject) return;
    setBusyBatch(true);
    try {
      await onStopProject(selectedProject.id);
    } finally {
      setBusyBatch(false);
    }
  };

  const handleToggleSingleMachine = async (
    machine: SshMachine,
    disabledTunnelIds: string[],
  ) => {
    setBusyMachineIds((prev) => ({ ...prev, [machine.id]: true }));
    try {
      const st = runtimeStates[machine.id]?.status;
      if (st === "running" || st === "starting") {
        await onStopMachine(machine.id);
      } else {
        await onStartMachine(machine.id, disabledTunnelIds);
      }
    } finally {
      setBusyMachineIds((prev) => ({ ...prev, [machine.id]: false }));
    }
  };

  const handleTestDb = async (db: DatabaseAsset) => {
    setTestingDbId(db.id);
    try {
      const res = await testDbConnection(db);
      setDbResults((prev) => ({ ...prev, [db.id]: res }));
      onNotify(
        `${db.name}: ${res.message} (${res.latencyMs}ms)`,
        res.success ? "success" : "error",
      );
    } catch (e) {
      onNotify(String(e), "error");
    } finally {
      setTestingDbId(null);
    }
  };

  return (
    <div className="flex flex-1 min-w-0 h-full overflow-hidden">
      {/* Left Project List Sidebar (Projects are created ONLY here) */}
      <aside className="w-[252px] shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border)] h-full overflow-hidden">
        <div className="p-3 border-b border-[var(--border)] space-y-2.5 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                项目管理
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {config.projects.length} 个项目 · 本地环境一键编排
              </div>
            </div>
            <Button
              variant="primary"
              size="icon"
              title="新建项目"
              onClick={() => {
                setEditingProject(null);
                setProjectDialogOpen(true);
              }}
            >
              <Plus className="w-4 h-4" />
            </Button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索项目..."
              className="h-7 w-full rounded-md bg-[var(--bg-app)] border border-[var(--border)] pl-8 pr-2.5 text-xs outline-none focus:border-[var(--accent)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {filteredProjects.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {config.projects.length === 0 ? "暂无项目，点右上角 + 创建" : "无匹配项目"}
            </div>
          ) : (
            filteredProjects.map((p) => {
              const isSel = p.id === selectedProjectId;
              const activeCount = p.machineBindings.filter((b) => {
                const st = runtimeStates[b.machineId]?.status;
                return st === "running" || st === "starting";
              }).length;

              return (
                <div
                  key={p.id}
                  onClick={() => {
                    setSelectedProjectId(p.id);
                    setTagFilter("all");
                  }}
                  className={cn(
                    "group flex items-start gap-2.5 p-2.5 rounded-lg cursor-pointer border transition-colors",
                    isSel
                      ? "bg-[var(--bg-card)] border-[var(--accent)] shadow-xs"
                      : "border-transparent hover:bg-[var(--bg-hover)]",
                  )}
                >
                  <span
                    className="w-1 h-8 rounded-full shrink-0 mt-0.5"
                    style={{ backgroundColor: p.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {p.name}
                      </span>
                      <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                        {p.machineBindings.length}机/{p.databaseBindings.length}库
                      </span>
                    </div>
                    {activeCount > 0 ? (
                      <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--success)]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
                        {activeCount} 台隧道运行中
                      </div>
                    ) : (
                      <div className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {p.description || "暂未启动隧道"}
                      </div>
                    )}
                  </div>

                  <div
                    className="opacity-0 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-6 w-6">
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => {
                            setEditingProject(p);
                            setProjectDialogOpen(true);
                          }}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          编辑项目
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          danger
                          onSelect={() => setDeleteTarget(p)}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          删除项目
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Project Orchestration Workspace */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--bg-app)]">
        {!selectedProject ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="max-w-md text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
                <Boxes className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold text-[var(--text-primary)] m-0">
                  按项目维度精细化编排本地环境
                </h2>
                <p className="text-xs text-[var(--text-muted)] leading-relaxed m-0">
                  创建业务项目并引入资产库中的 SSH 机器与数据库连接，自动带入对应隧道资源，一键开启/切换整套本地开发联调环境。
                </p>
              </div>
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  setEditingProject(null);
                  setProjectDialogOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                新建第一个项目
              </Button>
            </div>
          </div>
        ) : (
          <>
            <header className="shrink-0 px-5 py-4 bg-[var(--bg-sidebar)] border-b border-[var(--border)] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: selectedProject.color }}
                    />
                    <h2 className="text-[15px] font-semibold text-[var(--text-primary)] m-0">
                      {selectedProject.name}
                    </h2>
                    <Badge variant="neutral" className="font-mono">
                      {boundMachines.length} 台机器 · {totalEffectiveTunnels} 条隧道 ·{" "}
                      {boundDatabases.length} 个数据库
                    </Badge>
                    {activeMachinesInProject.length > 0 && (
                      <Badge variant="success" className="font-mono">
                        {activeMachinesInProject.length} 台运行中
                      </Badge>
                    )}
                    {selectedProject.exclusiveTagMode && (
                      <Badge variant="accent">TAG 互斥切换</Badge>
                    )}
                  </div>
                  {selectedProject.description && (
                    <p className="text-xs text-[var(--text-muted)] m-0">
                      {selectedProject.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setBindDialogOpen(true)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    关联资产
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setEditingProject(selectedProject);
                      setProjectDialogOpen(true);
                    }}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    设置
                  </Button>
                  {activeMachinesInProject.length > 0 && (
                    <Button
                      variant="danger-outline"
                      size="sm"
                      loading={busyBatch}
                      onClick={handleOneClickStop}
                    >
                      <Square className="w-3 h-3" />
                      停止全部
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    size="sm"
                    loading={busyBatch}
                    disabled={boundMachines.length === 0}
                    onClick={handleOneClickStart}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    {tagFilter === "all"
                      ? "一键开启项目隧道"
                      : `一键开启 ${tagsMap.get(tagFilter)?.name ?? ""}`}
                  </Button>
                </div>
              </div>

              {/* Resource Tabs & TAG Quick Switch */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList>
                    <TabsTrigger value="tunnels">
                      <Network className="w-3.5 h-3.5" />
                      SSH 隧道资源 ({totalEffectiveTunnels})
                    </TabsTrigger>
                    <TabsTrigger value="databases">
                      <Database className="w-3.5 h-3.5" />
                      数据库资源 ({boundDatabases.length})
                    </TabsTrigger>
                    <TabsTrigger value="extensions">
                      <FileCode2 className="w-3.5 h-3.5" />
                      配置文件等扩展资源
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                {activeTab === "tunnels" && projectTags.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      按 TAG 筛选/切换：
                    </span>
                    <button
                      type="button"
                      onClick={() => setTagFilter("all")}
                      className={cn(
                        "px-2.5 py-0.5 rounded-full text-[11.5px] border cursor-pointer transition-colors",
                        tagFilter === "all"
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                          : "border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
                      )}
                    >
                      全部
                    </button>
                    {projectTags.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTagFilter(t.id)}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] border cursor-pointer transition-colors",
                          tagFilter === t.id
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium"
                            : "border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]",
                        )}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: t.color }}
                        />
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-5">
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                {/* Tab 1: Auto-imported SSH Tunnel Resources */}
                <TabsContent value="tunnels" className="space-y-3.5 outline-none">
                  {visibleMachines.length === 0 ? (
                    <div className="h-56 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)]/40 flex flex-col items-center justify-center gap-2.5 text-center">
                      <div className="text-xs text-[var(--text-muted)]">
                        {boundMachines.length === 0
                          ? "该项目暂未关联 SSH 机器，点击「关联资产」引入机器后将自动带入其下的全部隧道规则"
                          : "当前 TAG 筛选下没有关联机器"}
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setBindDialogOpen(true)}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        选择关联机器
                      </Button>
                    </div>
                  ) : (
                    visibleMachines.map(({ binding, machine }) => {
                      const st = runtimeStates[machine.id]?.status ?? "stopped";
                      const active = st === "running" || st === "starting";

                      return (
                        <div
                          key={machine.id}
                          className={cn(
                            "rounded-xl border bg-[var(--bg-card)] overflow-hidden transition-colors",
                            active
                              ? "border-[var(--success)]/60"
                              : "border-[var(--border)]",
                          )}
                        >
                          {/* Machine Header Row */}
                          <div className="px-4 py-3 bg-[var(--bg-subtle)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 flex-wrap min-w-0">
                              <Server
                                className="w-4 h-4 shrink-0"
                                style={{
                                  color: active
                                    ? "var(--success)"
                                    : "var(--text-secondary)",
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => onJumpToMachine(machine.id)}
                                className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                              >
                                {machine.name}
                                <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                              </button>
                              <TagDots
                                tagIds={machine.tagIds}
                                tagsMap={tagsMap}
                                size={8}
                              />
                              <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
                                {formatSshTarget(machine)}
                              </span>
                              <Badge
                                variant={
                                  st === "running"
                                    ? "success"
                                    : st === "starting"
                                      ? "warning"
                                      : st === "error"
                                        ? "danger"
                                        : "neutral"
                                }
                              >
                                {st === "running"
                                  ? "运行中"
                                  : st === "starting"
                                    ? "连接中..."
                                    : st === "error"
                                      ? "异常"
                                      : "未启动"}
                              </Badge>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[var(--text-secondary)] cursor-pointer select-none">
                                <Checkbox
                                  checked={binding.autoStart}
                                  onCheckedChange={(checked) =>
                                    updateSelectedProject((p) => ({
                                      ...p,
                                      machineBindings: p.machineBindings.map(
                                        (b) =>
                                          b.machineId === machine.id
                                            ? { ...b, autoStart: checked }
                                            : b,
                                      ),
                                    }))
                                  }
                                />
                                <span>一键开启包含</span>
                              </label>

                              <Button
                                variant={active ? "danger-outline" : "primary"}
                                size="xs"
                                loading={Boolean(busyMachineIds[machine.id])}
                                onClick={() =>
                                  handleToggleSingleMachine(
                                    machine,
                                    binding.disabledTunnelIds,
                                  )
                                }
                              >
                                {active ? (
                                  <>
                                    <Square className="w-2.5 h-2.5" />
                                    停止
                                  </>
                                ) : (
                                  <>
                                    <Play className="w-2.5 h-2.5" />
                                    启动
                                  </>
                                )}
                              </Button>

                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedProject((p) => ({
                                    ...p,
                                    machineBindings: p.machineBindings.filter(
                                      (b) => b.machineId !== machine.id,
                                    ),
                                  }))
                                }
                                className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                              >
                                移出
                              </button>
                            </div>
                          </div>

                          {/* Brought-in Tunnel Rules */}
                          <div className="divide-y divide-[var(--border)]">
                            {machine.tunnels.length === 0 ? (
                              <div className="px-4 py-3 text-xs text-[var(--text-muted)]">
                                该机器暂无端口转发规则
                              </div>
                            ) : (
                              machine.tunnels.map((r) => {
                                const muted = binding.disabledTunnelIds.includes(
                                  r.id,
                                );
                                const effective = r.enabled && !muted;
                                const ep = formatRuleEndpoints(r);
                                const copyId = `p-rule-${r.id}`;

                                return (
                                  <div
                                    key={r.id}
                                    className={cn(
                                      "px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs",
                                      !effective && "opacity-45",
                                    )}
                                  >
                                    <div className="flex items-center gap-2.5">
                                      <Checkbox
                                        checked={!muted}
                                        disabled={!r.enabled}
                                        onCheckedChange={(checked) =>
                                          updateSelectedProject((p) => ({
                                            ...p,
                                            machineBindings:
                                              p.machineBindings.map((b) => {
                                                if (b.machineId !== machine.id)
                                                  return b;
                                                const nextDisabled = checked
                                                  ? b.disabledTunnelIds.filter(
                                                      (id) => id !== r.id,
                                                    )
                                                  : [
                                                      ...b.disabledTunnelIds,
                                                      r.id,
                                                    ];
                                                return {
                                                  ...b,
                                                  disabledTunnelIds: nextDisabled,
                                                };
                                              }),
                                          }))
                                        }
                                      />
                                      <Badge
                                        variant={
                                          r.forwardType === "local"
                                            ? "accent"
                                            : r.forwardType === "remote"
                                              ? "warning"
                                              : "neutral"
                                        }
                                        className="font-mono"
                                      >
                                        {ep.typeLabel}
                                      </Badge>
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {r.name}
                                      </span>
                                      {!r.enabled && (
                                        <span className="text-[11px] text-[var(--text-muted)]">
                                          (源机器已禁用)
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2.5 font-mono text-xs">
                                      <span
                                        className={cn(
                                          "select-text",
                                          st === "running" &&
                                            effective &&
                                            "text-[var(--success)] font-medium",
                                        )}
                                      >
                                        {ep.listen}
                                      </span>
                                      <span className="text-[var(--text-muted)]">
                                        {ep.direction}
                                      </span>
                                      <span className="text-[var(--text-secondary)] select-text">
                                        {ep.target}
                                      </span>
                                      <Button
                                        variant="ghost"
                                        size="xs"
                                        onClick={() =>
                                          handleCopy(
                                            copyId,
                                            ep.listen,
                                            `地址 ${ep.listen}`,
                                          )
                                        }
                                      >
                                        {copiedKey === copyId ? (
                                          <Check className="w-3 h-3 text-[var(--success)]" />
                                        ) : (
                                          <Copy className="w-3 h-3" />
                                        )}
                                      </Button>
                                    </div>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </TabsContent>

                {/* Tab 2: Brought-in Database Resources */}
                <TabsContent value="databases" className="space-y-3 outline-none">
                  {boundDatabases.length === 0 ? (
                    <div className="h-56 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)]/40 flex flex-col items-center justify-center gap-2.5 text-center">
                      <div className="text-xs text-[var(--text-muted)]">
                        暂未关联数据库资产，点击「关联资产」引入 MySQL / PG / Redis / Mongo 等数据库连接
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setBindDialogOpen(true)}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        关联数据库
                      </Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                      {boundDatabases.map(({ database }) => {
                        const eng = DB_ENGINE_MAP[database.dbType];
                        const uri = buildDatabaseUri(database, false);
                        const res = dbResults[database.id];
                        return (
                          <div
                            key={database.id}
                            className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <Database
                                    className="w-4 h-4 shrink-0"
                                    style={{ color: eng.color }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => onJumpToDatabase(database.id)}
                                    className="text-xs font-semibold hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    {database.name}
                                    <ExternalLink className="w-3 h-3 text-[var(--text-muted)]" />
                                  </button>
                                  <Badge variant="neutral" className="font-mono">
                                    {eng.label}
                                  </Badge>
                                  <TagDots
                                    tagIds={database.tagIds}
                                    tagsMap={tagsMap}
                                    size={7}
                                  />
                                </div>
                                <div className="text-[11px] font-mono text-[var(--text-muted)] mt-1 truncate select-text">
                                  {uri}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  updateSelectedProject((p) => ({
                                    ...p,
                                    databaseBindings: p.databaseBindings.filter(
                                      (b) => b.databaseId !== database.id,
                                    ),
                                  }))
                                }
                                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer shrink-0"
                              >
                                移出
                              </button>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                              <div className="flex items-center gap-1.5">
                                {database.sshTunnel.enabled && (
                                  <Badge variant="accent">经 SSH</Badge>
                                )}
                                {res && (
                                  <Badge
                                    variant={res.success ? "success" : "danger"}
                                    className="font-mono"
                                  >
                                    {res.success
                                      ? `通 · ${res.latencyMs}ms`
                                      : "连接失败"}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  loading={testingDbId === database.id}
                                  onClick={() => handleTestDb(database)}
                                >
                                  <PlugZap className="w-3 h-3" />
                                  测连
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() =>
                                    handleCopy(
                                      `p-db-${database.id}`,
                                      uri,
                                      "连接 URI",
                                    )
                                  }
                                >
                                  <Copy className="w-3 h-3" />
                                  URI
                                </Button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </TabsContent>

                {/* Tab 3: Future Resource Extension Slot */}
                <TabsContent value="extensions" className="outline-none">
                  <div className="p-6 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)]/60 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <FileCode2 className="w-4 h-4 text-[var(--accent)]" />
                      项目扩展资源带入位（架构已预留）
                    </div>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed m-0 max-w-2xl">
                      当前项目已支持自动带入所选 SSH 机器的端口转发隧道与关联数据库资产；后续引入的本地配置文件（如 <code>.env</code> 环境变量模板、Nginx/Kubeconfig 片段、项目启动脚本）也将以同样方式挂载到资产或项目下，配合「一键开启」完成整套本地环境自动化搭建。
                    </p>
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          </>
        )}
      </main>

      <ProjectDialog
        open={projectDialogOpen}
        onOpenChange={setProjectDialogOpen}
        editingProject={editingProject}
        onSave={handleSaveProject}
      />

      {selectedProject && (
        <BindAssetsDialog
          open={bindDialogOpen}
          onOpenChange={setBindDialogOpen}
          project={selectedProject}
          machines={config.machines}
          databases={config.databases}
          tagsMap={tagsMap}
          onSaveBindings={handleSaveBindings}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={`删除项目「${deleteTarget?.name ?? ""}」？`}
        description="删除项目不会删除资产库中的 SSH 机器和数据库连接，仅移除该项目的编排关系。"
        confirmText="确认删除"
        danger
        onConfirm={async () => {
          if (!deleteTarget) return;
          await onSaveConfig({
            ...config,
            projects: config.projects.filter((p) => p.id !== deleteTarget.id),
          });
          onNotify(`已删除项目「${deleteTarget.name}」`);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
