import { useState } from "react";
import {
  Database,
  FolderOpen,
  Layers,
  Play,
  PlugZap,
  Plus,
  Server,
  Square,
  Tag as TagIcon,
} from "lucide-react";
import { Badge, Button, TagDots } from "@/components/ui/primitives";
import { DB_ENGINE_MAP } from "@/lib/db-presets";
import { testDbConnection } from "@/lib/tauri";
import { formatSshTarget } from "@/lib/utils";
import type { AssetDirectoryGroup } from "@/components/assets/AssetTreeSidebar";
import type {
  DatabaseAsset,
  DbTestResult,
  MachineRuntimeState,
  SshMachine,
  Tag,
} from "@/types/assets";

interface AssetDirectoryViewProps {
  group: AssetDirectoryGroup;
  tagsMap: Map<string, Tag>;
  runtimeStates: Record<string, MachineRuntimeState>;
  busyMachineIds: Record<string, boolean>;
  onSelectMachine: (machineId: string) => void;
  onSelectDatabase: (databaseId: string) => void;
  onToggleMachine: (machine: SshMachine) => void;
  onStopDirectoryMachines: (machineIds: string[]) => void;
  onCreateMachine: () => void;
  onCreateDatabase: () => void;
  onManageTags: () => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function AssetDirectoryView({
  group,
  tagsMap,
  runtimeStates,
  busyMachineIds,
  onSelectMachine,
  onSelectDatabase,
  onToggleMachine,
  onStopDirectoryMachines,
  onCreateMachine,
  onCreateDatabase,
  onManageTags,
  onNotify,
}: AssetDirectoryViewProps) {
  const [testingDbId, setTestingDbId] = useState<string | null>(null);
  const [dbTestResults, setDbTestResults] = useState<
    Record<string, DbTestResult>
  >({});

  const activeMachines = group.machines.filter((m) => {
    const st = runtimeStates[m.id]?.status;
    return st === "running" || st === "starting";
  });

  const handleQuickTestDb = async (db: DatabaseAsset) => {
    setTestingDbId(db.id);
    try {
      const res = await testDbConnection(db);
      setDbTestResults((prev) => ({ ...prev, [db.id]: res }));
      onNotify(
        `${db.name}: ${res.message} (${res.latencyMs}ms)`,
        res.success ? "success" : "error",
      );
    } catch (e) {
      onNotify(`${db.name}: ${String(e)}`, "error");
    } finally {
      setTestingDbId(null);
    }
  };

  const total = group.machines.length + group.databases.length;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Clean Single-Row Header */}
      <header className="shrink-0 h-14 px-6 bg-[var(--bg-card)] border-b border-[var(--border)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {group.kind === "all" ? (
            <Layers className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          ) : (
            <FolderOpen
              className="w-4 h-4 shrink-0"
              style={{
                color: group.color || "var(--text-muted)",
                fill: group.color ? `${group.color}28` : "transparent",
              }}
            />
          )}
          <h2 className="text-sm font-semibold text-[var(--text-primary)] truncate m-0">
            {group.title}
          </h2>
          <span className="text-xs font-mono text-[var(--text-muted)] shrink-0">
            {total}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {group.kind === "tag" && (
            <Button variant="ghost" size="sm" onClick={onManageTags}>
              <TagIcon className="w-3.5 h-3.5" />
              标签
            </Button>
          )}
          {activeMachines.length > 0 && (
            <Button
              variant="danger-outline"
              size="sm"
              onClick={() =>
                onStopDirectoryMachines(activeMachines.map((m) => m.id))
              }
            >
              <Square className="w-3 h-3" />
              停全部 ({activeMachines.length})
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onCreateDatabase}>
            <Plus className="w-3.5 h-3.5" />
            数据库
          </Button>
          <Button variant="primary" size="sm" onClick={onCreateMachine}>
            <Plus className="w-3.5 h-3.5" />
            SSH
          </Button>
        </div>
      </header>

      {/* Clean Content Area */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
        {total === 0 ? (
          <div className="h-56 rounded-xl border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center gap-3">
            <span className="text-xs text-[var(--text-muted)]">
              当前目录暂无资产
            </span>
            <div className="flex items-center gap-2">
              <Button variant="primary" size="sm" onClick={onCreateMachine}>
                <Plus className="w-3.5 h-3.5" />
                新建 SSH
              </Button>
              <Button variant="secondary" size="sm" onClick={onCreateDatabase}>
                <Plus className="w-3.5 h-3.5" />
                新建数据库
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* SSH Machines */}
            {group.machines.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                    SSH 机器 · {group.machines.length}
                  </span>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
                  <div className="divide-y divide-[var(--border)]">
                    {group.machines.map((m) => {
                      const rt = runtimeStates[m.id];
                      const st = rt?.status ?? "stopped";
                      const active = st === "running" || st === "starting";
                      const enabledRules = m.tunnels.filter(
                        (t) => t.enabled,
                      ).length;

                      return (
                        <div
                          key={m.id}
                          onClick={() => onSelectMachine(m.id)}
                          className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <Server
                                className="w-4 h-4"
                                style={{
                                  color: active
                                    ? "var(--success)"
                                    : "var(--text-muted)",
                                }}
                              />
                              {active && (
                                <span className="absolute -right-0.5 -top-0.5 w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                  {m.name}
                                </span>
                                <div onClick={(e) => e.stopPropagation()}>
                                  <TagDots
                                    tagIds={m.tagIds}
                                    tagsMap={tagsMap}
                                    size={7}
                                  />
                                </div>
                              </div>
                              <div className="text-[11.5px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                                {formatSshTarget(m)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-4 shrink-0">
                            <span className="text-[11.5px] font-mono text-[var(--text-muted)] hidden sm:inline">
                              {enabledRules}/{m.tunnels.length} 隧道
                            </span>
                            <div onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant={active ? "danger-outline" : "secondary"}
                                size="xs"
                                loading={Boolean(busyMachineIds[m.id])}
                                onClick={() => onToggleMachine(m)}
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
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* Databases */}
            {group.databases.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
                    数据库 · {group.databases.length}
                  </span>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
                  <div className="divide-y divide-[var(--border)]">
                    {group.databases.map((db) => {
                      const eng = DB_ENGINE_MAP[db.dbType];
                      const res = dbTestResults[db.id];

                      return (
                        <div
                          key={db.id}
                          onClick={() => onSelectDatabase(db.id)}
                          className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] cursor-pointer transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <Database
                              className="w-4 h-4 shrink-0"
                              style={{ color: eng.color }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                                  {db.name}
                                </span>
                                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                                  {eng.shortLabel}
                                </span>
                                <div onClick={(e) => e.stopPropagation()}>
                                  <TagDots
                                    tagIds={db.tagIds}
                                    tagsMap={tagsMap}
                                    size={7}
                                  />
                                </div>
                              </div>
                              <div className="text-[11.5px] font-mono text-[var(--text-muted)] truncate mt-0.5 flex items-center gap-2">
                                <span>
                                  {eng.isFileBased
                                    ? db.filePath
                                    : `${db.host}:${db.port}${db.database ? `/${db.database}` : ""}`}
                                </span>
                                {db.sshTunnel.enabled && (
                                  <span className="text-[var(--accent)]">
                                    · SSH
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {res && (
                              <Badge
                                variant={res.success ? "success" : "danger"}
                                className="font-mono"
                              >
                                {res.success ? `${res.latencyMs}ms` : "失败"}
                              </Badge>
                            )}
                            <div onClick={(e) => e.stopPropagation()}>
                              <Button
                                variant="secondary"
                                size="xs"
                                loading={testingDbId === db.id}
                                onClick={() => handleQuickTestDb(db)}
                              >
                                <PlugZap className="w-3 h-3" />
                                测连
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
