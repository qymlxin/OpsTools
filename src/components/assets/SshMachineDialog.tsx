import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, FolderOpen } from "lucide-react";
import {
  Button,
  Checkbox,
  FieldLabel,
  Input,
  ModalDialog,
  Select,
} from "@/components/ui/primitives";
import { createId, formatShellArgs, parseShellArgs } from "@/lib/utils";
import {
  listLocalSshKeys,
  listSystemSshHosts,
  pickLocalFile,
} from "@/lib/tauri";
import type { SshConfigHostEntry, SshMachine, Tag } from "@/types/assets";

interface SshMachineDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMachine: SshMachine | null;
  defaultTagIds?: string[];
  tags: Tag[];
  onSave: (machine: SshMachine) => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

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
    tunnels: [],
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Clean, focused Modal strictly for creating/editing SSH machine connection metadata.
 * Tunnels are managed directly on the machine's dedicated workspace page.
 */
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
      setShowAdvanced(false);
      setError("");

      listSystemSshHosts()
        .then(setSshHosts)
        .catch(() => setSshHosts([]));
      listLocalSshKeys()
        .then(setLocalKeys)
        .catch(() => setLocalKeys([]));
    }
  }, [open, editingMachine, defaultTagIds]);

  const updateConn = <K extends keyof SshMachine["connection"]>(
    key: K,
    val: SshMachine["connection"][K],
  ) => {
    setDraft((p) => ({ ...p, connection: { ...p.connection, [key]: val } }));
  };

  const toggleTag = (tagId: string) => {
    setDraft((p) => ({
      ...p,
      tagIds: p.tagIds.includes(tagId)
        ? p.tagIds.filter((id) => id !== tagId)
        : [...p.tagIds, tagId],
    }));
  };

  const applySshHostEntry = (alias: string) => {
    const entry = sshHosts.find((h) => h.alias === alias);
    if (!entry) return;
    setDraft((p) => ({
      ...p,
      name: p.name.trim() ? p.name : entry.alias,
      connection: {
        ...p.connection,
        host: entry.hostName || entry.alias,
        port: entry.port || 22,
        username: entry.user || p.connection.username,
        identityFile: entry.identityFile || p.connection.identityFile,
        proxyJump: entry.proxyJump || p.connection.proxyJump,
      },
    }));
    onNotify(`已导入 "${entry.alias}"`);
  };

  const handleSubmit = () => {
    if (!draft.name.trim()) {
      setError("请输入机器名称");
      return;
    }
    if (!draft.connection.host.trim()) {
      setError("请输入主机地址");
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      description: draft.description.trim(),
      connection: {
        ...draft.connection,
        extraArgs: parseShellArgs(extraArgsText),
      },
      updatedAt: new Date().toISOString(),
    });
    onOpenChange(false);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editingMachine ? `编辑 ${editingMachine.name}` : "新建 SSH 机器"}
      maxWidth="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            {editingMachine ? "保存" : "创建"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="px-3 py-2 rounded-lg bg-[var(--danger-soft)] text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {sshHosts.length > 0 && !editingMachine && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">
              快速填充
            </span>
            <div className="w-60">
              <Select
                value=""
                onValueChange={applySshHostEntry}
                placeholder="从 ~/.ssh/config 导入..."
                options={sshHosts.map((h) => ({
                  value: h.alias,
                  label: h.hostName ? `${h.alias} (${h.hostName})` : h.alias,
                }))}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel required>名称</FieldLabel>
            <Input
              value={draft.name}
              onChange={(e) => {
                setDraft((p) => ({ ...p, name: e.target.value }));
                setError("");
              }}
              placeholder="dev-bastion"
              autoFocus
            />
          </div>
          <div>
            <FieldLabel>备注</FieldLabel>
            <Input
              value={draft.description}
              onChange={(e) =>
                setDraft((p) => ({ ...p, description: e.target.value }))
              }
              placeholder="可选"
            />
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2.5">
          <div className="col-span-6">
            <FieldLabel required>主机地址</FieldLabel>
            <Input
              value={draft.connection.host}
              onChange={(e) => {
                updateConn("host", e.target.value);
                setError("");
              }}
              placeholder="10.0.1.2 / bastion.internal"
              className="font-mono"
            />
          </div>
          <div className="col-span-2">
            <FieldLabel>端口</FieldLabel>
            <Input
              type="number"
              value={draft.connection.port}
              onChange={(e) =>
                updateConn("port", Number(e.target.value) || 22)
              }
              className="font-mono"
            />
          </div>
          <div className="col-span-4">
            <FieldLabel>用户名</FieldLabel>
            <Input
              value={draft.connection.username}
              onChange={(e) => updateConn("username", e.target.value)}
              placeholder="root"
              className="font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <FieldLabel>私钥文件</FieldLabel>
            <div className="flex gap-1.5">
              <Input
                value={draft.connection.identityFile}
                onChange={(e) => updateConn("identityFile", e.target.value)}
                placeholder="~/.ssh/id_ed25519"
                className="font-mono flex-1"
              />
              <Button
                variant="secondary"
                size="icon"
                onClick={async () => {
                  const p = await pickLocalFile("选择 SSH 私钥");
                  if (p) updateConn("identityFile", p);
                }}
              >
                <FolderOpen className="w-3.5 h-3.5" />
              </Button>
            </div>
            {localKeys.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {localKeys.slice(0, 4).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => updateConn("identityFile", k)}
                    className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] text-[10.5px] font-mono text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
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
              value={draft.connection.proxyJump}
              onChange={(e) => updateConn("proxyJump", e.target.value)}
              placeholder="user@jump:22（可选）"
              className="font-mono"
            />
          </div>
        </div>

        {tags.length > 0 && (
          <div>
            <FieldLabel>TAG 标签</FieldLabel>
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
          </div>
        )}

        <div>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {showAdvanced ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            高级参数
          </button>

          {showAdvanced && (
            <div className="grid grid-cols-3 gap-2.5 p-3 mt-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
              <div>
                <FieldLabel>心跳间隔 (s)</FieldLabel>
                <Input
                  type="number"
                  value={draft.connection.serverAliveInterval}
                  onChange={(e) =>
                    updateConn(
                      "serverAliveInterval",
                      Number(e.target.value) || 30,
                    )
                  }
                  className="font-mono bg-[var(--bg-card)]"
                />
              </div>
              <div>
                <FieldLabel>HostKey</FieldLabel>
                <Select
                  value={draft.connection.strictHostKeyChecking}
                  onValueChange={(v) => updateConn("strictHostKeyChecking", v)}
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
                  className="font-mono bg-[var(--bg-card)]"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
