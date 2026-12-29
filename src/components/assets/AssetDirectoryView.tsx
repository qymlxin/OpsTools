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
      onNotify(`${db.name} 测连失败: ${String(e)}`, "error");
    } finally {
      setTestingDbId(null);
    }
  };

  const kindLabel =
    group.kind === "tag"
      ? "TAG 目录"
      : group.kind === "project"
        ? "项目目录"
        : group.kind === "untagged"
          ? "未打标签"
          : group.kind === "unassigned"
            ? "未归属项目"
            : "根目录";

  const total = group.machines.length + group.databases.length;

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Directory Header */}
      <header className="shrink-0 px-5 py-4 bg-[var(--bg-sidebar)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] mb-1">
            <span>资产目录</span>
            <span>/</span>
            <Badge variant="neutral">{kindLabel}</Badge>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {group.kind === "all" ? (
              <Layers className="w-4 h-4 text-[var(--text-secondary)]" />
            ) : (
              <FolderOpen
                className="w-4 h-4"
                style={{
                  color: group.color || "var(--text-muted)",
                  fill: group.color ? `${group.color}2e` : "transparent",
                }}
              />
            )}
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)] m-0">
              {group.title}
            </h2>
            <Badge variant="neutral" className="font-mono">
              {group.machines.length} SSH · {group.databases.length} DB
            </Badge>
            {activeMachines.length > 0 && (
              <Badge variant="success" className="font-mono">
                {activeMachines.length} 运行中
              </Badge>
            )}
          </div>
          {group.subtitle && (
            <p className="text-xs text-[var(--text-muted)] mt-1 m-0">
              {group.subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {group.kind === "tag" && (
            <Button variant="secondary" size="sm" onClick={onManageTags}>
              <TagIcon className="w-3.5 h-3.5" />
              管理 TAG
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
              停止本目录隧道 ({activeMachines.length})
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onCreateDatabase}>
            <Plus className="w-3.5 h-3.5" />
            新建数据库
          </Button>
          <Button variant="primary" size="sm" onClick={onCreateMachine}>
            <Plus className="w-3.5 h-3.5" />
            新建 SSH 机器
          </Button>
        </div>
      </header>

      {/* Directory Content Table */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">
        {total === 0 ? (
          <div className="h-64 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg-card)]/40 flex flex-col items-center justify-center gap-3 text-center p-6">
            <div className="w-11 h-11 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-medium text-[var(--text-primary)]">
                当前目录下暂无运维资产
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-1">
                可在此新建 SSH 机器（支持端口转发与主机状态监控）或数据库连接（支持 MySQL / PG / Redis / Mongo 等 11 种引擎）
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="primary" size="md" onClick={onCreateMachine}>
                <Plus className="w-3.5 h-3.5" />
                新建 SSH 机器
              </Button>
              <Button variant="secondary" size="md" onClick={onCreateDatabase}>
                <Plus className="w-3.5 h-3.5" />
                新建数据库连接
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* SSH Machines Table */}
            {group.machines.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Server className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span>SSH 机器 ({group.machines.length})</span>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11.5px] text-[var(--text-muted)] whitespace-nowrap">
                        <th className="py-2.5 px-4 font-medium">机器名称</th>
                        <th className="py-2.5 px-3 font-medium">TAG</th>
                        <th className="py-2.5 px-3 font-medium">连接目标</th>
                        <th className="py-2.5 px-3 font-medium">转发规则</th>
                        <th className="py-2.5 px-3 font-medium">状态</th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.machines.map((m) => {
                        const rt = runtimeStates[m.id];
                        const st = rt?.status ?? "stopped";
                        const active = st === "running" || st === "starting";
                        const enabledRules = m.tunnels.filter(
                          (t) => t.enabled,
                        ).length;

                        return (
                          <tr
                            key={m.id}
                            onClick={() => onSelectMachine(m.id)}
                            className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--bg-hover)]/60 cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <Server
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{
                                    color: active
                                      ? "var(--success)"
                                      : "var(--text-secondary)",
                                  }}
                                />
                                <span className="font-medium text-xs text-[var(--text-primary)]">
                                  {m.name}
                                </span>
                              </div>
                              {m.description && (
                                <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[220px] pl-5.5 mt-0.5">
                                  {m.description}
                                </div>
                              )}
                            </td>
                            <td
                              className="py-3 px-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <TagDots
                                tagIds={m.tagIds}
                                tagsMap={tagsMap}
                                size={9}
                              />
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)]">
                              {formatSshTarget(m)}
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)]">
                              {enabledRules} / {m.tunnels.length} 条
                            </td>
                            <td className="py-3 px-3">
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
                            </td>
                            <td
                              className="py-3 px-4 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  variant={active ? "danger-outline" : "primary"}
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
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => onSelectMachine(m.id)}
                                >
                                  详情 →
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Database Assets Table */}
            {group.databases.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  <Database className="w-3.5 h-3.5 text-emerald-500" />
                  <span>数据库连接 ({group.databases.length})</span>
                </div>
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11.5px] text-[var(--text-muted)] whitespace-nowrap">
                        <th className="py-2.5 px-4 font-medium">连接名称</th>
                        <th className="py-2.5 px-3 font-medium">类型</th>
                        <th className="py-2.5 px-3 font-medium">TAG</th>
                        <th className="py-2.5 px-3 font-medium">地址 / 通道</th>
                        <th className="py-2.5 px-3 font-medium">最近检测</th>
                        <th className="py-2.5 px-4 font-medium text-right">
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.databases.map((db) => {
                        const eng = DB_ENGINE_MAP[db.dbType];
                        const testRes = dbTestResults[db.id];

                        return (
                          <tr
                            key={db.id}
                            onClick={() => onSelectDatabase(db.id)}
                            className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--bg-hover)]/60 cursor-pointer transition-colors"
                          >
                            <td className="py-3 px-4">
                              <div className="flex items-center gap-2">
                                <Database
                                  className="w-3.5 h-3.5 shrink-0"
                                  style={{ color: eng.color }}
                                />
                                <span className="font-medium text-xs text-[var(--text-primary)]">
                                  {db.name}
                                </span>
                              </div>
                              {db.description && (
                                <div className="text-[11px] text-[var(--text-muted)] truncate max-w-[220px] pl-5.5 mt-0.5">
                                  {db.description}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <Badge variant="neutral" className="font-mono">
                                {eng.label}
                              </Badge>
                            </td>
                            <td
                              className="py-3 px-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <TagDots
                                tagIds={db.tagIds}
                                tagsMap={tagsMap}
                                size={9}
                              />
                            </td>
                            <td className="py-3 px-3 font-mono text-xs text-[var(--text-secondary)]">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>
                                  {eng.isFileBased
                                    ? db.filePath
                                    : `${db.host}:${db.port}`}
                                </span>
                                {db.sshTunnel.enabled && (
                                  <Badge variant="accent">经 SSH</Badge>
                                )}
                                {db.ssl.enabled && (
                                  <Badge variant="neutral">SSL</Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {testRes ? (
                                <Badge
                                  variant={testRes.success ? "success" : "danger"}
                                  className="font-mono"
                                >
                                  {testRes.success
                                    ? `通 · ${testRes.latencyMs}ms`
                                    : "失败"}
                                </Badge>
                              ) : (
                                <span className="text-xs text-[var(--text-muted)]">
                                  -
                                </span>
                              )}
                            </td>
                            <td
                              className="py-3 px-4 text-right whitespace-nowrap"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  loading={testingDbId === db.id}
                                  onClick={() => handleQuickTestDb(db)}
                                >
                                  <PlugZap className="w-3 h-3" />
                                  测连
                                </Button>
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => onSelectDatabase(db.id)}
                                >
                                  详情 →
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
