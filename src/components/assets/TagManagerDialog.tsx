import { useEffect, useState } from "react";
import { Check, Folder, Pencil, Plus, Trash2 } from "lucide-react";
import { Button, Input, ModalDialog } from "@/components/ui/primitives";
import { createId, TAG_COLOR_PRESETS } from "@/lib/utils";
import type { Tag } from "@/types/assets";

interface TagManagerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tags: Tag[];
  usageCountByTagId: Record<string, number>;
  onSaveTags: (nextTags: Tag[]) => Promise<void>;
}

export function TagManagerDialog({
  open,
  onOpenChange,
  tags,
  usageCountByTagId,
  onSaveTags,
}: TagManagerDialogProps) {
  const [draft, setDraft] = useState<Tag[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState(TAG_COLOR_PRESETS[0].hex);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(tags.map((t) => ({ ...t })));
      setEditingId(null);
      setName("");
      setColor(TAG_COLOR_PRESETS[0].hex);
      setDescription("");
    }
  }, [open, tags]);

  const startEdit = (tag: Tag) => {
    setEditingId(tag.id);
    setName(tag.name);
    setColor(tag.color);
    setDescription(tag.description);
  };

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setDescription("");
  };

  const handleAddOrUpdate = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (editingId) {
      setDraft((prev) =>
        prev.map((t) =>
          t.id === editingId
            ? { ...t, name: trimmed, color, description: description.trim() }
            : t,
        ),
      );
      resetForm();
    } else {
      const next: Tag = {
        id: createId(),
        name: trimmed,
        color,
        description: description.trim(),
        sortOrder: draft.length,
      };
      setDraft((prev) => [...prev, next]);
      resetForm();
    }
  };

  const handleDelete = (id: string) => {
    setDraft((prev) => prev.filter((t) => t.id !== id));
    if (editingId === id) resetForm();
  };

  const handlePersist = async () => {
    setSaving(true);
    try {
      await onSaveTags(
        draft.map((t, idx) => ({ ...t, sortOrder: idx })),
      );
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="TAG（环境 / 目录标签）管理"
      description="颜色允许重复；在目录树和列表中鼠标悬停彩色小点即可显示标签全称。删除 TAG 不会删除其下资产。"
      maxWidth="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" loading={saving} onClick={handlePersist}>
            保存 TAG 变更
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Create / Edit Form */}
        <div className="p-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {editingId ? "编辑 TAG" : "新建 TAG"}
            </span>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                取消编辑
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Input
              placeholder="TAG 名称，例如：DEV 开发环境 / 华东机房"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddOrUpdate();
              }}
            />
            <Input
              placeholder="备注说明（可选）"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleAddOrUpdate();
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs text-[var(--text-muted)] mr-1">
                标签颜色：
              </span>
              {TAG_COLOR_PRESETS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.label}
                  onClick={() => setColor(c.hex)}
                  className="w-6 h-6 rounded-md flex items-center justify-center border transition-transform hover:scale-105 cursor-pointer"
                  style={{
                    backgroundColor: c.hex,
                    borderColor:
                      color.toLowerCase() === c.hex.toLowerCase()
                        ? "var(--text-primary)"
                        : "transparent",
                  }}
                >
                  {color.toLowerCase() === c.hex.toLowerCase() && (
                    <Check className="w-3.5 h-3.5 text-white stroke-[2.5]" />
                  )}
                </button>
              ))}
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                title="自定义颜色"
                className="w-6 h-6 rounded border border-[var(--border)] bg-transparent cursor-pointer p-0"
              />
            </div>

            <Button
              variant="primary"
              size="sm"
              disabled={!name.trim()}
              onClick={handleAddOrUpdate}
            >
              <Plus className="w-3.5 h-3.5" />
              {editingId ? "更新" : "添加 TAG"}
            </Button>
          </div>
        </div>

        {/* Tag List */}
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--text-secondary)]">
            已有 TAG（{draft.length}）
          </div>
          {draft.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)] rounded-lg border border-dashed border-[var(--border)]">
              暂无 TAG，可在上方新建 DEV / TEST / PROD 或机房标签
            </div>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
              {draft.map((tag) => (
                <div
                  key={tag.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Folder
                      className="w-4 h-4 shrink-0"
                      style={{ color: tag.color, fill: `${tag.color}33` }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {tag.name}
                      </div>
                      {tag.description && (
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {tag.description}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] font-mono text-[var(--text-muted)] mr-1">
                      {usageCountByTagId[tag.id] ?? 0} 资产
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => startEdit(tag)}
                      title="编辑"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDelete(tag.id)}
                      title="删除"
                      className="hover:text-[var(--danger)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </ModalDialog>
  );
}
