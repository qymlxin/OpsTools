import { useEffect, useState } from "react";
import {
  Activity,
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  FolderOpen,
  MoreHorizontal,
  Network,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import {
  Button,
  Checkbox,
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
  FieldLabel,
  Input,
  Select,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  TagDots,
  Tooltip,
} from "@/components/ui/primitives";
import { MachineMonitorPanel } from "@/components/assets/MachineMonitorPanel";
import { TunnelLogPanel } from "@/components/assets/TunnelLogPanel";
import { TunnelRuleDialog } from "@/components/assets/TunnelRuleDialog";
import { listLocalSshKeys, pickLocalFile } from "@/lib/tauri";
import {
  buildSshCommandPreview,
  cn,
  formatDurationSince,
  formatRuleEndpoints,
  formatShellArgs,
  formatSshTarget,
  parseShellArgs,
} from "@/lib/utils";
import type {
  LogEntry,
  MachineRuntimeState,
  Project,
  SshMachine,
  Tag,
  TunnelRule,
} from "@/types/assets";

export type SshDetailTab = "tunnels" | "monitor" | "settings";

interface SshMachineDetailProps {
  machine: SshMachine;
  initialTab?: SshDetailTab;
  parentGroup: { key: string; title: string; color: string | null } | null;
  tags: Tag[];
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
  onUpdateMachine: (next: SshMachine, quiet?: boolean) => Promise<void>;
  onClone: () => void;
  onDelete: () => void;
  onClearLogs: () => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function SshMachineDetail({
  machine,
  initialTab = "tunnels",
  parentGroup,
  tags,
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
  onUpdateMachine,
  onClone,
  onDelete,
  onClearLogs,
  onNotify,
}: SshMachineDetailProps) {
  const [activeTab, setActiveTab] = useState<string>(initialTab);
  const [logExpanded, setLogExpanded] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Dedicated Tunnel Rule modal state
  const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<TunnelRule | null>(null);

  // Inline Connection Settings draft state
  const [connDraft, setConnDraft] = useState<SshMachine>(() =>
    structuredClone(machine),
  );
  const [extraArgsText, setExtraArgsText] = useState(() =>
    formatShellArgs(machine.connection.extraArgs || []),
  );
  const [localKeys, setLocalKeys] = useState<string[]>([]);
  const [savingConn, setSavingConn] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, machine.id]);

  useEffect(() => {
    setConnDraft(structuredClone(machine));
    setExtraArgsText(formatShellArgs(machine.connection.extraArgs || []));
  }, [machine]);

  useEffect(() => {
    if (activeTab === "settings") {
      listLocalSshKeys()
        .then(setLocalKeys)
        .catch(() => {});
    }
  }, [activeTab]);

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

  // Direct inline Tunnel CRUD right inside this page!
  const handleSaveRule = async (rule: TunnelRule) => {
    const exists = machine.tunnels.some((r) => r.id === rule.id);
    const nextTunnels = exists
      ? machine.tunnels.map((r) => (r.id === rule.id ? rule : r))
      : [...machine.tunnels, rule];
    await onUpdateMachine({
      ...machine,
      tunnels: nextTunnels,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleRule = async (ruleId: string, enabled: boolean) => {
    await onUpdateMachine(
      {
        ...machine,
        tunnels: machine.tunnels.map((r) =>
          r.id === ruleId ? { ...r, enabled } : r,
        ),
        updatedAt: new Date().toISOString(),
      },
      true,
    );
  };

  const handleDeleteRule = async (ruleId: string) => {
    await onUpdateMachine({
      ...machine,
      tunnels: machine.tunnels.filter((r) => r.id !== ruleId),
      updatedAt: new Date().toISOString(),
    });
    onNotify("已删除隧道规则");
  };

  const handleSaveInlineSettings = async () => {
    if (!connDraft.name.trim() || !connDraft.connection.host.trim()) {
      onNotify("机器名称与主机地址不能为空", "error");
      return;
    }
    setSavingConn(true);
    try {
      await onUpdateMachine({
        ...machine,
        name: connDraft.name.trim(),
        description: connDraft.description.trim(),
        tagIds: connDraft.tagIds,
        connection: {
          ...connDraft.connection,
          extraArgs: parseShellArgs(extraArgsText),
        },
        updatedAt: new Date().toISOString(),
      });
    } finally {
      setSavingConn(false);
    }
  };

  const updateConnField = <K extends keyof SshMachine["connection"]>(
    k: K,
    v: SshMachine["connection"][K],
  ) => {
    setConnDraft((p) => ({ ...p, connection: { ...p.connection, [k]: v } }));
  };

  const toggleDraftTag = (tagId: string) => {
    setConnDraft((p) => ({
      ...p,
      tagIds: p.tagIds.includes(tagId)
        ? p.tagIds.filter((id) => id !== tagId)
        : [...p.tagIds, tagId],
    }));
  };

  const connDirty =
    connDraft.name !== machine.name ||
    connDraft.description !== machine.description ||
    JSON.stringify(connDraft.tagIds) !== JSON.stringify(machine.tagIds) ||
    JSON.stringify({
      ...connDraft.connection,
      extraArgs: parseShellArgs(extraArgsText),
    }) !== JSON.stringify(machine.connection);

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      {/* Compact 2-Line Header + 3 Clean Underline Tabs */}
      <header className="shrink-0 px-6 pt-4 bg-[var(--bg-card)] border-b border-[var(--border)]">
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

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => {
                    setEditingRule(null);
                    setRuleDialogOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  新增隧道规则
                </DropdownMenuItem>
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

        {/* Quiet Single-Line Metadata */}
        <div className="mt-1.5 flex items-center justify-between gap-3 text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-2 min-w-0 font-mono">
            <span className="text-[var(--text-secondary)] select-text truncate">
              {formatSshTarget(machine)}
            </span>
            {machine.connection.proxyJump && (
              <span className="truncate">
                via {machine.connection.proxyJump}
              </span>
            )}
            {machine.connection.identityFile && (
              <span className="truncate opacity-75">
                · {machine.connection.identityFile}
              </span>
            )}
            <Tooltip content="复制 SSH 命令">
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

          <div className="flex items-center gap-2.5 shrink-0">
            {parentGroup && (
              <button
                type="button"
                onClick={() => onBreadcrumbGroup(parentGroup.key)}
                className="text-[11px] hover:text-[var(--text-primary)] cursor-pointer"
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

        {/* 3 Clean Underline Tabs */}
        <div className="mt-3 flex items-center justify-between gap-2">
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
              <TabsTrigger value="settings">
                <Settings2 className="w-3.5 h-3.5" />
                连接配置{connDirty ? " ●" : ""}
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {activeTab === "tunnels" && (
            <div className="pb-1.5">
              <Button
                variant="secondary"
                size="xs"
                onClick={() => {
                  setEditingRule(null);
                  setRuleDialogOpen(true);
                }}
              >
                <Plus className="w-3 h-3" />
                添加隧道
              </Button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content Stage */}
      <div className="flex-1 overflow-y-auto px-6 py-5">
        {activeTab === "tunnels" && (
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
              <div className="h-48 rounded-xl border border-dashed border-[var(--border-strong)] flex flex-col items-center justify-center gap-2.5">
                <span className="text-xs text-[var(--text-muted)]">
                  暂无端口转发隧道
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEditingRule(null);
                    setRuleDialogOpen(true);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加第一条隧道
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
                      <ContextMenu key={rule.id}>
                        <ContextMenuTrigger asChild>
                          <div
                            className={cn(
                              "group px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--bg-hover)] transition-colors",
                              !rule.enabled && "opacity-45",
                            )}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <Switch
                                size="xs"
                                checked={rule.enabled}
                                onCheckedChange={(v) =>
                                  handleToggleRule(rule.id, v)
                                }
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

                              <div className="flex items-center gap-0.5 ml-2">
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
                                    className="p-1.5 rounded hover:bg-[var(--bg-selected)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    {copiedKey === copyId ? (
                                      <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                </Tooltip>
                                <Tooltip content="编辑规则">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingRule(rule);
                                      setRuleDialogOpen(true);
                                    }}
                                    className="p-1.5 rounded hover:bg-[var(--bg-selected)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                </Tooltip>
                                <Tooltip content="删除规则">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteRule(rule.id)}
                                    className="p-1.5 rounded hover:bg-[var(--danger-soft)] text-[var(--text-muted)] hover:text-[var(--danger)] cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </Tooltip>
                              </div>
                            </div>
                          </div>
                        </ContextMenuTrigger>
                        <ContextMenuContent>
                          <ContextMenuItem
                            onSelect={() => {
                              setEditingRule(rule);
                              setRuleDialogOpen(true);
                            }}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            编辑规则
                          </ContextMenuItem>
                          <ContextMenuItem
                            onSelect={() =>
                              handleCopy(
                                copyId,
                                ep.listen,
                                `地址 ${ep.listen}`,
                              )
                            }
                          >
                            <Copy className="w-3.5 h-3.5" />
                            复制监听地址
                          </ContextMenuItem>
                          <ContextMenuItem
                            onSelect={() =>
                              handleToggleRule(rule.id, !rule.enabled)
                            }
                          >
                            {rule.enabled ? "禁用此规则" : "启用此规则"}
                          </ContextMenuItem>
                          <ContextMenuSeparator />
                          <ContextMenuItem
                            danger
                            onSelect={() => handleDeleteRule(rule.id)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            删除规则
                          </ContextMenuItem>
                        </ContextMenuContent>
                      </ContextMenu>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "monitor" && <MachineMonitorPanel machine={machine} />}

        {/* Tab 3: Inline Connection Settings (No giant drawer!) */}
        {activeTab === "settings" && (
          <div className="max-w-2xl space-y-5">
            <div className="p-5 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <FieldLabel required>机器名称</FieldLabel>
                  <Input
                    value={connDraft.name}
                    onChange={(e) =>
                      setConnDraft((p) => ({ ...p, name: e.target.value }))
                    }
                  />
                </div>
                <div>
                  <FieldLabel>备注</FieldLabel>
                  <Input
                    value={connDraft.description}
                    onChange={(e) =>
                      setConnDraft((p) => ({
                        ...p,
                        description: e.target.value,
                      }))
                    }
                    placeholder="可选"
                  />
                </div>
              </div>

              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-6">
                  <FieldLabel required>主机地址</FieldLabel>
                  <Input
                    value={connDraft.connection.host}
                    onChange={(e) => updateConnField("host", e.target.value)}
                    className="font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <FieldLabel>端口</FieldLabel>
                  <Input
                    type="number"
                    value={connDraft.connection.port}
                    onChange={(e) =>
                      updateConnField("port", Number(e.target.value) || 22)
                    }
                    className="font-mono"
                  />
                </div>
                <div className="col-span-4">
                  <FieldLabel>用户名</FieldLabel>
                  <Input
                    value={connDraft.connection.username}
                    onChange={(e) =>
                      updateConnField("username", e.target.value)
                    }
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <FieldLabel>私钥文件</FieldLabel>
                  <div className="flex gap-1.5">
                    <Input
                      value={connDraft.connection.identityFile}
                      onChange={(e) =>
                        updateConnField("identityFile", e.target.value)
                      }
                      placeholder="~/.ssh/id_ed25519"
                      className="font-mono flex-1"
                    />
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={async () => {
                        const p = await pickLocalFile("选择 SSH 私钥");
                        if (p) updateConnField("identityFile", p);
                      }}
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                  {localKeys.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {localKeys.slice(0, 5).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => updateConnField("identityFile", k)}
                          className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[10.5px] font-mono text-[var(--text-muted)] cursor-pointer"
                        >
                          {k.replace("~/.ssh/", "")}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <FieldLabel>跳板机 (-J)</FieldLabel>
                  <Input
                    value={connDraft.connection.proxyJump}
                    onChange={(e) =>
                      updateConnField("proxyJump", e.target.value)
                    }
                    placeholder="user@jump:22"
                    className="font-mono"
                  />
                </div>
              </div>

              {tags.length > 0 && (
                <div>
                  <FieldLabel>归属 TAG</FieldLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => {
                      const checked = connDraft.tagIds.includes(t.id);
                      return (
                        <div
                          key={t.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleDraftTag(t.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleDraftTag(t.id);
                            }
                          }}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition-colors cursor-pointer select-none ${
                            checked
                              ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium"
                              : "bg-[var(--bg-app)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                          }`}
                        >
                          <span className="pointer-events-none flex items-center">
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => {}}
                            />
                          </span>
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: t.color }}
                          />
                          <span>{t.name}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <FieldLabel>心跳间隔 (s)</FieldLabel>
                  <Input
                    type="number"
                    value={connDraft.connection.serverAliveInterval}
                    onChange={(e) =>
                      updateConnField(
                        "serverAliveInterval",
                        Number(e.target.value) || 30,
                      )
                    }
                    className="font-mono"
                  />
                </div>
                <div>
                  <FieldLabel>重试次数</FieldLabel>
                  <Input
                    type="number"
                    value={connDraft.connection.serverAliveCountMax}
                    onChange={(e) =>
                      updateConnField(
                        "serverAliveCountMax",
                        Number(e.target.value) || 3,
                      )
                    }
                    className="font-mono"
                  />
                </div>
                <div>
                  <FieldLabel>HostKey</FieldLabel>
                  <Select
                    value={connDraft.connection.strictHostKeyChecking}
                    onValueChange={(v) =>
                      updateConnField("strictHostKeyChecking", v)
                    }
                    options={[
                      { value: "accept-new", label: "accept-new" },
                      { value: "yes", label: "yes" },
                      { value: "no", label: "no" },
                    ]}
                  />
                </div>
                <div>
                  <FieldLabel>额外参数</FieldLabel>
                  <Input
                    value={extraArgsText}
                    onChange={(e) => setExtraArgsText(e.target.value)}
                    placeholder="-C -4"
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <span className="text-[11px] text-[var(--text-muted)]">
                  {connDirty ? "有未保存的修改" : "已同步保存"}
                </span>
                <div className="flex items-center gap-2">
                  {connDirty && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setConnDraft(structuredClone(machine));
                        setExtraArgsText(
                          formatShellArgs(machine.connection.extraArgs || []),
                        );
                      }}
                    >
                      还原
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={!connDirty}
                    loading={savingConn}
                    onClick={handleSaveInlineSettings}
                  >
                    <Save className="w-3.5 h-3.5" />
                    保存配置
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Slim Log Drawer */}
      <TunnelLogPanel
        machine={machine}
        runtimeState={runtimeState}
        logs={logs}
        expanded={logExpanded}
        onToggleExpanded={() => setLogExpanded((v) => !v)}
        onClear={onClearLogs}
        onCopyCommand={(cmd) => handleCopy("log-cmd", cmd, " SSH 命令")}
      />

      {/* Focused Single-Rule Modal */}
      <TunnelRuleDialog
        open={ruleDialogOpen}
        onOpenChange={setRuleDialogOpen}
        editingRule={editingRule}
        onSave={handleSaveRule}
      />
    </div>
  );
}
