import { useState } from "react";
import {
  Activity,
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  MoreHorizontal,
  Network,
  Pencil,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  TagDots,
  Tooltip,
} from "@/components/ui/primitives";
import { MachineMonitorPanel } from "@/components/assets/MachineMonitorPanel";
import { TunnelLogPanel } from "@/components/assets/TunnelLogPanel";
import {
  buildSshCommandPreview,
  cn,
  formatDurationSince,
  formatRuleEndpoints,
  formatSshTarget,
} from "@/lib/utils";
import type {
  LogEntry,
  MachineRuntimeState,
  Project,
  SshMachine,
  Tag,
} from "@/types/assets";

interface SshMachineDetailProps {
  machine: SshMachine;
  parentGroup: { key: string; title: string; color: string | null } | null;
  tagsMap: Map<string, Tag>;
  relatedProjects: Project[];
  runtimeState?: MachineRuntimeState;
  logs: LogEntry[];
  busy: boolean;
  dirty: boolean;
  onBreadcrumbAll: () => void;
  onBreadcrumbGroup: (groupKey: string) => void;
  onJumpToProject: (projectId: string) => void;
  onStart: () => void;
  onStop: () => void;
  onRestart: () => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
  onToggleRule: (ruleId: string, enabled: boolean) => void;
  onClearLogs: () => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function SshMachineDetail({
  machine,
  parentGroup,
  tagsMap,
  relatedProjects,
  runtimeState,
  logs,
  busy,
  dirty,
  onBreadcrumbGroup,
  onJumpToProject,
  onStart,
  onStop,
  onRestart,
  onEdit,
  onClone,
  onDelete,
  onToggleRule,
  onClearLogs,
  onNotify,
}: SshMachineDetailProps) {
  const [activeTab, setActiveTab] = useState("tunnels");
  const [logExpanded, setLogExpanded] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const status = runtimeState?.status ?? "stopped";
  const isRunning = status === "running";
  const isStarting = status === "starting";
  const isActive = isRunning || isStarting;

  const handleCopy = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`已复制${label}`);
    setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1500);
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Ultra-Clean Compact Header + Integrated Underline Tabs */}
      <header className="shrink-0 px-6 pt-4 bg-[var(--bg-card)] border-b border-[var(--border)]">
        {/* Line 1: Identity & Primary Actions */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={cn(
                "w-2.5 h-2.5 rounded-full shrink-0",
                isRunning
                  ? "bg-[var(--success)] animate-pulse-soft"
                  : isStarting
                    ? "bg-[var(--warning)] animate-pulse-soft"
                    : status === "error"
                      ? "bg-[var(--danger)]"
                      : "bg-[var(--border-strong)]",
              )}
            />
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate m-0">
              {machine.name}
            </h2>
            <TagDots tagIds={machine.tagIds} tagsMap={tagsMap} size={8} />
            {isRunning && runtimeState?.startedAt && (
              <span className="text-[11.5px] font-mono text-[var(--success)] shrink-0">
                {formatDurationSince(runtimeState.startedAt)}
              </span>
            )}
            {dirty && isActive && (
              <Button
                variant="warning"
                size="xs"
                loading={busy}
                onClick={onRestart}
              >
                <RefreshCw className="w-3 h-3" />
                重启生效
              </Button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isActive ? (
              <>
                <Tooltip content="重启隧道">
                  <Button
                    variant="ghost"
                    size="icon"
                    loading={busy}
                    onClick={onRestart}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </Button>
                </Tooltip>
                <Button
                  variant="danger-outline"
                  size="sm"
                  loading={busy}
                  onClick={onStop}
                >
                  <Square className="w-3 h-3" />
                  停止
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                loading={busy}
                disabled={machine.tunnels.filter((t) => t.enabled).length === 0}
                onClick={onStart}
              >
                <Play className="w-3 h-3" />
                启动
              </Button>
            )}

            <Tooltip content="编辑机器与规则">
              <Button variant="ghost" size="icon" onClick={onEdit}>
                <Pencil className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onClone}>
                  <CopyPlus className="w-3.5 h-3.5" />
                  克隆机器
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    handleCopy(
                      `cmd-${machine.id}`,
                      buildSshCommandPreview(machine),
                      " SSH 命令",
                    )
                  }
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制 SSH 命令
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setLogExpanded(true)}>
                  <Terminal className="w-3.5 h-3.5" />
                  展开日志
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger onSelect={onDelete}>
                  <Trash2 className="w-3.5 h-3.5" />
                  删除机器
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Line 2: Quiet Connection Metadata + Subtle Context Links */}
        <div className="mt-1.5 flex items-center justify-between gap-3 text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-2 min-w-0 flex-wrap font-mono">
            <span className="text-[var(--text-secondary)] select-text truncate">
              {formatSshTarget(machine)}
            </span>
            {machine.connection.proxyJump && (
              <span className="truncate">
                via {machine.connection.proxyJump}
              </span>
            )}
            {machine.connection.identityFile && (
              <span className="truncate opacity-80">
                · {machine.connection.identityFile}
              </span>
            )}
            <Tooltip content="复制完整 SSH 命令">
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    `cmd-${machine.id}`,
                    buildSshCommandPreview(machine),
                    " SSH 命令",
                  )
                }
                className="inline-flex items-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {copiedKey === `cmd-${machine.id}` ? (
                  <Check className="w-3 h-3 text-[var(--success)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            </Tooltip>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {parentGroup && (
              <button
                type="button"
                onClick={() => onBreadcrumbGroup(parentGroup.key)}
                className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                ← {parentGroup.title}
              </button>
            )}
            {relatedProjects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onJumpToProject(p.id)}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                {p.name}
                <ExternalLink className="w-2.5 h-2.5 opacity-60" />
              </button>
            ))}
          </div>
        </div>

        {/* Line 3: Calm Underline Tabs */}
        <div className="mt-3 flex items-center justify-between">
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="tunnels">
                <Network className="w-3.5 h-3.5" />
                隧道 ({machine.tunnels.filter((t) => t.enabled).length}/
                {machine.tunnels.length})
              </TabsTrigger>
              <TabsTrigger value="monitor">
                <Activity className="w-3.5 h-3.5" />
                状态监控
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {activeTab === "tunnels" && (
            <button
              type="button"
              onClick={onEdit}
              className="text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)] pb-1.5 cursor-pointer"
            >
              管理规则
            </button>
          )}
        </div>
      </header>

      {/* Main Content Stage */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {activeTab === "tunnels" ? (
          <div className="space-y-4">
            {status === "error" && runtimeState?.lastError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-[var(--danger-soft)] text-xs text-[var(--danger)] flex items-center justify-between gap-2">
                <span className="select-text">{runtimeState.lastError}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setLogExpanded(true)}
                  >
                    日志
                  </Button>
                  <Button variant="danger" size="xs" onClick={onStart}>
                    重试
                  </Button>
                </div>
              </div>
            )}

            {machine.tunnels.length === 0 ? (
              <div className="h-44 rounded-xl border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center gap-2">
                <span className="text-xs text-[var(--text-muted)]">
                  暂无端口转发规则
                </span>
                <Button variant="secondary" size="sm" onClick={onEdit}>
                  添加规则
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
                <div className="divide-y divide-[var(--border)]">
                  {machine.tunnels.map((rule) => {
                    const ep = formatRuleEndpoints(rule);
                    const copyId = `rule-${rule.id}`;
                    const isLive =
                      isRunning &&
                      rule.enabled &&
                      rule.forwardType !== "remote";

                    return (
                      <div
                        key={rule.id}
                        className={cn(
                          "px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] transition-colors",
                          !rule.enabled && "opacity-45",
                        )}
                      >
                        {/* Left: Switch + Name + Type Chip */}
                        <div className="flex items-center gap-3 min-w-0">
                          <Switch
                            size="xs"
                            checked={rule.enabled}
                            onCheckedChange={(v) => onToggleRule(rule.id, v)}
                          />
                          <span className="text-[13px] font-medium text-[var(--text-primary)] whitespace-nowrap">
                            {rule.name || "未命名"}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[10.5px] font-mono text-[var(--text-muted)] whitespace-nowrap">
                            {rule.forwardType === "local"
                              ? "-L"
                              : rule.forwardType === "remote"
                                ? "-R"
                                : "-D"}
                          </span>
                        </div>

                        {/* Right: Clean Single-Line Port Mapping + Copy Icon */}
                        <div className="flex items-center gap-2 font-mono text-xs shrink-0">
                          {isLive && (
                            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft" />
                          )}
                          <span className="text-[var(--text-primary)] select-text">
                            {ep.listen}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {ep.direction}
                          </span>
                          <span className="text-[var(--text-secondary)] select-text">
                            {ep.target}
                          </span>
                          <Tooltip content={`复制 ${ep.listen}`}>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  copyId,
                                  ep.listen,
                                  `地址 ${ep.listen}`,
                                )
                              }
                              className="p-1 rounded hover:bg-[var(--bg-selected)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer ml-1"
                            >
                              {copiedKey === copyId ? (
                                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          <MachineMonitorPanel machine={machine} />
        )}
      </div>

      {/* Slim Collapsible Log Drawer */}
      <TunnelLogPanel
        machine={machine}
        runtimeState={runtimeState}
        logs={logs}
        expanded={logExpanded}
        onToggleExpanded={() => setLogExpanded((v) => !v)}
        onClear={onClearLogs}
        onCopyCommand={(cmd) => handleCopy("log-cmd", cmd, " SSH 命令")}
      />
    </div>
  );
}
