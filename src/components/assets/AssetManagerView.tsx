import { useEffect, useMemo, useState } from "react";
import { Bolt, FolderUp, Plus, Server } from "lucide-react";
import { Button, ConfirmDialog } from "@/components/ui/primitives";
import {
  AssetTreeSidebar,
  type AssetDirectoryGroup,
  type AssetGroupBy,
  type AssetKindFilter,
  type AssetSelection,
} from "@/components/assets/AssetTreeSidebar";
import { AssetDirectoryView } from "@/components/assets/AssetDirectoryView";
import {
  SshMachineDetail,
  type SshDetailTab,
} from "@/components/assets/SshMachineDetail";
import { DatabaseDetail } from "@/components/assets/DatabaseDetail";
import { TagManagerDialog } from "@/components/assets/TagManagerDialog";
import { SshMachineDialog } from "@/components/assets/SshMachineDialog";
import { DatabaseDialog } from "@/components/assets/DatabaseDialog";
import { testDbConnection } from "@/lib/tauri";
import { createDemoWorkspace, createId } from "@/lib/utils";
import type {
  AppConfig,
  DatabaseAsset,
  LogEntry,
  MachineRuntimeState,
  SshMachine,
  Tag,
} from "@/types/assets";

interface AssetManagerViewProps {
  config: AppConfig;
  runtimeStates: Record<string, MachineRuntimeState>;
  logsByMachine: Record<string, LogEntry[]>;
  externalSelection?: AssetSelection | null;
  onClearExternalSelection?: () => void;
  onSaveConfig: (next: AppConfig) => Promise<void>;
  onStartMachine: (machineId: string) => Promise<void>;
  onStopMachine: (machineId: string) => Promise<void>;
  onRestartMachine: (machineId: string) => Promise<void>;
  onStopMachinesBatch: (machineIds: string[]) => Promise<void>;
  onStopAll: () => Promise<void>;
  onOpenLogMachine: (machineId: string) => Promise<void>;
  onClearLogs: (machineId: string) => Promise<void>;
  onJumpToProject: (projectId: string) => void;
  onOpenConfigTransfer: () => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function AssetManagerView({
  config,
  runtimeStates,
  logsByMachine,
  externalSelection,
  onClearExternalSelection,
  onSaveConfig,
  onStartMachine,
  onStopMachine,
  onRestartMachine,
  onStopMachinesBatch,
  onStopAll,
  onOpenLogMachine,
  onClearLogs,
  onJumpToProject,
  onOpenConfigTransfer,
  onNotify,
}: AssetManagerViewProps) {
  const [groupBy, setGroupBy] = useState<AssetGroupBy>("tag");
  const [kindFilter, setKindFilter] = useState<AssetKindFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );
  const [selection, setSelection] = useState<AssetSelection>({
    type: "group",
    groupKey: "all",
  });
  const [requestedSshTab, setRequestedSshTab] =
    useState<SshDetailTab>("tunnels");

  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [machineDialogOpen, setMachineDialogOpen] = useState(false);
  const [editingMachine, setEditingMachine] = useState<SshMachine | null>(null);
  const [dbDialogOpen, setDbDialogOpen] = useState(false);
  const [editingDb, setEditingDb] = useState<DatabaseAsset | null>(null);
  const [explicitCreateTagId, setExplicitCreateTagId] = useState<string | null>(
    null,
  );

