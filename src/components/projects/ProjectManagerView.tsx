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
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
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
  Tooltip,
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

  const totalEffectiveTunnels = boundMachines.reduce(
    (sum, { binding, machine }) => {
      const disabled = new Set(binding.disabledTunnelIds);
      return (
        sum +
        machine.tunnels.filter((t) => t.enabled && !disabled.has(t.id)).length
      );
    },
    0,
  );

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
      {/* Compact Project Sidebar */}
      <aside className="w-[244px] shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border)] h-full overflow-hidden">
        <div className="px-3 pt-3 pb-2.5 space-y-2 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[var(--text-primary)] tracking-tight">
              项目
            </span>
            <Tooltip content="新建项目">
              <button
                type="button"
                onClick={() => {
                  setEditingProject(null);
                  setProjectDialogOpen(true);
                }}
                className="w-6 h-6 rounded-md inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </Tooltip>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索..."
              className="h-7 w-full rounded-md bg-[var(--bg-card)] border border-[var(--border)] pl-7 pr-2.5 text-xs outline-none focus:border-[var(--border-strong)]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
          {filteredProjects.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              {config.projects.length === 0 ? "暂无项目" : "无匹配结果"}
            </div>
          ) : (
            filteredProjects.map((p) => {
              const isSel = p.id === selectedProjectId;
              const activeCount = p.machineBindings.filter((b) => {
                const st = runtimeStates[b.machineId]?.status;
                return st === "running" || st === "starting";
              }).length;

              return (
                <ContextMenu key={p.id}>
                  <ContextMenuTrigger asChild>
                    <div
                      onClick={() => {
                        setSelectedProjectId(p.id);
                        setTagFilter("all");
                      }}
                      className={cn(
                        "group flex items-center justify-between gap-2 px-2.5 py-2 rounded-md cursor-pointer transition-colors",
                        isSel
                          ? "bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: p.color }}
                        />
                        <span className="text-[12.5px] truncate">{p.name}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {activeCount > 0 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
                        )}
                        <span className="text-[11px] font-mono text-[var(--text-muted)]">
                          {p.machineBindings.length}
                        </span>
                        <div
                          className="opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className="p-0.5 rounded hover:bg-[var(--bg-card)] text-[var(--text-muted)] cursor-pointer"
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => {
                                  setEditingProject(p);
                                  setProjectDialogOpen(true);
                                }}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                编辑
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                danger
                                onSelect={() => setDeleteTarget(p)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                删除
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </div>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem
                      disabled={p.machineBindings.length === 0}
                      onSelect={() => onStartProject(p.id, null)}
                    >
                      <Zap className="w-3.5 h-3.5 text-[var(--accent)]" />
                      <span>一键开启隧道</span>
                    </ContextMenuItem>
                    {activeCount > 0 && (
                      <ContextMenuItem
                        danger
                        onSelect={() => onStopProject(p.id)}
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>停止全部隧道</span>
                      </ContextMenuItem>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      onSelect={() => {
                        setSelectedProjectId(p.id);
                        setBindDialogOpen(true);
                      }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>关联资产</span>
                    </ContextMenuItem>
                    <ContextMenuItem
                      onSelect={() => {
                        setEditingProject(p);
                        setProjectDialogOpen(true);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>编辑项目</span>
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    <ContextMenuItem
                      danger
                      onSelect={() => setDeleteTarget(p)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>删除项目</span>
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              );
            })
          )}
        </div>
      </aside>

      {/* Clean Right Project Stage */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--bg-app)]">
        {!selectedProject ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="text-center space-y-3">
              <Boxes className="w-8 h-8 text-[var(--text-muted)] mx-auto opacity-60" />
              <div className="text-sm font-medium text-[var(--text-primary)]">
                暂无项目
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingProject(null);
                  setProjectDialogOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                新建项目
              </Button>
            </div>
          </div>
        ) : (
          <>
            <header className="shrink-0 px-6 pt-4 bg-[var(--bg-card)] border-b border-[var(--border)]">
              {/* Top Row: Title & Actions */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: selectedProject.color }}
                  />
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate m-0">
                    {selectedProject.name}
                  </h2>
                  {activeMachinesInProject.length > 0 && (
                    <span className="text-[11.5px] font-mono text-[var(--success)] shrink-0">
                      ● {activeMachinesInProject.length} 运行中
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setBindDialogOpen(true)}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    关联资产
                  </Button>
                  <Tooltip content="项目设置">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditingProject(selectedProject);
                        setProjectDialogOpen(true);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                  </Tooltip>
                  {activeMachinesInProject.length > 0 && (
                    <Button
                      variant="danger-outline"
                      size="sm"
                      loading={busyBatch}
                      onClick={handleOneClickStop}
                    >
                      <Square className="w-3 h-3" />
                      全停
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
                      ? "一键开启"
                      : `开启 ${tagsMap.get(tagFilter)?.name ?? ""}`}
                  </Button>
                </div>
              </div>

              {/* Underline Tabs + Inline Quiet TAG Filter */}
              <div className="mt-3 flex items-center justify-between gap-3 flex-wrap">
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList>
                    <TabsTrigger value="tunnels">
                      <Network className="w-3.5 h-3.5" />
                      隧道 ({totalEffectiveTunnels})
                    </TabsTrigger>
                    <TabsTrigger value="databases">
                      <Database className="w-3.5 h-3.5" />
                      数据库 ({boundDatabases.length})
                    </TabsTrigger>
                    <TabsTrigger value="extensions">
                      <FileCode2 className="w-3.5 h-3.5" />
                      扩展资源
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                {activeTab === "tunnels" && projectTags.length > 0 && (
                  <div className="flex items-center gap-1 pb-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setTagFilter("all")}
                      className={cn(
                        "px-2 py-0.5 rounded-md text-[11px] transition-colors cursor-pointer",
                        tagFilter === "all"
                          ? "bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium"
                          : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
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
                          "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] transition-colors cursor-pointer",
                          tagFilter === t.id
                            ? "bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                        )}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: t.color }}
                        />
                        {t.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </header>

            <div className="flex-1 overflow-y-auto px-6 py-5">
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                {/* Tab 1: SSH Tunnels */}
                <TabsContent value="tunnels" className="space-y-3 outline-none">
                  {visibleMachines.length === 0 ? (
                    <div className="h-48 rounded-xl border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center gap-2.5">
                      <span className="text-xs text-[var(--text-muted)]">
                        暂未关联 SSH 机器
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setBindDialogOpen(true)}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        关联机器
                      </Button>
                    </div>
                  ) : (
                    visibleMachines.map(({ binding, machine }) => {
                      const st = runtimeStates[machine.id]?.status ?? "stopped";
                      const active = st === "running" || st === "starting";

                      return (
                        <div
                          key={machine.id}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden"
                        >
                          <div className="px-4 py-2.5 bg-[var(--bg-subtle)]/70 border-b border-[var(--border)] flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Server
                                className="w-3.5 h-3.5 shrink-0"
                                style={{
                                  color: active
                                    ? "var(--success)"
                                    : "var(--text-muted)",
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => onJumpToMachine(machine.id)}
                                className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer truncate"
                              >
                                {machine.name}
                                <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                              </button>
                              <TagDots
                                tagIds={machine.tagIds}
                                tagsMap={tagsMap}
                                size={7}
                              />
                              <span className="font-mono text-[11px] text-[var(--text-muted)] truncate hidden md:inline">
                                {formatSshTarget(machine)}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <Tooltip content="参与一键开启">
                                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] cursor-pointer">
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
                                  <span>默认开启</span>
                                </label>
                              </Tooltip>

                              <Button
                                variant={active ? "danger-outline" : "secondary"}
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
                                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                              >
                                移出
                              </button>
                            </div>
                          </div>

                          <div className="divide-y divide-[var(--border)]">
                            {machine.tunnels.map((r) => {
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
                                    "px-4 py-2 flex items-center justify-between gap-3 text-xs",
                                    !effective && "opacity-40",
                                  )}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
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
                                    <span className="font-medium text-[var(--text-primary)] whitespace-nowrap">
                                      {r.name}
                                    </span>
                                    <span className="px-1.5 py-0.2 rounded bg-[var(--bg-subtle)] text-[10.5px] font-mono text-[var(--text-muted)]">
                                      {r.forwardType === "local"
                                        ? "-L"
                                        : r.forwardType === "remote"
                                          ? "-R"
                                          : "-D"}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-2 font-mono text-xs shrink-0">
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
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleCopy(
                                          copyId,
                                          ep.listen,
                                          `地址 ${ep.listen}`,
                                        )
                                      }
                                      className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                    >
                                      {copiedKey === copyId ? (
                                        <Check className="w-3 h-3 text-[var(--success)]" />
                                      ) : (
                                        <Copy className="w-3 h-3" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })
                  )}
                </TabsContent>

                {/* Tab 2: Databases */}
                <TabsContent value="databases" className="outline-none">
                  {boundDatabases.length === 0 ? (
                    <div className="h-48 rounded-xl border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center gap-2.5">
                      <span className="text-xs text-[var(--text-muted)]">
                        暂未关联数据库
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setBindDialogOpen(true)}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        关联数据库
                      </Button>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] divide-y divide-[var(--border)]">
                      {boundDatabases.map(({ database }) => {
                        const eng = DB_ENGINE_MAP[database.dbType];
                        const uri = buildDatabaseUri(database, false);
                        const res = dbResults[database.id];
                        return (
                          <div
                            key={database.id}
                            className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <Database
                                className="w-4 h-4 shrink-0"
                                style={{ color: eng.color }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onJumpToDatabase(database.id)}
                                    className="text-[13px] font-medium hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer truncate"
                                  >
                                    {database.name}
                                    <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                                  </button>
                                  <span className="text-[11px] font-mono text-[var(--text-muted)]">
                                    {eng.shortLabel}
                                  </span>
                                  <TagDots
                                    tagIds={database.tagIds}
                                    tagsMap={tagsMap}
                                    size={7}
                                  />
                                </div>
                                <div className="text-[11.5px] font-mono text-[var(--text-muted)] truncate mt-0.5 select-text">
                                  {uri}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {res && (
                                <Badge
                                  variant={res.success ? "success" : "danger"}
                                  className="font-mono"
                                >
                                  {res.success ? `${res.latencyMs}ms` : "失败"}
                                </Badge>
                              )}
                              <Button
                                variant="secondary"
                                size="xs"
                                loading={testingDbId === database.id}
                                onClick={() => handleTestDb(database)}
                              >
                                <PlugZap className="w-3 h-3" />
                                测连
                              </Button>
                              <Tooltip content="复制 URI">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    handleCopy(
                                      `p-db-${database.id}`,
                                      uri,
                                      "连接 URI",
                                    )
                                  }
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </Button>
                              </Tooltip>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </TabsContent>

                {/* Tab 3: Extensions */}
                <TabsContent value="extensions" className="outline-none">
                  <div className="h-44 rounded-xl border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center gap-1.5 text-center px-6">
                    <FileCode2 className="w-5 h-5 text-[var(--text-muted)] opacity-60" />
                    <div className="text-xs font-medium text-[var(--text-secondary)]">
                      配置文件 / 环境变量 / 脚本扩展位
                    </div>
                    <div className="text-[11.5px] text-[var(--text-muted)]">
                      后续挂载到机器的配置文件与脚本将自动带入此处
                    </div>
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
        description="仅移除项目编排关系，资产库中的 SSH 机器和数据库均保留。"
        confirmText="删除"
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
