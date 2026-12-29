import {
  ChevronRight,
  Database,
  Folder,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Server,
  Tag as TagIcon,
  X,
} from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TagDots,
} from "@/components/ui/primitives";
import { DB_ENGINE_MAP } from "@/lib/db-presets";
import { cn } from "@/lib/utils";
import type {
  DatabaseAsset,
  MachineRuntimeState,
  Project,
  SshMachine,
  Tag,
} from "@/types/assets";

export type AssetGroupBy = "tag" | "project" | "none";
export type AssetKindFilter = "all" | "ssh" | "db";

export type AssetSelection =
  | { type: "group"; groupKey: string }
  | { type: "machine"; machineId: string; fromGroupKey: string | null }
  | { type: "database"; databaseId: string; fromGroupKey: string | null };

export interface AssetDirectoryGroup {
  key: string;
  title: string;
  subtitle: string;
  color: string | null;
  kind: "tag" | "project" | "untagged" | "unassigned" | "all";
  machines: SshMachine[];
  databases: DatabaseAsset[];
}

interface AssetTreeSidebarProps {
  tags: Tag[];
  tagsMap: Map<string, Tag>;
  machines: SshMachine[];
  databases: DatabaseAsset[];
  projects: Project[];
  groups: AssetDirectoryGroup[];
  runtimeStates: Record<string, MachineRuntimeState>;
  groupBy: AssetGroupBy;
  kindFilter: AssetKindFilter;
  searchQuery: string;
  expandedGroups: Record<string, boolean>;
  selection: AssetSelection;
  onGroupByChange: (mode: AssetGroupBy) => void;
  onKindFilterChange: (kind: AssetKindFilter) => void;
  onSearchChange: (q: string) => void;
  onToggleExpand: (key: string) => void;
  onExpandAll: (expand: boolean) => void;
  onSelect: (sel: AssetSelection) => void;
  onCreateMachine: () => void;
  onCreateDatabase: () => void;
  onManageTags: () => void;
  onStopAll: () => void;
}

