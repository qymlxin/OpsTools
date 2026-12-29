import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import {
  Button,
  FieldLabel,
  Input,
  ModalDialog,
  Switch,
} from "@/components/ui/primitives";
import { cn, createId } from "@/lib/utils";
import type { ForwardType, TunnelRule } from "@/types/assets";

interface TunnelRuleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRule: TunnelRule | null;
  onSave: (rule: TunnelRule) => void;
}

const PRESETS: Array<{ label: string; rule: Omit<TunnelRule, "id"> }> = [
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
    label: "PostgreSQL",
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

function createEmptyRule(): TunnelRule {
  return {
    id: createId(),
    name: "",
    enabled: true,
    forwardType: "local",
    localBind: "127.0.0.1",
    localPort: 13306,
    remoteHost: "127.0.0.1",
    remotePort: 3306,
  };
}

export function TunnelRuleDialog({
  open,
  onOpenChange,
  editingRule,
  onSave,
}: TunnelRuleDialogProps) {
  const [draft, setDraft] = useState<TunnelRule>(() => createEmptyRule());
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setDraft(editingRule ? { ...editingRule } : createEmptyRule());
      setError("");
    }
  }, [open, editingRule]);

  const handleSubmit = () => {
    if (!draft.name.trim()) {
      setError("请输入规则名称");
      return;
    }
    if (!draft.localPort || draft.localPort < 1 || draft.localPort > 65535) {
      setError("监听端口须在 1 ~ 65535 之间");
      return;
    }
    if (
      draft.forwardType !== "dynamic" &&
      (!draft.remotePort || draft.remotePort < 1 || draft.remotePort > 65535)
    ) {
      setError("目标端口须在 1 ~ 65535 之间");
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      localBind: draft.localBind.trim() || "127.0.0.1",
      remoteHost:
        draft.forwardType === "dynamic"
          ? ""
          : draft.remoteHost.trim() || "127.0.0.1",
      remotePort: draft.forwardType === "dynamic" ? 0 : draft.remotePort,
    });
    onOpenChange(false);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editingRule ? "编辑隧道规则" : "新增隧道规则"}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            {editingRule ? "保存" : "添加"}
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

        {/* Quick presets when creating */}
        {!editingRule && (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-[var(--text-muted)] mr-0.5">
              常用模板：
            </span>
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setDraft({ ...p.rule, id: draft.id });
                  setError("");
                }}
                className="px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>
        )}

        {/* Forward Type Segmented Selector */}
        <div>
          <FieldLabel>转发模式</FieldLabel>
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
            {(
              [
                { type: "local", label: "本地转发 -L" },
                { type: "remote", label: "远程转发 -R" },
                { type: "dynamic", label: "SOCKS5 -D" },
              ] as Array<{ type: ForwardType; label: string }>
            ).map((opt) => (
              <button
                key={opt.type}
                type="button"
                onClick={() =>
                  setDraft((p) => ({ ...p, forwardType: opt.type }))
                }
                className={cn(
                  "py-1.5 rounded-md text-xs transition-colors cursor-pointer",
                  draft.forwardType === opt.type
                    ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-medium shadow-xs"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Rule Name + Enabled */}
        <div className="flex items-end gap-3">
          <div className="flex-1">
            <FieldLabel required>名称</FieldLabel>
            <Input
              value={draft.name}
              onChange={(e) => {
                setDraft((p) => ({ ...p, name: e.target.value }));
                setError("");
              }}
              placeholder="例如：MySQL 主库"
              autoFocus
            />
          </div>
          <div className="h-8 flex items-center gap-2 px-2.5 rounded-md bg-[var(--bg-subtle)] border border-[var(--border)]">
            <span className="text-xs text-[var(--text-secondary)]">启用</span>
            <Switch
              size="xs"
              checked={draft.enabled}
              onCheckedChange={(v) => setDraft((p) => ({ ...p, enabled: v }))}
            />
          </div>
        </div>

        {/* Visual Endpoint Mapping Box */}
        <div className="p-3.5 rounded-xl bg-[var(--bg-subtle)]/70 border border-[var(--border)] space-y-3">
          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-8">
              <FieldLabel>
                {draft.forwardType === "remote" ? "远端监听地址" : "本地监听地址"}
              </FieldLabel>
              <Input
                value={draft.localBind}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, localBind: e.target.value }))
                }
                placeholder="127.0.0.1"
                className="font-mono bg-[var(--bg-card)]"
              />
            </div>
            <div className="col-span-4">
              <FieldLabel required>端口</FieldLabel>
              <Input
                type="number"
                value={draft.localPort || ""}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    localPort: Number(e.target.value) || 0,
                  }))
                }
                placeholder="13306"
                className="font-mono bg-[var(--bg-card)]"
              />
            </div>
          </div>

          {draft.forwardType !== "dynamic" && (
            <>
              <div className="flex items-center justify-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="h-px flex-1 bg-[var(--border)]" />
                <span className="inline-flex items-center gap-1">
                  {draft.forwardType === "local" ? (
                    <>
                      <span>转发至远端</span>
                      <ArrowRight className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      <ArrowLeft className="w-3 h-3" />
                      <span>回传至本地</span>
                    </>
                  )}
                </span>
                <span className="h-px flex-1 bg-[var(--border)]" />
              </div>

              <div className="grid grid-cols-12 gap-2 items-end">
                <div className="col-span-8">
                  <FieldLabel>
                    {draft.forwardType === "remote" ? "本地目标主机" : "远端目标主机"}
                  </FieldLabel>
                  <Input
                    value={draft.remoteHost}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, remoteHost: e.target.value }))
                    }
                    placeholder="127.0.0.1"
                    className="font-mono bg-[var(--bg-card)]"
                  />
                </div>
                <div className="col-span-4">
                  <FieldLabel required>目标端口</FieldLabel>
                  <Input
                    type="number"
                    value={draft.remotePort || ""}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        remotePort: Number(e.target.value) || 0,
                      }))
                    }
                    placeholder="3306"
                    className="font-mono bg-[var(--bg-card)]"
                  />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