  const [busyMachineIds, setBusyMachineIds] = useState<Record<string, boolean>>(
    {},
  );
  const [dirtyMachineIds, setDirtyMachineIds] = useState<
    Record<string, boolean>
  >({});
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmText?: string;
    danger?: boolean;
    onConfirm: () => Promise<void> | void;
  }>({
    open: false,
    title: "",
    description: "",
    onConfirm: () => {},
  });

  useEffect(() => {
    if (externalSelection) {
      setSelection(externalSelection);
      setRequestedSshTab("tunnels");
      onClearExternalSelection?.();
    }
  }, [externalSelection, onClearExternalSelection]);

  useEffect(() => {
    if (selection.type === "machine") {
      onOpenLogMachine(selection.machineId).catch(() => {});
    }
  }, [selection, onOpenLogMachine]);

  const tagsMap = useMemo(
    () => new Map(config.tags.map((t) => [t.id, t])),
    [config.tags],
  );
  const machinesMap = useMemo(
    () => new Map(config.machines.map((m) => [m.id, m])),
    [config.machines],
  );
  const databasesMap = useMemo(
    () => new Map(config.databases.map((d) => [d.id, d])),
    [config.databases],
  );

  const usageCountByTagId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const m of config.machines) {
      for (const tid of m.tagIds) counts[tid] = (counts[tid] ?? 0) + 1;
    }
    for (const d of config.databases) {
      for (const tid of d.tagIds) counts[tid] = (counts[tid] ?? 0) + 1;
    }
    return counts;
  }, [config.machines, config.databases]);

  const groups = useMemo<AssetDirectoryGroup[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchMachine = (m: SshMachine) => {
      if (kindFilter === "db") return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.connection.host.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.tagIds.some((tid) =>
          tagsMap.get(tid)?.name.toLowerCase().includes(q),
        )
      );
    };
    const matchDb = (d: DatabaseAsset) => {
      if (kindFilter === "ssh") return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.host.toLowerCase().includes(q) ||
        d.dbType.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.tagIds.some((tid) =>
          tagsMap.get(tid)?.name.toLowerCase().includes(q),
        )
      );
    };

    const filteredMachines = config.machines.filter(matchMachine);
    const filteredDbs = config.databases.filter(matchDb);

    if (groupBy === "tag") {
      const list: AssetDirectoryGroup[] = config.tags.map((tag) => ({
        key: tag.id,
        title: tag.name,
        subtitle: tag.description,
        color: tag.color,
        kind: "tag",
        machines: filteredMachines.filter((m) => m.tagIds.includes(tag.id)),
        databases: filteredDbs.filter((d) => d.tagIds.includes(tag.id)),
      }));
      const untaggedM = filteredMachines.filter((m) => m.tagIds.length === 0);
      const untaggedD = filteredDbs.filter((d) => d.tagIds.length === 0);
      if (untaggedM.length > 0 || untaggedD.length > 0) {
        list.push({
          key: "untagged",
          title: "未打标签",
          subtitle: "",
          color: null,
          kind: "untagged",
          machines: untaggedM,
          databases: untaggedD,
        });
      }
      return list;
    }

    if (groupBy === "project") {
      const boundMachineIds = new Set<string>();
      const boundDbIds = new Set<string>();
      const list: AssetDirectoryGroup[] = config.projects.map((p) => {
        p.machineBindings.forEach((b) => boundMachineIds.add(b.machineId));
        p.databaseBindings.forEach((b) => boundDbIds.add(b.databaseId));
        return {
          key: p.id,
          title: p.name,
          subtitle: p.description,
          color: p.color,
          kind: "project",
          machines: p.machineBindings
            .map((b) => machinesMap.get(b.machineId))
            .filter((m): m is SshMachine => Boolean(m) && matchMachine(m!)),
          databases: p.databaseBindings
            .map((b) => databasesMap.get(b.databaseId))
            .filter((d): d is DatabaseAsset => Boolean(d) && matchDb(d!)),
        };
      });
      const unassignedM = filteredMachines.filter(
        (m) => !boundMachineIds.has(m.id),
      );
      const unassignedD = filteredDbs.filter((d) => !boundDbIds.has(d.id));
      if (unassignedM.length > 0 || unassignedD.length > 0) {
        list.push({
          key: "unassigned",
          title: "未归属项目",
          subtitle: "",
          color: null,
          kind: "unassigned",
          machines: unassignedM,
          databases: unassignedD,
        });
      }
      return list;
    }

    return [
      {
        key: "all",
        title: "全部资产",
        subtitle: "",
        color: null,
        kind: "all",
        machines: filteredMachines,
        databases: filteredDbs,
      },
    ];
  }, [
    config.tags,
    config.machines,
    config.databases,
    config.projects,
    groupBy,
    kindFilter,
    searchQuery,
    tagsMap,
    machinesMap,
    databasesMap,
  ]);

  const defaultTagIdsForCreate = useMemo(() => {
    if (explicitCreateTagId && tagsMap.has(explicitCreateTagId)) {
      return [explicitCreateTagId];
    }
    if (
      groupBy === "tag" &&
      selection.type === "group" &&
      tagsMap.has(selection.groupKey)
    ) {
      return [selection.groupKey];
    }
    return [];
  }, [explicitCreateTagId, groupBy, selection, tagsMap]);

  const runMachineAction = async (
    machineId: string,
    fn: () => Promise<void>,
  ) => {
    setBusyMachineIds((prev) => ({ ...prev, [machineId]: true }));
    try {
      await fn();
      setDirtyMachineIds((prev) => {
        if (!prev[machineId]) return prev;
        const next = { ...prev };
        delete next[machineId];
        return next;
      });
    } finally {
      setBusyMachineIds((prev) => ({ ...prev, [machineId]: false }));
    }
  };

  const handleToggleMachine = (m: SshMachine) => {
    const st = runtimeStates[m.id]?.status;
    if (st === "running" || st === "starting") {
      return runMachineAction(m.id, () => onStopMachine(m.id));
    }
    return runMachineAction(m.id, () => onStartMachine(m.id));
  };

  const handleSaveTags = async (nextTags: Tag[]) => {
    await onSaveConfig({ ...config, tags: nextTags });
    onNotify("TAG 已保存");
  };

  const handleSaveMachine = async (machine: SshMachine, quiet = false) => {
    const exists = config.machines.some((m) => m.id === machine.id);
    const nextMachines = exists
      ? config.machines.map((m) => (m.id === machine.id ? machine : m))
      : [...config.machines, machine];
    await onSaveConfig({ ...config, machines: nextMachines });
    if (!exists) {
      setSelection({
        type: "machine",
        machineId: machine.id,
        fromGroupKey: machine.tagIds[0] ?? "all",
      });
      setRequestedSshTab("tunnels");
    }

    const st = runtimeStates[machine.id]?.status;
    if (exists && (st === "running" || st === "starting")) {
      setDirtyMachineIds((prev) => ({ ...prev, [machine.id]: true }));
      if (!quiet) {
        onNotify("配置已保存，点击上方「重启生效」即可应用", "info");
      }
    } else if (!quiet) {
      onNotify(exists ? `已保存「${machine.name}」` : `已创建「${machine.name}」`);
    }
  };

  const handleCloneMachine = async (machine: SshMachine) => {
    const now = new Date().toISOString();
    const cloned: SshMachine = {
      ...structuredClone(machine),
      id: createId(),
      name: `${machine.name}-copy`,
      tunnels: machine.tunnels.map((t) => ({ ...t, id: createId() })),
      createdAt: now,
      updatedAt: now,
    };
    await onSaveConfig({ ...config, machines: [...config.machines, cloned] });
    setSelection({
      type: "machine",
      machineId: cloned.id,
      fromGroupKey: cloned.tagIds[0] ?? "all",
    });
    setRequestedSshTab("settings");
    onNotify(`已克隆「${machine.name}」`);
  };

  const handleDeleteMachine = (machine: SshMachine) => {
    setConfirmState({
      open: true,
      title: `删除「${machine.name}」？`,
      description: "删除后将停止该机器的活跃隧道，并移除各项目对它的引用。",
      confirmText: "删除",
      danger: true,
      onConfirm: async () => {
        await onStopMachine(machine.id);
        await onSaveConfig({
          ...config,
          machines: config.machines.filter((m) => m.id !== machine.id),
        });
        setSelection({ type: "group", groupKey: "all" });
        onNotify(`已删除「${machine.name}」`);
      },
    });
  };

  const handleSaveDb = async (db: DatabaseAsset) => {
    const exists = config.databases.some((d) => d.id === db.id);
    const nextDbs = exists
      ? config.databases.map((d) => (d.id === db.id ? db : d))
      : [...config.databases, db];
    await onSaveConfig({ ...config, databases: nextDbs });
    setSelection({
      type: "database",
      databaseId: db.id,
      fromGroupKey: db.tagIds[0] ?? "all",
    });
    onNotify(exists ? `已保存「${db.name}」` : `已创建「${db.name}」`);
  };

  const handleCloneDb = async (db: DatabaseAsset) => {
    const now = new Date().toISOString();
    const cloned: DatabaseAsset = {
      ...structuredClone(db),
      id: createId(),
      name: `${db.name}-copy`,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveConfig({ ...config, databases: [...config.databases, cloned] });
    setSelection({
      type: "database",
      databaseId: cloned.id,
      fromGroupKey: cloned.tagIds[0] ?? "all",
    });
    setEditingDb(cloned);
    setDbDialogOpen(true);
    onNotify(`已克隆「${db.name}」`);
  };

  const handleDeleteDb = (db: DatabaseAsset) => {
    setConfirmState({
      open: true,
      title: `删除「${db.name}」？`,
      description: "删除后将自动移除各项目对该数据库的引用。",
      confirmText: "删除",
      danger: true,
      onConfirm: async () => {
        await onSaveConfig({
          ...config,
          databases: config.databases.filter((d) => d.id !== db.id),
        });
        setSelection({ type: "group", groupKey: "all" });
        onNotify(`已删除「${db.name}」`);
      },
    });
  };

  const handleQuickTestDb = async (db: DatabaseAsset) => {
    try {
      onNotify(`正在测试 ${db.name}...`, "info");
      const res = await testDbConnection(db);
      onNotify(
        `${db.name}: ${res.message} (${res.latencyMs}ms)`,
        res.success ? "success" : "error",
      );
    } catch (e) {
      onNotify(`${db.name}: ${String(e)}`, "error");
    }
  };

  const handleLoadDemo = async () => {
    const demo = createDemoWorkspace();
    await onSaveConfig(demo);
    setSelection({ type: "group", groupKey: demo.tags[0]?.id ?? "all" });
    onNotify("已载入示例资产");
  };

  const isEmptyWorkspace =
    config.tags.length === 0 &&
    config.machines.length === 0 &&
    config.databases.length === 0;

  const activeDirectoryGroup = useMemo<AssetDirectoryGroup>(() => {
    if (selection.type === "group" && selection.groupKey !== "all") {
      const found = groups.find((g) => g.key === selection.groupKey);
      if (found) return found;
    }
    return {
      key: "all",
      title: "全部资产",
      subtitle: "",
      color: null,
      kind: "all",
      machines: kindFilter === "db" ? [] : config.machines,
      databases: kindFilter === "ssh" ? [] : config.databases,
    };
  }, [selection, groups, config.machines, config.databases, kindFilter]);

  const selectedMachine =
    selection.type === "machine"
      ? machinesMap.get(selection.machineId) ?? null
      : null;
  const selectedDb =
    selection.type === "database"
      ? databasesMap.get(selection.databaseId) ?? null
      : null;

  const parentGroupMeta = useMemo(() => {
    if (
      (selection.type === "machine" || selection.type === "database") &&
      selection.fromGroupKey &&
      selection.fromGroupKey !== "all"
    ) {
      const found = groups.find((g) => g.key === selection.fromGroupKey);
      if (found) {
        return { key: found.key, title: found.title, color: found.color };
      }
    }
    return null;
  }, [selection, groups]);

  return (
    <div className="flex flex-1 min-w-0 h-full overflow-hidden">
      <AssetTreeSidebar
        tags={config.tags}
        tagsMap={tagsMap}
        machines={config.machines}
        databases={config.databases}
        projects={config.projects}
        groups={groups}
        runtimeStates={runtimeStates}
        groupBy={groupBy}
        kindFilter={kindFilter}
        searchQuery={searchQuery}
        expandedGroups={expandedGroups}
        selection={selection}
        onGroupByChange={(mode) => {
          setGroupBy(mode);
          setSelection({ type: "group", groupKey: "all" });
        }}
        onKindFilterChange={setKindFilter}
        onSearchChange={setSearchQuery}
        onToggleExpand={(key) =>
          setExpandedGroups((prev) => ({
            ...prev,
            [key]: !(prev[key] !== false),
          }))
        }
        onSelect={(sel) => {
          setSelection(sel);
          setRequestedSshTab("tunnels");
        }}
        onCreateMachine={(tagId) => {
          setExplicitCreateTagId(tagId ?? null);
          setEditingMachine(null);
          setMachineDialogOpen(true);
        }}
        onCreateDatabase={(tagId) => {
          setExplicitCreateTagId(tagId ?? null);
          setEditingDb(null);
          setDbDialogOpen(true);
        }}
        onManageTags={() => setTagDialogOpen(true)}
        onToggleMachine={handleToggleMachine}
        onRestartMachine={(m) =>
          runMachineAction(m.id, () => onRestartMachine(m.id))
        }
        onOpenMachineTab={(machineId, tab, groupKey) => {
          setSelection({ type: "machine", machineId, fromGroupKey: groupKey });
          setRequestedSshTab(tab);
        }}
        onCloneMachine={handleCloneMachine}
        onDeleteMachine={handleDeleteMachine}
        onStopDirectoryMachines={(ids) => onStopMachinesBatch(ids)}
        onQuickTestDb={handleQuickTestDb}
        onEditDb={(db) => {
          setEditingDb(db);
          setDbDialogOpen(true);
        }}
        onCloneDb={handleCloneDb}
        onDeleteDb={handleDeleteDb}
        onCopyText={async (text, label) => {
          await navigator.clipboard.writeText(text);
          onNotify(`已复制${label}`);
        }}
        onStopAll={onStopAll}
      />

      {/* Right Contextual Workspace */}
      <main className="flex-1 flex flex-col min-w-0 h-full overflow-hidden bg-[var(--bg-app)]">
        {isEmptyWorkspace ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="max-w-sm text-center space-y-4">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--bg-card)] border border-[var(--border)] text-[var(--text-secondary)] flex items-center justify-center">
                <Server className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-[var(--text-primary)] m-0">
                  开始管理你的运维资产
                </h2>
                <p className="text-xs text-[var(--text-muted)] m-0">
                  统一维护 SSH 机器、端口转发、主机监控与数据库连接
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setExplicitCreateTagId(null);
                    setEditingMachine(null);
                    setMachineDialogOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  新建 SSH
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={onOpenConfigTransfer}
                >
                  <FolderUp className="w-3.5 h-3.5" />
                  导入
                </Button>
                <Button variant="secondary" size="md" onClick={handleLoadDemo}>
                  <Bolt className="w-3.5 h-3.5 text-amber-500" />
                  示例数据
                </Button>
              </div>
            </div>
          </div>
        ) : selectedMachine ? (
          <SshMachineDetail
            machine={selectedMachine}
            initialTab={requestedSshTab}
            parentGroup={parentGroupMeta}
            tags={config.tags}
            tagsMap={tagsMap}
            relatedProjects={config.projects.filter((p) =>
              p.machineBindings.some((b) => b.machineId === selectedMachine.id),
            )}
            runtimeState={runtimeStates[selectedMachine.id]}
            logs={logsByMachine[selectedMachine.id] ?? []}
            busy={Boolean(busyMachineIds[selectedMachine.id])}
            dirty={Boolean(dirtyMachineIds[selectedMachine.id])}
            onBreadcrumbAll={() =>
              setSelection({ type: "group", groupKey: "all" })
            }
            onBreadcrumbGroup={(key) =>
              setSelection({ type: "group", groupKey: key })
            }
            onJumpToProject={onJumpToProject}
            onStart={() =>
              runMachineAction(selectedMachine.id, () =>
                onStartMachine(selectedMachine.id),
              )
            }
            onStop={() =>
              runMachineAction(selectedMachine.id, () =>
                onStopMachine(selectedMachine.id),
              )
            }
            onRestart={() =>
              runMachineAction(selectedMachine.id, () =>
                onRestartMachine(selectedMachine.id),
              )
            }
            onUpdateMachine={(next, quiet) => handleSaveMachine(next, quiet)}
            onClone={() => handleCloneMachine(selectedMachine)}
            onDelete={() => handleDeleteMachine(selectedMachine)}
            onClearLogs={() => onClearLogs(selectedMachine.id)}
            onNotify={onNotify}
          />
        ) : selectedDb ? (
          <DatabaseDetail
            database={selectedDb}
            parentGroup={parentGroupMeta}
            tagsMap={tagsMap}
            machinesMap={machinesMap}
            relatedProjects={config.projects.filter((p) =>
              p.databaseBindings.some((b) => b.databaseId === selectedDb.id),
            )}
            onBreadcrumbAll={() =>
              setSelection({ type: "group", groupKey: "all" })
            }
            onBreadcrumbGroup={(key) =>
              setSelection({ type: "group", groupKey: key })
            }
            onJumpToMachine={(machineId) => {
              setSelection({
                type: "machine",
                machineId,
                fromGroupKey: null,
              });
              setRequestedSshTab("tunnels");
            }}
            onJumpToProject={onJumpToProject}
            onEdit={() => {
              setEditingDb(selectedDb);
              setDbDialogOpen(true);
            }}
            onClone={() => handleCloneDb(selectedDb)}
            onDelete={() => handleDeleteDb(selectedDb)}
            onNotify={onNotify}
          />
        ) : (
          <AssetDirectoryView
            group={activeDirectoryGroup}
            tagsMap={tagsMap}
            runtimeStates={runtimeStates}
            busyMachineIds={busyMachineIds}
            onSelectMachine={(machineId) => {
              setSelection({
                type: "machine",
                machineId,
                fromGroupKey: activeDirectoryGroup.key,
              });
              setRequestedSshTab("tunnels");
            }}
            onSelectDatabase={(databaseId) =>
              setSelection({
                type: "database",
                databaseId,
                fromGroupKey: activeDirectoryGroup.key,
              })
            }
            onToggleMachine={handleToggleMachine}
            onStopDirectoryMachines={(ids) => onStopMachinesBatch(ids)}
            onCreateMachine={() => {
              setExplicitCreateTagId(null);
              setEditingMachine(null);
              setMachineDialogOpen(true);
            }}
            onCreateDatabase={() => {
              setExplicitCreateTagId(null);
              setEditingDb(null);
              setDbDialogOpen(true);
            }}
            onManageTags={() => setTagDialogOpen(true)}
            onNotify={onNotify}
          />
        )}
      </main>

      <TagManagerDialog
        open={tagDialogOpen}
        onOpenChange={setTagDialogOpen}
        tags={config.tags}
        usageCountByTagId={usageCountByTagId}
        onSaveTags={handleSaveTags}
      />

      <SshMachineDialog
        open={machineDialogOpen}
        onOpenChange={setMachineDialogOpen}
        editingMachine={editingMachine}
        defaultTagIds={defaultTagIdsForCreate}
        tags={config.tags}
        onSave={(m) => handleSaveMachine(m)}
        onNotify={onNotify}
      />

      <DatabaseDialog
        open={dbDialogOpen}
        onOpenChange={setDbDialogOpen}
        editingDb={editingDb}
        defaultTagIds={defaultTagIdsForCreate}
        tags={config.tags}
        machines={config.machines}
        onSave={handleSaveDb}
      />

      <ConfirmDialog
        open={confirmState.open}
        onOpenChange={(open) => setConfirmState((prev) => ({ ...prev, open }))}
        title={confirmState.title}
        description={confirmState.description}
        confirmText={confirmState.confirmText}
        danger={confirmState.danger}
        onConfirm={confirmState.onConfirm}
      />
    </div>
  );
}