export function AssetTreeSidebar({
  tags,
  tagsMap,
  machines,
  databases,
  groups,
  runtimeStates,
  groupBy,
  kindFilter,
  searchQuery,
  expandedGroups,
  selection,
  onGroupByChange,
  onKindFilterChange,
  onSearchChange,
  onToggleExpand,
  onExpandAll,
  onSelect,
  onCreateMachine,
  onCreateDatabase,
  onManageTags,
  onStopAll,
}: AssetTreeSidebarProps) {
  const totalAssets = machines.length + databases.length;
  const runningCount = Object.values(runtimeStates).filter(
    (s) => s.status === "running" || s.status === "starting",
  ).length;
  const anyExpanded = groups.some((g) => expandedGroups[g.key] !== false);

  const isMachineActive = (id: string) => {
    const st = runtimeStates[id]?.status;
    return st === "running" || st === "starting";
  };

  const renderMachineLeaf = (m: SshMachine, groupKey: string, isChild: boolean) => {
    const active = isMachineActive(m.id);
    const isExactSelected =
      selection.type === "machine" &&
      selection.machineId === m.id &&
      (!selection.fromGroupKey ||
        selection.fromGroupKey === groupKey ||
        groupBy === "none");
    const isMirrorSelected =
      selection.type === "machine" &&
      selection.machineId === m.id &&
      !isExactSelected;

    return (
      <div
        key={`m-${groupKey}-${m.id}`}
        onClick={() =>
          onSelect({ type: "machine", machineId: m.id, fromGroupKey: groupKey })
        }
        className={cn(
          isChild && "tree-leaf",
          "flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md cursor-pointer transition-colors border",
          isExactSelected
            ? "bg-[var(--bg-card)] border-[var(--accent)] text-[var(--text-primary)] font-medium shadow-xs"
            : isMirrorSelected
              ? "bg-[var(--accent-soft)]/50 border-dashed border-[var(--accent)]/60 text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
        )}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="relative shrink-0">
            <Server
              className="w-3.5 h-3.5"
              style={{ color: active ? "var(--success)" : undefined }}
            />
            {active && (
              <span className="absolute -right-0.5 -top-0.5 w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
            )}
          </div>
          <span
            className={cn(
              "truncate text-xs",
              active && "text-[var(--text-primary)] font-medium",
            )}
          >
            {m.name}
          </span>
        </div>
        <div
          className="flex items-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <TagDots tagIds={m.tagIds} tagsMap={tagsMap} size={7} />
        </div>
      </div>
    );
  };

  const renderDbLeaf = (db: DatabaseAsset, groupKey: string, isChild: boolean) => {
    const engine = DB_ENGINE_MAP[db.dbType];
    const isExactSelected =
      selection.type === "database" &&
      selection.databaseId === db.id &&
      (!selection.fromGroupKey ||
        selection.fromGroupKey === groupKey ||
        groupBy === "none");
    const isMirrorSelected =
      selection.type === "database" &&
      selection.databaseId === db.id &&
      !isExactSelected;

    return (
      <div
        key={`db-${groupKey}-${db.id}`}
        onClick={() =>
          onSelect({
            type: "database",
            databaseId: db.id,
            fromGroupKey: groupKey,
          })
        }
        className={cn(
          isChild && "tree-leaf",
          "flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md cursor-pointer transition-colors border",
          isExactSelected
            ? "bg-[var(--bg-card)] border-[var(--accent)] text-[var(--text-primary)] font-medium shadow-xs"
            : isMirrorSelected
              ? "bg-[var(--accent-soft)]/50 border-dashed border-[var(--accent)]/60 text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
        )}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Database
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: engine.color }}
          />
          <span className="truncate text-xs">{db.name}</span>
        </div>
        <div
          className="flex items-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <TagDots tagIds={db.tagIds} tagsMap={tagsMap} size={7} />
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[272px] shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border)] h-full overflow-hidden">
      {/* Header + Unified `+` Menu (SSH / DB / TAG only; no Project here) */}
      <div className="p-3 border-b border-[var(--border)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-[var(--text-primary)] leading-tight">
              资产目录
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5 font-mono">
              {machines.length} SSH · {databases.length} DB · {tags.length} TAG
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="primary"
                size="icon"
                title="新建资产或标签"
              >
                <Plus className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={onCreateMachine}>
                <Server className="w-3.5 h-3.5 text-[var(--accent)]" />
                <span>新建 SSH 机器</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onCreateDatabase}>
                <Database className="w-3.5 h-3.5 text-emerald-500" />
                <span>新建数据库连接</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onManageTags}>
                <TagIcon className="w-3.5 h-3.5 text-amber-500" />
                <span>新建 / 管理 TAG</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Grouping Mode Switcher */}
        <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]">
          {(
            [
              { id: "tag", label: "按 TAG" },
              { id: "project", label: "按项目" },
              { id: "none", label: "不分组" },
            ] as Array<{ id: AssetGroupBy; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onGroupByChange(opt.id)}
              className={cn(
                "py-1 rounded-md text-[11.5px] transition-colors cursor-pointer",
                groupBy === opt.id
                  ? "bg-[var(--accent)] text-white font-medium shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Asset Kind Filter + Search */}
        <div className="flex items-center gap-1">
          {(
            [
              { id: "all", label: "全部" },
              { id: "ssh", label: "SSH" },
              { id: "db", label: "数据库" },
            ] as Array<{ id: AssetKindFilter; label: string }>
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onKindFilterChange(f.id)}
              className={cn(
                "flex-1 py-0.5 rounded text-[11px] border transition-colors cursor-pointer",
                kindFilter === f.id
                  ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)] font-medium"
                  : "bg-transparent border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="过滤目录、机器、数据库..."
            className="h-7 w-full rounded-md bg-[var(--bg-app)] border border-[var(--border)] pl-8 pr-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--accent)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Live Tunnel Global Strip */}
      {runningCount > 0 && (
        <div className="mx-2.5 mt-2.5 px-2.5 py-1.5 rounded-lg bg-[var(--success-soft)] border border-[var(--success)]/30 flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-[var(--success)]">
            <span className="w-2 h-2 rounded-full bg-[var(--success)] animate-pulse-soft" />
            {runningCount} 台隧道运行中
          </span>
          <button
            type="button"
            onClick={onStopAll}
            className="text-[11px] font-medium text-[var(--danger)] hover:underline cursor-pointer"
          >
            全部停止
          </button>
        </div>
      )}

      {/* Tree Explorer Body */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {/* Root "All Assets" directory */}
        <div
          onClick={() => onSelect({ type: "group", groupKey: "all" })}
          className={cn(
            "flex items-center justify-between px-2.5 py-2 rounded-lg cursor-pointer transition-colors border",
            selection.type === "group" && selection.groupKey === "all"
              ? "bg-[var(--bg-card)] border-[var(--accent)] text-[var(--text-primary)] font-semibold shadow-xs"
              : "border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
            <span className="text-xs font-semibold truncate">全部运维资产</span>
          </div>
          <span className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-app)] border border-[var(--border)] text-[var(--text-muted)]">
            {totalAssets}
          </span>
        </div>

        {/* Section divider header */}
        {groupBy !== "none" ? (
          <div className="flex items-center justify-between px-1.5 pt-0.5 text-[11px] text-[var(--text-muted)]">
            <span className="font-medium">
              {groupBy === "tag" ? "TAG 环境目录" : "项目目录"} ({groups.length})
            </span>
            {groups.length > 0 && (
              <button
                type="button"
                onClick={() => onExpandAll(!anyExpanded)}
                className="hover:text-[var(--text-primary)] cursor-pointer"
              >
                {anyExpanded ? "全部收起" : "全部展开"}
              </button>
            )}
          </div>
        ) : (
          <div className="px-1.5 pt-0.5 text-[11px] text-[var(--text-muted)] font-medium">
            平铺资产 ({(groups[0]?.machines.length ?? 0) + (groups[0]?.databases.length ?? 0)})
          </div>
        )}

        {/* Tree Content */}
        {groupBy === "none" ? (
          <div className="space-y-1">
            {(groups[0]?.machines ?? []).map((m) =>
              renderMachineLeaf(m, "all", false),
            )}
            {(groups[0]?.databases ?? []).map((db) =>
              renderDbLeaf(db, "all", false),
            )}
            {(groups[0]?.machines.length ?? 0) +
              (groups[0]?.databases.length ?? 0) ===
              0 && (
              <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                暂无匹配的资产
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-1.5">
            {groups.map((g) => {
              const isOpen = expandedGroups[g.key] !== false;
              const isSelected =
                selection.type === "group" && selection.groupKey === g.key;
              const count = g.machines.length + g.databases.length;
              const activeInGroup = g.machines.filter((m) =>
                isMachineActive(m.id),
              ).length;

              return (
                <div key={g.key}>
                  {/* Directory Row */}
                  <div
                    onClick={() => onSelect({ type: "group", groupKey: g.key })}
                    className={cn(
                      "flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer transition-colors border",
                      isSelected
                        ? "bg-[var(--bg-card)] border-[var(--accent)] shadow-xs"
                        : "border-transparent hover:bg-[var(--bg-hover)]",
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleExpand(g.key);
                        }}
                        className="w-5 h-5 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-app)] shrink-0 cursor-pointer"
                      >
                        <ChevronRight
                          className={cn(
                            "w-3.5 h-3.5 transition-transform duration-150",
                            isOpen && "rotate-90",
                          )}
                        />
                      </button>
                      {isOpen ? (
                        <FolderOpen
                          className="w-4 h-4 shrink-0"
                          style={{
                            color: g.color || "var(--text-muted)",
                            fill: g.color ? `${g.color}2e` : "transparent",
                          }}
                        />
                      ) : (
                        <Folder
                          className="w-4 h-4 shrink-0"
                          style={{
                            color: g.color || "var(--text-muted)",
                            fill: g.color ? `${g.color}2e` : "transparent",
                          }}
                        />
                      )}
                      <span className="truncate text-[12.5px] font-semibold text-[var(--text-primary)]">
                        {g.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {activeInGroup > 0 && (
                        <span
                          className="px-1.5 rounded-full text-[10px] font-mono font-semibold text-[var(--success)] bg-[var(--success-soft)] border border-[var(--success)]/35"
                          title={`${activeInGroup} 台隧道运行中`}
                        >
                          {activeInGroup}
                        </span>
                      )}
                      <span className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-[var(--bg-app)] text-[var(--text-muted)]">
                        {count}
                      </span>
                    </div>
                  </div>

                  {/* Tree Children */}
                  {isOpen && (
                    <div className="tree-children mt-1 mb-1.5 space-y-1">
                      {count === 0 ? (
                        <div className="tree-leaf px-2.5 py-1.5 text-[11.5px] text-[var(--text-muted)] italic">
                          空目录
                        </div>
                      ) : (
                        <>
                          {g.machines.map((m) =>
                            renderMachineLeaf(m, g.key, true),
                          )}
                          {g.databases.map((db) =>
                            renderDbLeaf(db, g.key, true),
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
