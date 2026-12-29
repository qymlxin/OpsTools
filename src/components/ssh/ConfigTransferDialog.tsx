import { useEffect, useState } from "react";
import {
  Banner,
  Button,
  Modal,
  Radio,
  RadioGroup,
  Space,
  TabPane,
  Tabs,
  Tag,
  TextArea,
  Typography,
} from "@douyinfe/semi-ui-19";
import {
  IconCopy,
  IconDownload,
  IconFolderOpen,
  IconTick,
  IconUpload,
} from "@douyinfe/semi-icons";
import {
  exportConfigWithDialog,
  getConfigInfo,
  getExportJson,
  importConfigFromJson,
  importConfigWithDialog,
  isTauriRuntime,
  revealConfigFile,
} from "@/lib/tauri";
import { formatBytes } from "@/lib/utils";
import type { AppConfig, ConfigMetadata, ImportSummary } from "@/types/ssh";

interface ConfigTransferDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfigImported: (config: AppConfig, summary: ImportSummary) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const { Text } = Typography;

export function ConfigTransferDialog({
  open,
  onOpenChange,
  onConfigImported,
  onNotify,
}: ConfigTransferDialogProps) {
  const [meta, setMeta] = useState<ConfigMetadata | null>(null);
  const [exportJson, setExportJson] = useState("");
  const [importJson, setImportJson] = useState("");
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const refreshInfo = async () => {
    try {
      const [info, json] = await Promise.all([
        getConfigInfo(),
        getExportJson(),
      ]);
      setMeta(info);
      setExportJson(json);
    } catch (e) {
      onNotify(`加载配置信息失败: ${String(e)}`, true);
    }
  };

  useEffect(() => {
    if (open) {
      refreshInfo();
      setImportJson("");
      setCopied(false);
    }
  }, [open]);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(exportJson);
    setCopied(true);
    onNotify("已复制完整配置 JSON 到剪贴板");
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExportFile = async () => {
    setBusy(true);
    try {
      const path = await exportConfigWithDialog();
      if (path) {
        onNotify(`配置已导出至 ${path}`);
      }
    } catch (e) {
      onNotify(`导出失败: ${String(e)}`, true);
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async () => {
    setBusy(true);
    try {
      const result = await importConfigWithDialog(importMode);
      if (result) {
        onConfigImported(result.config, result.summary);
        await refreshInfo();
        onOpenChange(false);
      }
    } catch (e) {
      onNotify(`导入失败: ${String(e)}`, true);
    } finally {
      setBusy(false);
    }
  };

  const handleImportPasted = async () => {
    if (!importJson.trim()) {
      onNotify("请先粘贴配置 JSON 内容", true);
      return;
    }
    setBusy(true);
    try {
      const result = await importConfigFromJson(importJson, importMode);
      onConfigImported(result.config, result.summary);
      await refreshInfo();
      onOpenChange(false);
    } catch (e) {
      onNotify(`导入失败: ${String(e)}`, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={open}
      onCancel={() => onOpenChange(false)}
      title="配置文件管理与电脑迁移"
      footer={null}
      width={680}
      centered
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Banner
          type="info"
          fullMode={false}
          closeIcon={null}
          description="所有项目、环境与隧道均以标准 JSON 持久化；私钥路径自动转换为 ~/... 便携写法，换新电脑导入即用。"
        />

        {meta && (
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              border: "1px solid var(--semi-color-border)",
              background: "var(--semi-color-fill-0)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <Space spacing={6}>
                <Text strong size="small">
                  本地配置文件
                </Text>
                <Tag size="small" color="blue">
                  v{meta.schemaVersion}
                </Tag>
                <Tag size="small" color="grey">
                  {formatBytes(meta.sizeBytes)}
                </Tag>
              </Space>
              <Space spacing={6}>
                <Button
                  size="small"
                  icon={<IconCopy />}
                  onClick={() => {
                    navigator.clipboard.writeText(meta.path);
                    onNotify("已复制配置文件路径");
                  }}
                >
                  复制路径
                </Button>
                {isTauriRuntime() && (
                  <Button
                    size="small"
                    icon={<IconFolderOpen />}
                    onClick={() => revealConfigFile()}
                  >
                    在访达中显示
                  </Button>
                )}
              </Space>
            </div>
            <div
              className="font-mono select-text"
              style={{
                fontSize: 11.5,
                padding: "6px 10px",
                borderRadius: 6,
                background: "var(--semi-color-bg-2)",
                border: "1px solid var(--semi-color-border)",
                color: "var(--semi-color-text-2)",
                wordBreak: "break-all",
              }}
            >
              {meta.path}
            </div>
          </div>
        )}

        <Tabs type="button" defaultActiveKey="export">
          <TabPane tab="导出备份" itemKey="export">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 10,
                paddingTop: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <Text type="tertiary" size="small">
                  导出为单个 JSON 文件，可直接放进 Git / iCloud / dotfiles 同步（不含明文密码）。
                </Text>
                <Space spacing={8}>
                  <Button
                    size="small"
                    icon={copied ? <IconTick /> : <IconCopy />}
                    onClick={handleCopyJson}
                  >
                    {copied ? "已复制" : "复制 JSON"}
                  </Button>
                  <Button
                    size="small"
                    theme="solid"
                    type="primary"
                    icon={<IconDownload />}
                    loading={busy}
                    onClick={handleExportFile}
                  >
                    导出 .json 文件
                  </Button>
                </Space>
              </div>
              <pre
                className="cmd-preview-box select-text"
                style={{ maxHeight: 280, overflow: "auto" }}
              >
                {exportJson}
              </pre>
            </div>
          </TabPane>

          <TabPane tab="导入还原" itemKey="import">
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                paddingTop: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                  padding: 12,
                  borderRadius: 8,
                  border: "1px solid var(--semi-color-border)",
                  background: "var(--semi-color-fill-0)",
                }}
              >
                <div>
                  <Text strong size="small" style={{ display: "block", marginBottom: 2 }}>
                    导入策略
                  </Text>
                  <Text type="tertiary" size="small">
                    {importMode === "merge"
                      ? "按项目/环境名称合并，保留当前已有不冲突的配置。"
                      : "清空现有 SSH 配置并完全替换为导入文件，适合新电脑还原。"}
                  </Text>
                </div>
                <RadioGroup
                  type="button"
                  buttonSize="small"
                  value={importMode}
                  onChange={(e) =>
                    setImportMode(e.target.value as "merge" | "replace")
                  }
                >
                  <Radio value="merge">合并导入</Radio>
                  <Radio value="replace">覆盖还原</Radio>
                </RadioGroup>
              </div>

              {isTauriRuntime() && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: 14,
                    borderRadius: 8,
                    border: "1px dashed var(--semi-color-border)",
                  }}
                >
                  <div>
                    <Text strong size="small" style={{ display: "block" }}>
                      从本地 .json 文件导入
                    </Text>
                    <Text type="tertiary" size="small">
                      选择之前导出的 ops-tools-config-*.json
                    </Text>
                  </div>
                  <Button
                    theme="solid"
                    type="primary"
                    size="small"
                    icon={<IconUpload />}
                    loading={busy}
                    onClick={handleImportFile}
                  >
                    选择文件导入
                  </Button>
                </div>
              )}

              <div>
                <Text strong size="small" style={{ display: "block", marginBottom: 6 }}>
                  或直接粘贴配置 JSON
                </Text>
                <TextArea
                  value={importJson}
                  onChange={(val) => setImportJson(val)}
                  placeholder='粘贴 { "schemaVersion": 1, "ssh": { "projects": [...] } }'
                  rows={6}
                  style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}
                />
                <div
                  style={{
                    display: "flex",
                    justifyContent: "flex-end",
                    marginTop: 8,
                  }}
                >
                  <Button
                    size="small"
                    theme="solid"
                    icon={<IconUpload />}
                    disabled={!importJson.trim()}
                    loading={busy}
                    onClick={handleImportPasted}
                  >
                    应用粘贴的配置
                  </Button>
                </div>
              </div>
            </div>
          </TabPane>
        </Tabs>
      </div>
    </Modal>
  );
}
