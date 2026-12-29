import {
  ChevronDown,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  TagDots,
  Tooltip,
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

const GROUP_LABELS: Record<AssetGroupBy, string> = {
  tag: "按 TAG",
  project: "按项目",
  none: "平铺",
};

export function AssetTreeSidebar({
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

  const isMachineActive = (id: string) => {
    const st = runtimeStates[id]?.status;
    return st === "running" || st === "starting";
  };

  const renderMachineLeaf = (
    m: SshMachine,
    groupKey: string,
    isChild: boolean,
  ) => {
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
          "flex items-center justify-between gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors",
          isExactSelected
            ? "bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium"
            : isMirrorSelected
              ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
        )}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="relative shrink-0">
            <Server
              className="w-3.5 h-3.5"
              style={{
                color: active ? "var(--success)" : "var(--text-muted)",
              }}
            />
            {active && (
              <span className="absolute -right-0.5 -top-0.5 w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
            )}
          </div>
          <span
            className={cn(
              "truncate text-[12.5px]",
              active && "text-[var(--text-primary)]",
            )}
          >
            {m.name}
          </span>
        </div>
        <div
          className="flex items-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <TagDots tagIds={m.tagIds} tagsMap={tagsMap} size={6.5} />
        </div>
      </div>
    );
  };

  const renderDbLeaf = (
    db: DatabaseAsset,
    groupKey: string,
    isChild: boolean,
  ) => {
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
          "flex items-center justify-between gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors",
          isExactSelected
            ? "bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium"
            : isMirrorSelected
              ? "bg-[var(--bg-hover)] text-[var(--text-primary)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
        )}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Database
            className="w-3.5 h-3.5 shrink-0"
            style={{ color: engine.color }}
          />
          <span className="truncate text-[12.5px]">{db.name}</span>
        </div>
        <div
          className="flex items-center shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <TagDots tagIds={db.tagIds} tagsMap={tagsMap} size={6.5} />
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[244px] shrink-0 flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border)] h-full overflow-hidden">
      {/* Compact 2-Row Header */}
      <div className="px-3 pt-3 pb-2.5 space-y-2 shrink-0">
        {/* Row 1: Title + Group Switcher Dropdown + Unified `+` Menu */}
        <div className="flex items-center justify-between gap-1.5">
          <span className="text-[13px] font-semibold text-[var(--text-primary)] tracking-tight">
            资产
          </span>

          <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="h-6 px-2 rounded-md inline-flex items-center gap-1 text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <span>{GROUP_LABELS[groupBy]}</span>
                  <ChevronDown className="w-3 h-3 opacity-60" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[110px]">
                <DropdownMenuItem onSelect={() => onGroupByChange("tag")}>
                  按 TAG 分组
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onGroupByChange("project")}>
                  按项目分组
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onGroupByChange("none")}>
                  不分组（平铺）
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="新建 SSH / 数据库 / TAG"
                  className="w-6 h-6 rounded-md inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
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
        </div>

        {/* Row 2: Search + Subtle Inline Kind Filter Icons */}
        <div className="flex items-center gap-1">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="搜索..."
              className="h-7 w-full rounded-md bg-[var(--bg-card)] border border-[var(--border)] pl-7 pr-6 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--border-strong)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <Tooltip content={kindFilter === "ssh" ? "显示全部" : "仅看 SSH"}>
            <button
              type="button"
              onClick={() =>
                onKindFilterChange(kindFilter === "ssh" ? "all" : "ssh")
              }
              className={cn(
                "w-7 h-7 rounded-md inline-flex items-center justify-center border transition-colors cursor-pointer shrink-0",
                kindFilter === "ssh"
                  ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
                  : "bg-transparent border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              )}
            >
              <Server className="w-3.5 h-3.5" />
            </button>
          </Tooltip>

          <Tooltip content={kindFilter === "db" ? "显示全部" : "仅看数据库"}>
            <button
              type="button"
              onClick={() =>
                onKindFilterChange(kindFilter === "db" ? "all" : "db")
              }
              className={cn(
                "w-7 h-7 rounded-md inline-flex items-center justify-center border transition-colors cursor-pointer shrink-0",
                kindFilter === "db"
                  ? "bg-[var(--accent-soft)] border-[var(--accent)]/40 text-[var(--accent)]"
                  : "bg-transparent border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]",
              )}
            >
              <Database className="w-3.5 h-3.5" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Live Tunnel Strip (only when active) */}
      {runningCount > 0 && (
        <div className="mx-3 mb-2 px-2.5 py-1 rounded-md bg-[var(--success-soft)] flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--success)]">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
            {runningCount} 运行中
          </span>
          <button
            type="button"
            onClick={onStopAll}
            className="text-[11px] text-[var(--text-secondary)] hover:text-[var(--danger)] cursor-pointer"
          >
            全停
          </button>
        </div>
      )}

      {/* Clean Tree Body */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {/* Root All */}
        <div
          onClick={() => onSelect({ type: "group", groupKey: "all" })}
          className={cn(
            "flex items-center justify-between px-2 py-1.5 rounded-md cursor-pointer transition-colors",
            selection.type === "group" && selection.groupKey === "all"
              ? "bg-[var(--bg-selected)] text-[var(--text-primary)] font-medium"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
          )}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="w-3.5 h-3.5 shrink-0 opacity-75" />
            <span className="text-[12.5px] truncate">全部资产</span>
          </div>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">
            {totalAssets}
          </span>
        </div>

        <div className="h-px bg-[var(--border)] my-1.5 mx-1" />

        {groupBy === "none" ? (
          <div className="space-y-0.5">
            {(groups[0]?.machines ?? []).map((m) =>
              renderMachineLeaf(m, "all", false),
            )}
            {(groups[0]?.databases ?? []).map((db) =>
              renderDbLeaf(db, "all", false),
            )}
          </div>
        ) : (
          <div className="space-y-1">
            {groups.map((g) => {
              const count = g.machines.length + g.databases.length;
              const isOpen = count > 0 && expandedGroups[g.key] !== false;
              const isSelected =
                selection.type === "group" && selection.groupKey === g.key;
              const activeInGroup = g.machines.filter((m) =>
                isMachineActive(m.id),
              ).length;

              return (
                <div key={g.key}>
                  <div
                    onClick={() => onSelect({ type: "group", groupKey: g.key })}
                    className={cn(
                      "flex items-center justify-between gap-1 px-1.5 py-1.5 rounded-md cursor-pointer transition-colors",
                      isSelected
                        ? "bg-[var(--bg-selected)] text-[var(--text-primary)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--bg-hover)]",
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleExpand(g.key);
                        }}
                        className={cn(
                          "w-4 h-4 rounded flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0 cursor-pointer",
                          count === 0 && "opacity-30 pointer-events-none",
                        )}
                      >
                        <ChevronRight
                          className={cn(
                            "w-3 h-3 transition-transform duration-150",
                            isOpen && "rotate-90",
                          )}
                        />
                      </button>
                      {isOpen ? (
                        <FolderOpen
                          className="w-3.5 h-3.5 shrink-0"
                          style={{
                            color: g.color || "var(--text-muted)",
                            fill: g.color ? `${g.color}28` : "transparent",
                          }}
                        />
                      ) : (
                        <Folder
                          className="w-3.5 h-3.5 shrink-0"
                          style={{
                            color: g.color || "var(--text-muted)",
                            fill: g.color ? `${g.color}28` : "transparent",
                          }}
                        />
                      )}
                      <span className="truncate text-[12.5px] font-medium">
                        {g.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pr-0.5">
                      {activeInGroup > 0 && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
                      )}
                      <span className="text-[11px] font-mono text-[var(--text-muted)]">
                        {count}
                      </span>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="tree-children mt-0.5 mb-1.5 space-y-0.5">
                      {g.machines.map((m) =>
                        renderMachineLeaf(m, g.key, true),
                      )}
                      {g.databases.map((db) =>
                        renderDbLeaf(db, g.key, true),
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
