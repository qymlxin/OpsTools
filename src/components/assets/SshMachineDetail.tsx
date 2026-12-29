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
  Server,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  Badge,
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
  Tooltip,
} from "@/components/ui/primitives";
import { MachineMonitorPanel } from "@/components/assets/MachineMonitorPanel";
import { TunnelLogPanel } from "@/components/assets/TunnelLogPanel";
import {
  buildSshCommandPreview,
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
  onBreadcrumbAll,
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

  const machineTags = machine.tagIds
    .map((id) => tagsMap.get(id))
    .filter((t): t is Tag => Boolean(t));

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Header + Breadcrumb */}
      <header className="shrink-0 px-5 py-4 bg-[var(--bg-sidebar)] border-b border-[var(--border)] space-y-3">
        {/* Clickable Breadcrumb */}
        <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] flex-wrap">
          <button
            type="button"
            onClick={onBreadcrumbAll}
            className="hover:text-[var(--text-primary)] cursor-pointer"
          >
            全部运维资产
          </button>
          {parentGroup && (
            <>
              <span>/</span>
              <button
                type="button"
                onClick={() => onBreadcrumbGroup(parentGroup.key)}
                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
              >
                {parentGroup.color && (
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: parentGroup.color }}
                  />
                )}
                <span>{parentGroup.title}</span>
              </button>
            </>
          )}
          <span>/</span>
          <span className="text-[var(--text-primary)] font-medium">
            {machine.name}
          </span>
          <Badge variant="neutral">SSH 机器</Badge>
        </div>

        {/* Title & Primary Actions */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Server
                className="w-4 h-4 shrink-0"
                style={{
                  color: isRunning
                    ? "var(--success)"
                    : isStarting
                      ? "var(--warning)"
                      : "var(--text-secondary)",
                }}
              />
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)] m-0">
                {machine.name}
              </h2>
              <Badge
                variant={
                  isRunning
                    ? "success"
                    : isStarting
                      ? "warning"
                      : status === "error"
                        ? "danger"
                        : "neutral"
                }
                className="font-mono"
              >
                {isRunning
                  ? `运行中${runtimeState?.startedAt ? ` · ${formatDurationSince(runtimeState.startedAt)}` : ""}${runtimeState?.pid ? ` · PID ${runtimeState.pid}` : ""}`
                  : isStarting
                    ? "正在建立隧道..."
                    : status === "error"
                      ? "连接异常"
                      : "隧道未启动"}
              </Badge>
              {dirty && isActive && (
                <Button
                  variant="warning"
                  size="xs"
                  loading={busy}
                  onClick={onRestart}
                >
                  <RefreshCw className="w-3 h-3" />
                  配置已变 · 重启生效
                </Button>
              )}
            </div>

            {machine.description && (
              <p className="text-xs text-[var(--text-muted)] m-0">
                {machine.description}
              </p>
            )}

            {/* TAGs & Referenced Projects */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
              {machineTags.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-app)] border border-[var(--border)] text-[11.5px] text-[var(--text-secondary)]"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: t.color }}
                  />
                  {t.name}
                </span>
              ))}

              {relatedProjects.length > 0 && (
                <div className="inline-flex items-center gap-1.5 ml-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    关联项目：
                  </span>
                  {relatedProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onJumpToProject(p.id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border)] text-[11.5px] text-[var(--text-primary)] cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      {p.name}
                      <ExternalLink className="w-2.5 h-2.5 text-[var(--text-muted)]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right CTA Buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isActive ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={busy}
                  onClick={onRestart}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  重启
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  loading={busy}
                  onClick={onStop}
                >
                  <Square className="w-3 h-3" />
                  停止隧道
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
                启动隧道
              </Button>
            )}

            <Button variant="secondary" size="sm" onClick={onEdit}>
              <Pencil className="w-3.5 h-3.5" />
              编辑
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="icon">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onClone}>
                  <CopyPlus className="w-3.5 h-3.5" />
                  克隆为新机器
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
                  复制等效 SSH 命令
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setLogExpanded(true)}>
                  <Terminal className="w-3.5 h-3.5" />
                  展开实时日志
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger onSelect={onDelete}>
                  <Trash2 className="w-3.5 h-3.5" />
                  删除此机器
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Connection Strip */}
        <div className="px-3 py-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span>
              <span className="text-[10px] font-sans font-semibold text-[var(--text-muted)] mr-1.5">
                HOST
              </span>
              <span className="select-text text-[var(--text-primary)]">
                {formatSshTarget(machine)}
              </span>
            </span>
            {machine.connection.proxyJump && (
              <span>
                <span className="text-[10px] font-sans font-semibold text-[var(--text-muted)] mr-1.5">
                  JUMP
                </span>
                <span className="select-text text-[var(--text-secondary)]">
                  {machine.connection.proxyJump}
                </span>
              </span>
            )}
            {machine.connection.identityFile && (
              <span>
                <span className="text-[10px] font-sans font-semibold text-[var(--text-muted)] mr-1.5">
                  KEY
                </span>
                <span className="select-text text-[var(--text-secondary)]">
                  {machine.connection.identityFile}
                </span>
              </span>
            )}
            <span className="text-[var(--text-muted)]">
              <span className="text-[10px] font-sans font-semibold mr-1.5">
                KEEPALIVE
              </span>
              {machine.connection.serverAliveInterval}s ×{" "}
              {machine.connection.serverAliveCountMax}
            </span>
          </div>

          <Button
            variant="ghost"
            size="xs"
            onClick={() =>
              handleCopy(
                `cmd-${machine.id}`,
                buildSshCommandPreview(machine),
                " SSH 命令",
              )
            }
          >
            {copiedKey === `cmd-${machine.id}` ? (
              <Check className="w-3 h-3 text-[var(--success)]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            SSH 命令
          </Button>
        </div>

        {/* Workspace Mode Tabs: Tunnels vs HexHub-style Monitor */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="tunnels">
              <Network className="w-3.5 h-3.5" />
              端口转发隧道 ({machine.tunnels.filter((t) => t.enabled).length}/
              {machine.tunnels.length})
            </TabsTrigger>
            <TabsTrigger value="monitor">
              <Activity className="w-3.5 h-3.5" />
              机器状态监控
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </header>

      {/* Main Scrollable Stage */}
      <div className="flex-1 overflow-y-auto p-5">
        {activeTab === "tunnels" ? (
          <div className="space-y-4">
            {status === "error" && runtimeState?.lastError && (
              <div className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-xs text-[var(--danger)] flex flex-wrap items-center justify-between gap-2">
                <span className="select-text">{runtimeState.lastError}</span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="xs"
                    onClick={() => setLogExpanded(true)}
                  >
                    查看日志
                  </Button>
                  <Button variant="danger" size="xs" onClick={onStart}>
                    重试启动
                  </Button>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
              <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    端口转发规则列表
                  </span>
                  <Badge variant="neutral" className="font-mono">
                    已启用 {machine.tunnels.filter((t) => t.enabled).length} /{" "}
                    {machine.tunnels.length}
                  </Badge>
                </div>
                <Button variant="ghost" size="xs" onClick={onEdit}>
                  <Pencil className="w-3 h-3" />
                  管理规则
                </Button>
              </div>

              {machine.tunnels.length === 0 ? (
                <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                  该 SSH 机器暂未配置端口转发规则，点击「管理规则」添加 MySQL / Redis / SOCKS5 等转发。
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11.5px] text-[var(--text-muted)] whitespace-nowrap">
                        <th className="py-2 px-4 font-medium w-14">启用</th>
                        <th className="py-2 px-3 font-medium w-24">类型</th>
                        <th className="py-2 px-3 font-medium">规则名称</th>
                        <th className="py-2 px-3 font-medium">监听地址</th>
                        <th className="py-2 px-2 font-medium text-center w-10">
                          方向
                        </th>
                        <th className="py-2 px-3 font-medium">目标地址</th>
                        <th className="py-2 px-4 font-medium text-right w-24">
                          操作
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {machine.tunnels.map((rule) => {
                        const ep = formatRuleEndpoints(rule);
                        const copyId = `rule-${rule.id}`;
                        const isLive =
                          isRunning &&
                          rule.enabled &&
                          rule.forwardType !== "remote";

                        return (
                          <tr
                            key={rule.id}
                            className={`border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--bg-hover)]/50 transition-colors ${
                              rule.enabled ? "" : "opacity-45"
                            }`}
                          >
                            <td className="py-2.5 px-4">
                              <Switch
                                size="xs"
                                checked={rule.enabled}
                                onCheckedChange={(v) => onToggleRule(rule.id, v)}
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <Badge
                                variant={
                                  rule.forwardType === "local"
                                    ? "accent"
                                    : rule.forwardType === "remote"
                                      ? "warning"
                                      : "neutral"
                                }
                                className="font-mono"
                              >
                                {ep.typeLabel}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-3 text-xs font-medium text-[var(--text-primary)]">
                              {rule.name || "未命名规则"}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-[var(--text-primary)]">
                              <span className="inline-flex items-center gap-1.5 select-text">
                                {isLive && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-[var(--success)] animate-pulse-soft"
                                    title="端口活跃监听中"
                                  />
                                )}
                                {ep.listen}
                              </span>
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono text-[var(--text-muted)]">
                              {ep.direction}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-[var(--text-secondary)] select-text">
                              {ep.target}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <Tooltip content={`复制 ${ep.listen}`}>
                                <Button
                                  variant="ghost"
                                  size="xs"
                                  onClick={() =>
                                    handleCopy(
                                      copyId,
                                      ep.listen,
                                      `监听地址 ${ep.listen}`,
                                    )
                                  }
                                >
                                  {copiedKey === copyId ? (
                                    <Check className="w-3 h-3 text-[var(--success)]" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  复制
                                </Button>
                              </Tooltip>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : (
          <MachineMonitorPanel machine={machine} />
        )}
      </div>

      {/* Collapsible Live Log Drawer */}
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
