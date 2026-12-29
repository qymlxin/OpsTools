import { useEffect, useState } from "react";
import {
  Banner,
  Input,
  Modal,
  Switch,
  TextArea,
  Typography,
} from "@douyinfe/semi-ui-19";
import { createId, PROJECT_COLORS } from "@/lib/utils";
import type { SshProject } from "@/types/ssh";

interface ProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingProject: SshProject | null;
  onSave: (project: SshProject) => void;
}

const { Text } = Typography;

export function ProjectDialog({
  open,
  onOpenChange,
  editingProject,
  onSave,
}: ProjectDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState("blue");
  const [exclusiveEnvMode, setExclusiveEnvMode] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      if (editingProject) {
        setName(editingProject.name);
        setDescription(editingProject.description);
        setColor(editingProject.color || "blue");
        setExclusiveEnvMode(editingProject.exclusiveEnvMode ?? true);
      } else {
        setName("");
        setDescription("");
        setColor("blue");
        setExclusiveEnvMode(true);
      }
      setError("");
    }
  }, [open, editingProject]);

  const handleOk = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("请输入项目名称");
      return;
    }
    const now = new Date().toISOString();
    const project: SshProject = editingProject
      ? {
          ...editingProject,
          name: trimmed,
          description: description.trim(),
          color,
          exclusiveEnvMode,
          updatedAt: now,
        }
      : {
          id: createId(),
          name: trimmed,
          description: description.trim(),
          color,
          exclusiveEnvMode,
          environments: [],
          createdAt: now,
          updatedAt: now,
        };
    onSave(project);
    onOpenChange(false);
  };

  return (
    <Modal
      visible={open}
      title={editingProject ? "编辑项目" : "新建项目"}
      onOk={handleOk}
      onCancel={() => onOpenChange(false)}
      okText={editingProject ? "保存修改" : "创建项目"}
      cancelText="取消"
      width={460}
      centered
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {error && (
          <Banner
            type="danger"
            fullMode={false}
            closeIcon={null}
            description={error}
          />
        )}

        <div>
          <Text strong size="small" style={{ display: "block", marginBottom: 6 }}>
            项目名称 *
          </Text>
          <Input
            placeholder="例如：订单中心 / 核心交易 / 大数据平台"
            value={name}
            onChange={(val) => {
              setName(val);
              setError("");
            }}
            onEnterPress={handleOk}
            autoFocus
          />
        </div>

        <div>
          <Text strong size="small" style={{ display: "block", marginBottom: 6 }}>
            备注说明
          </Text>
          <TextArea
            placeholder="可选：说明该项目包含的服务或注意事项"
            value={description}
            onChange={(val) => setDescription(val)}
            rows={2}
            autosize={{ minRows: 2, maxRows: 4 }}
          />
        </div>

        <div>
          <Text strong size="small" style={{ display: "block", marginBottom: 8 }}>
            项目标识色
          </Text>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {Object.entries(PROJECT_COLORS).map(([key, cfg]) => (
              <button
                key={key}
                type="button"
                title={cfg.label}
                onClick={() => setColor(key)}
                className={`color-swatch-btn ${color === key ? "active" : ""}`}
              >
                <span
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: "50%",
                    backgroundColor: cfg.hex,
                    display: "inline-block",
                  }}
                />
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            padding: 12,
            borderRadius: 8,
            background: "var(--semi-color-fill-0)",
            border: "1px solid var(--semi-color-border)",
          }}
        >
          <div>
            <Text strong size="small" style={{ display: "block", marginBottom: 4 }}>
              同项目环境互斥切换（推荐）
            </Text>
            <Text type="tertiary" size="small" style={{ lineHeight: "18px" }}>
              开启后，启动或切换至该项目的新环境时，会自动停止当前运行的其他环境，适合多环境共用同一组本地端口（如 13306 / 16379）。
            </Text>
          </div>
          <Switch
            checked={exclusiveEnvMode}
            onChange={(checked) => setExclusiveEnvMode(checked)}
            size="small"
            style={{ marginTop: 2 }}
          />
        </div>
      </div>
    </Modal>
  );
}
