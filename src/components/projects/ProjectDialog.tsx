import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import {
  Button,
  Input,
  ModalDialog,
  Switch,
  TextArea,
} from "@/components/ui/primitives";
import { createId, TAG_COLOR_PRESETS } from "@/lib/utils";
import type { Project } from "@/types/assets";

interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingProject: Project | null;
  onSave: (project: Project) => void;
}

export function ProjectDialog({
  open,
  onOpenChange,
  editingProject,
  onSave,
}: ProjectDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState(TAG_COLOR_PRESETS[0].hex);
  const [exclusiveTagMode, setExclusiveTagMode] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      if (editingProject) {
        setName(editingProject.name);
        setDescription(editingProject.description);
        setColor(editingProject.color || TAG_COLOR_PRESETS[0].hex);
        setExclusiveTagMode(editingProject.exclusiveTagMode ?? true);
      } else {
        setName("");
        setDescription("");
        setColor(TAG_COLOR_PRESETS[0].hex);
        setExclusiveTagMode(true);
      }
      setError("");
    }
  }, [open, editingProject]);

  const handleSubmit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入项目名称");
      return;
    }
    const now = new Date().toISOString();
    const project: Project = editingProject
      ? {
          ...editingProject,
          name: trimmed,
          description: description.trim(),
          color,
          exclusiveTagMode,
          updatedAt: now,
        }
      : {
          id: createId(),
          name: trimmed,
          description: description.trim(),
          color,
          exclusiveTagMode,
          machineBindings: [],
          databaseBindings: [],
          createdAt: now,
          updatedAt: now,
        };
    onSave(project);
    onOpenChange(false);
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editingProject ? "编辑项目" : "新建项目"}
      description="项目用于将多台 SSH 机器与数据库资产编排在一起，实现本地开发/测试环境一键拉起"
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" onClick={handleSubmit}>
            {editingProject ? "保存修改" : "创建项目"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="px-3 py-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        <div>
          <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
            项目名称 *
          </label>
          <Input
            placeholder="例如：订单中心 / 核心交易 / 数据中台"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSubmit();
            }}
            autoFocus
          />
        </div>

        <div>
          <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1">
            备注说明
          </label>
          <TextArea
            rows={2}
            placeholder="可选：说明项目用途或本地联调注意事项"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-[11.5px] font-medium text-[var(--text-secondary)] mb-1.5">
            项目标识色
          </label>
          <div className="flex items-center gap-1.5 flex-wrap">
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
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] flex items-start justify-between gap-3">
          <div>
            <div className="text-xs font-medium text-[var(--text-primary)]">
              按 TAG 切换时互斥停止旧环境（推荐）
            </div>
            <div className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-relaxed">
              开启后，在项目内按 TAG（如 DEV → TEST）一键切换启动时，自动停止同项目下其他 TAG 正在运行的机器，防止共用本地端口冲突。
            </div>
          </div>
          <Switch
            checked={exclusiveTagMode}
            onCheckedChange={setExclusiveTagMode}
          />
        </div>
      </div>
    </ModalDialog>
  );
}
