import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FolderOpen,
  Plus,
  Trash2,
} from "lucide-react";
import {
  Button,
  Checkbox,
  Input,
  Select,
  SlideSheet,
  Switch,
} from "@/components/ui/primitives";
import {
  buildSshCommandPreview,
  createId,
  formatShellArgs,
  parseShellArgs,
} from "@/lib/utils";
import {
  listLocalSshKeys,
  listSystemSshHosts,
  pickLocalFile,
} from "@/lib/tauri";
import type {
  ForwardType,
  SshConfigHostEntry,
  SshMachine,
  Tag,
  TunnelRule,
} from "@/types/assets";

interface SshMachineDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMachine: SshMachine | null;
  defaultTagIds?: string[];
  tags: Tag[];
  onSave: (machine: SshMachine) => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

const RULE_TEMPLATES: Array<{ label: string; rule: Omit<TunnelRule, "id"> }> = [
  {
    label: "MySQL",
    rule: {
      name: "MySQL",
      enabled: true,
      forwardType: "local",
      localBind: "127.0.0.1",
      localPort: 13306,
      remoteHost: "127.0.0.1",
      remotePort: 3306,
    },
  },
  {
    label: "Redis",
    rule: {
      name: "Redis",
      enabled: true,
      forwardType: "local",
      localBind: "127.0.0.1",
      localPort: 16379,
      remoteHost: "127.0.0.1",
      remotePort: 6379,
    },
  },
  {
    label: "Postgres",
    rule: {
      name: "PostgreSQL",
      enabled: true,
      forwardType: "local",
      localBind: "127.0.0.1",
      localPort: 15432,
      remoteHost: "127.0.0.1",
      remotePort: 5432,
    },
  },
  {
    label: "SOCKS5",
    rule: {
      name: "SOCKS5 代理",
      enabled: true,
      forwardType: "dynamic",
      localBind: "127.0.0.1",
      localPort: 10808,
      remoteHost: "",
      remotePort: 0,
    },
  },
];

function createEmptyMachine(defaultTagIds: string[] = []): SshMachine {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: "",
    description: "",
    tagIds: [...defaultTagIds],
    connection: {
      host: "",
      port: 22,
      username: "",
      identityFile: "",
      proxyJump: "",
      serverAliveInterval: 30,
      serverAliveCountMax: 3,
      strictHostKeyChecking: "accept-new",
      extraArgs: [],
    },
    tunnels: [
      {
        id: createId(),
        name: "MySQL",
        enabled: true,
        forwardType: "local",
        localBind: "127.0.0.1",
        localPort: 13306,
        remoteHost: "127.0.0.1",
        remotePort: 3306,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function SshMachineDialog({
  open,
  onOpenChange,
  editingMachine,
  defaultTagIds = [],
  tags,
  onSave,
  onNotify,
}: SshMachineDialogProps) {
  const [draft, setDraft] = useState<SshMachine>(() =>
    createEmptyMachine(defaultTagIds),
  );
  const [extraArgsText, setExtraArgsText] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [sshHosts, setSshHosts] = useState<SshConfigHostEntry[]>([]);
  const [localKeys, setLocalKeys] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      const next = editingMachine
        ? structuredClone(editingMachine)
        : createEmptyMachine(defaultTagIds);
      setDraft(next);
      setExtraArgsText(formatShellArgs(next.connection.extraArgs || []));
      setShowAdvanced(
        Boolean(
          next.connection.extraArgs?.length ||
            next.connection.serverAliveInterval !== 30 ||
            next.connection.strictHostKeyChecking !== "accept-new",
        ),
      );
      setError("");

      listSystemSshHosts()
        .then(setSshHosts)
        .catch(() => setSshHosts([]));
      listLocalSshKeys()
        .then(setLocalKeys)
        .catch(() => setLocalKeys([]));
    }
  }, [open, editingMachine, defaultTagIds]);

  const draftWithExtra = useMemo<SshMachine>(() => {
    const extraArgs = parseShellArgs(extraArgsText);
    return {
      ...draft,
      connection: { ...draft.connection, extraArgs },
    };
  }, [draft, extraArgsText]);

  const commandPreview = useMemo(
    () => buildSshCommandPreview(draftWithExtra),
    [draftWithExtra],
  );

  const updateConnection = <K extends keyof SshMachine["connection"]>(
    key: K,
    value: SshMachine["connection"][K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      connection: { ...prev.connection, [key]: value },
    }));
  };

  const toggleTag = (tagId: string) => {
    setDraft((prev) => {
      const has = prev.tagIds.includes(tagId);
      return {
        ...prev,
        tagIds: has
          ? prev.tagIds.filter((id) => id !== tagId)
          : [...prev.tagIds, tagId],
      };
    });
  };

  const applySshHostEntry = (alias: string) => {
    const entry = sshHosts.find((h) => h.alias === alias);
    if (!entry) return;
    setDraft((prev) => ({
      ...prev,
      name: prev.name.trim() ? prev.name : entry.alias,
      connection: {
        ...prev.connection,
        host: entry.hostName || entry.alias,
        port: entry.port || 22,
        username: entry.user || prev.connection.username,
        identityFile: entry.identityFile || prev.connection.identityFile,
        proxyJump: entry.proxyJump || prev.connection.proxyJump,
      },
    }));
    onNotify(`已从 ~/.ssh/config 导入主机 "${entry.alias}"`);
  };

  const handleBrowseKey = async () => {
    const selected = await pickLocalFile("选择 SSH 私钥文件");
    if (selected) updateConnection("identityFile", selected);
  };

  const addRule = (template?: Omit<TunnelRule, "id">) => {
    const newRule: TunnelRule = template
      ? { ...template, id: createId() }
      : {
          id: createId(),
          name: `服务 ${draft.tunnels.length + 1}`,
          enabled: true,
          forwardType: "local",
          localBind: "127.0.0.1",
          localPort: 18080 + draft.tunnels.length,
          remoteHost: "127.0.0.1",
          remotePort: 8080,
        };
    setDraft((prev) => ({ ...prev, tunnels: [...prev.tunnels, newRule] }));
  };

  const updateRule = <K extends keyof TunnelRule>(
    id: string,
    key: K,
    value: TunnelRule[K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      tunnels: prev.tunnels.map((r) =>
        r.id === id ? { ...r, [key]: value } : r,
      ),
    }));
  };

  const removeRule = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      tunnels: prev.tunnels.filter((r) => r.id !== id),
    }));
  };

  const handleSubmit = () => {
    if (!draftWithExtra.name.trim()) {
      setError("请填写 SSH 机器名称");
      return;
    }
    if (!draftWithExtra.connection.host.trim()) {
      setError("请填写 SSH 主机地址（IP / 域名 / ~/.ssh/config 别名）");
      return;
    }
    for (const rule of draftWithExtra.tunnels) {
      if (!rule.localPort || rule.localPort < 1 || rule.localPort > 65535) {
        setError(`规则「${rule.name || "未命名"}」的监听端口必须在 1~65535 之间`);
        return;
      }
      if (
        rule.forwardType !== "dynamic" &&
        (!rule.remotePort || rule.remotePort < 1 || rule.remotePort > 65535)
      ) {
        setError(`规则「${rule.name || "未命名"}」的目标端口必须在 1~65535 之间`);
        return;
      }
    }

    onSave({
      ...draftWithExtra,
      name: draftWithExtra.name.trim(),
      description: draftWithExtra.description.trim(),
      updatedAt: new Date().toISOString(),
    });
    onOpenChange(false);
  };

  return (
    <SlideSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editingMachine ? `编辑 SSH 机器 · ${editingMachine.name}` : "新建 SSH 机器资产"}
      description="配置 SSH 连接、归属 TAG（支持多选）及端口转发隧道规则"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            {editingMachine ? "保存修改" : "创建 SSH 机器"}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {error && (
          <div className="px-3 py-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {/* Section 1: Basic Info & Multi-TAG */}
        <section className="space-y-3">
          <div className="text-xs font-semibold text-[var(--text-primary)]">
            1. 基础信息与归属 TAG
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                机器名称 *
              </label>
              <Input
                value={draft.name}
                onChange={(e) => {
                  setDraft((prev) => ({ ...prev, name: e.target.value }));
                  setError("");
                }}
                placeholder="例如：dev-core-bastion"
              />
            </div>
            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                备注说明
              </label>
              <Input
                value={draft.description}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, description: e.target.value }))
                }
                placeholder="例如：华东开发机房跳板机"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1.5">
              所属 TAG（可多选，按 TAG 分组时将在所有选中目录下挂载）
            </label>
            {tags.length === 0 ? (
              <div className="text-xs text-[var(--text-muted)]">
                暂未创建 TAG，机器将归入「未打标签」目录
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => {
                  const checked = draft.tagIds.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => toggleTag(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          toggleTag(t.id);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition-colors cursor-pointer select-none ${
                        checked
                          ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-medium"
                          : "bg-[var(--bg-app)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                      }`}
                    >
                      <span className="pointer-events-none flex items-center">
                        <Checkbox checked={checked} onCheckedChange={() => {}} />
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
            )}
          </div>
        </section>

        <div className="h-px bg-[var(--border)]" />

        {/* Section 2: SSH Connection */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              2. SSH 连接参数
            </span>
            {sshHosts.length > 0 && (
              <div className="w-56">
                <Select
                  value=""
                  onValueChange={applySshHostEntry}
                  placeholder="从 ~/.ssh/config 一键导入"
                  options={sshHosts.map((h) => ({
                    value: h.alias,
                    label: h.hostName ? `${h.alias} (${h.hostName})` : h.alias,
                  }))}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-12 gap-2.5">
            <div className="col-span-6">
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                主机地址 (Host) *
              </label>
              <Input
                value={draft.connection.host}
                onChange={(e) => {
                  updateConnection("host", e.target.value);
                  setError("");
                }}
                placeholder="bastion.example.com / 10.0.1.2"
                className="font-mono"
              />
            </div>
            <div className="col-span-2">
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                端口
              </label>
              <Input
                type="number"
                min={1}
                max={65535}
                value={draft.connection.port}
                onChange={(e) =>
                  updateConnection("port", Number(e.target.value) || 22)
                }
                className="font-mono"
              />
            </div>
            <div className="col-span-4">
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                用户名
              </label>
              <Input
                value={draft.connection.username}
                onChange={(e) => updateConnection("username", e.target.value)}
                placeholder="root / ubuntu"
                className="font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                私钥文件（自动保存为 ~/... 便携路径）
              </label>
              <div className="flex gap-1.5">
                <Input
                  value={draft.connection.identityFile}
                  onChange={(e) =>
                    updateConnection("identityFile", e.target.value)
                  }
                  placeholder="~/.ssh/id_ed25519（留空走 ssh-agent）"
                  className="font-mono flex-1"
                />
                <Button variant="secondary" size="icon" onClick={handleBrowseKey} title="选择私钥文件">
                  <FolderOpen className="w-3.5 h-3.5" />
                </Button>
              </div>
              {localKeys.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {localKeys.slice(0, 5).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => updateConnection("identityFile", k)}
                      className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border)] text-[11px] font-mono text-[var(--text-secondary)] cursor-pointer"
                    >
                      {k}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                跳板机 ProxyJump (-J，可选)
              </label>
              <Input
                value={draft.connection.proxyJump}
                onChange={(e) => updateConnection("proxyJump", e.target.value)}
                placeholder="user@jump-host:22"
                className="font-mono"
              />
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5 m-0">
                后台隧道与状态采集以非交互模式 (BatchMode) 运行，请使用免密私钥或先通过 ssh-add 加入 ssh-agent。
              </p>
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showAdvanced ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              高级连接参数（心跳保活 / StrictHostKeyChecking / 额外参数）
            </button>

            {showAdvanced && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 mt-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    心跳间隔 (秒)
                  </label>
                  <Input
                    type="number"
                    min={5}
                    value={draft.connection.serverAliveInterval}
                    onChange={(e) =>
                      updateConnection(
                        "serverAliveInterval",
                        Number(e.target.value) || 30,
                      )
                    }
                    className="font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    最大重试次数
                  </label>
                  <Input
                    type="number"
                    min={1}
                    value={draft.connection.serverAliveCountMax}
                    onChange={(e) =>
                      updateConnection(
                        "serverAliveCountMax",
                        Number(e.target.value) || 3,
                      )
                    }
                    className="font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    HostKey 校验
                  </label>
                  <Select
                    value={draft.connection.strictHostKeyChecking}
                    onValueChange={(val) =>
                      updateConnection("strictHostKeyChecking", val)
                    }
                    options={[
                      { value: "accept-new", label: "accept-new" },
                      { value: "yes", label: "yes" },
                      { value: "no", label: "no" },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-muted)] mb-1">
                    额外 SSH 参数
                  </label>
                  <Input
                    value={extraArgsText}
                    onChange={(e) => setExtraArgsText(e.target.value)}
                    placeholder='-C -o "Compression=yes"'
                    className="font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="h-px bg-[var(--border)]" />

        {/* Section 3: Port Forwarding Rules */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              3. 端口转发隧道规则（{draft.tunnels.length}）
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {RULE_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl.label}
                  variant="secondary"
                  size="xs"
                  onClick={() => addRule(tpl.rule)}
                >
                  <Plus className="w-3 h-3" />
                  {tpl.label}
                </Button>
              ))}
              <Button variant="primary" size="xs" onClick={() => addRule()}>
                <Plus className="w-3 h-3" />
                自定义
              </Button>
            </div>
          </div>

          {draft.tunnels.length === 0 ? (
            <div className="py-5 text-center text-xs text-[var(--text-muted)] rounded-lg border border-dashed border-[var(--border)]">
              暂无转发规则（仅用作跳板机或监控主机时可留空，也可点击上方模板添加）
            </div>
          ) : (
            <div className="space-y-2">
              <div className="grid grid-cols-[36px_96px_100px_1.2fr_1.2fr_28px] gap-2 px-2 text-[11px] text-[var(--text-muted)]">
                <span className="text-center">启用</span>
                <span>名称</span>
                <span>类型</span>
                <span>监听 (-L/-D 本地 · -R 远端)</span>
                <span>目标 (-L 远端 · -R 本地)</span>
                <span />
              </div>
              {draft.tunnels.map((rule) => (
                <div
                  key={rule.id}
                  className="grid grid-cols-[36px_96px_100px_1.2fr_1.2fr_28px] items-center gap-2 p-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]"
                >
                  <div className="flex justify-center">
                    <Switch
                      size="xs"
                      checked={rule.enabled}
                      onCheckedChange={(v) => updateRule(rule.id, "enabled", v)}
                    />
                  </div>
                  <Input
                    value={rule.name}
                    onChange={(e) => updateRule(rule.id, "name", e.target.value)}
                    placeholder="服务名"
                    className="h-7"
                  />
                  <Select
                    value={rule.forwardType}
                    onValueChange={(v) =>
                      updateRule(rule.id, "forwardType", v as ForwardType)
                    }
                    className="h-7"
                    options={[
                      { value: "local", label: "本地 (-L)" },
                      { value: "remote", label: "远程 (-R)" },
                      { value: "dynamic", label: "代理 (-D)" },
                    ]}
                  />
                  <div className="flex items-center gap-1">
                    <Input
                      value={rule.localBind}
                      onChange={(e) =>
                        updateRule(rule.id, "localBind", e.target.value)
                      }
                      placeholder={
                        rule.forwardType === "remote" ? "远端绑定" : "127.0.0.1"
                      }
                      className="h-7 font-mono text-[11.5px]"
                    />
                    <span className="text-[var(--text-muted)]">:</span>
                    <Input
                      type="number"
                      value={rule.localPort || ""}
                      onChange={(e) =>
                        updateRule(
                          rule.id,
                          "localPort",
                          Number(e.target.value) || 0,
                        )
                      }
                      placeholder="端口"
                      className="h-7 w-20 font-mono text-[11.5px]"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {rule.forwardType === "dynamic" ? (
                      <span className="text-[11px] text-[var(--text-muted)] px-1">
                        SOCKS5 动态代理
                      </span>
                    ) : (
                      <>
                        <Input
                          value={rule.remoteHost}
                          onChange={(e) =>
                            updateRule(rule.id, "remoteHost", e.target.value)
                          }
                          placeholder={
                            rule.forwardType === "remote" ? "本地主机" : "目标主机"
                          }
                          className="h-7 font-mono text-[11.5px]"
                        />
                        <span className="text-[var(--text-muted)]">:</span>
                        <Input
                          type="number"
                          value={rule.remotePort || ""}
                          onChange={(e) =>
                            updateRule(
                              rule.id,
                              "remotePort",
                              Number(e.target.value) || 0,
                            )
                          }
                          placeholder="端口"
                          className="h-7 w-20 font-mono text-[11.5px]"
                        />
                      </>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeRule(rule.id)}
                    className="hover:text-[var(--danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Live Command Preview */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] text-[var(--text-muted)]">
              等效 SSH 隧道命令预览
            </span>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => {
                navigator.clipboard.writeText(commandPreview);
                onNotify("已复制 SSH 命令");
              }}
            >
              <Copy className="w-3 h-3" />
              复制命令
            </Button>
          </div>
          <pre className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] font-mono text-[11.5px] text-[var(--text-secondary)] whitespace-pre-wrap break-all m-0 select-text">
            {commandPreview}
          </pre>
        </section>
      </div>
    </SlideSheet>
  );
}
