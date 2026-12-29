import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Download, FolderOpen, Upload } from "lucide-react";
import {
  Badge,
  Button,
  ModalDialog,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TextArea,
} from "@/components/ui/primitives";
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
import type { AppConfig, ConfigMetadata, ImportSummary } from "@/types/assets";

interface ConfigTransferDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfigImported: (config: AppConfig, summary: ImportSummary) => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function ConfigTransferDialog({
  open,
  onOpenChange,
  onConfigImported,
  onNotify,
}: ConfigTransferDialogProps) {
  const [meta, setMeta] = useState<ConfigMetadata | null>(null);
  const [exportJson, setExportJson] = useState("");
  const [maskSecrets, setMaskSecrets] = useState(true);
  const [importJson, setImportJson] = useState("");
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const refreshInfo = useCallback(
    async (mask: boolean) => {
      try {
        const [info, json] = await Promise.all([
          getConfigInfo(),
          getExportJson(mask),
        ]);
        setMeta(info);
        setExportJson(json);
      } catch (e) {
        onNotify(`加载配置信息失败: ${String(e)}`, "error");
      }
    },
    [onNotify],
  );

  useEffect(() => {
    if (open) {
      refreshInfo(maskSecrets);
      setImportJson("");
      setCopied(false);
    }
  }, [open, maskSecrets, refreshInfo]);

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(exportJson);
    setCopied(true);
    onNotify("已复制配置 JSON 到剪贴板");
    setTimeout(() => setCopied(false), 1800);
  };

  const handleExportFile = async () => {
    setBusy(true);
    try {
      const path = await exportConfigWithDialog(maskSecrets);
      if (path) onNotify(`配置已导出至 ${path}`);
    } catch (e) {
      onNotify(`导出失败: ${String(e)}`, "error");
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
        onOpenChange(false);
      }
    } catch (e) {
      onNotify(`导入失败: ${String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleImportPasted = async () => {
    if (!importJson.trim()) {
      onNotify("请先粘贴配置 JSON 内容", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await importConfigFromJson(importJson, importMode);
      onConfigImported(result.config, result.summary);
      onOpenChange(false);
    } catch (e) {
      onNotify(`导入失败: ${String(e)}`, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title="配置文件管理与电脑迁移"
      description="统一存储 TAG、SSH 机器、数据库连接与项目编排；私钥与证书自动规整为 ~/... 便携路径，兼容导入旧版 v1 配置。"
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {meta && (
          <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold">本地配置文件</span>
                <Badge variant="accent">Schema v{meta.schemaVersion}</Badge>
                <Badge variant="neutral" className="font-mono">
                  {formatBytes(meta.sizeBytes)}
                </Badge>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    navigator.clipboard.writeText(meta.path);
                    onNotify("已复制配置文件路径");
                  }}
                >
                  <Copy className="w-3 h-3" />
                  复制路径
                </Button>
                {isTauriRuntime() && (
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => revealConfigFile()}
                  >
                    <FolderOpen className="w-3 h-3" />
                    在访达中显示
                  </Button>
                )}
              </div>
            </div>
            <div className="px-2.5 py-1.5 rounded bg-[var(--bg-app)] border border-[var(--border)] font-mono text-[11px] text-[var(--text-secondary)] break-all select-text">
              {meta.path}
            </div>
          </div>
        )}

        <Tabs defaultValue="export" className="space-y-3">
          <TabsList>
            <TabsTrigger value="export">导出备份</TabsTrigger>
            <TabsTrigger value="import">导入还原</TabsTrigger>
          </TabsList>

          <TabsContent value="export" className="space-y-3 outline-none">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <Switch
                  size="xs"
                  checked={maskSecrets}
                  onCheckedChange={setMaskSecrets}
                />
                <span>导出时清除数据库密码（推荐，便于 Git / iCloud 同步）</span>
              </label>

              <div className="flex items-center gap-2">
                <Button variant="secondary" size="sm" onClick={handleCopyJson}>
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copied ? "已复制" : "复制 JSON"}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  onClick={handleExportFile}
                >
                  <Download className="w-3.5 h-3.5" />
                  导出 .json 文件
                </Button>
              </div>
            </div>

            <pre className="max-h-64 overflow-auto p-3 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] font-mono text-[11px] text-[var(--text-secondary)] m-0 select-text">
              {exportJson}
            </pre>
          </TabsContent>

          <TabsContent value="import" className="space-y-3 outline-none">
            <div className="p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] flex items-center justify-between gap-3 flex-wrap">
              <div>
                <div className="text-xs font-semibold">导入策略</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {importMode === "merge"
                    ? "按 ID/名称合并，保留当前已有不冲突的资产与项目。"
                    : "清空当前配置并完全替换为导入文件，适合新电脑还原。"}
                </div>
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)] text-xs">
                <button
                  type="button"
                  onClick={() => setImportMode("merge")}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    importMode === "merge"
                      ? "bg-[var(--accent)] text-white font-medium"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  合并导入
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode("replace")}
                  className={`px-2.5 py-1 rounded-md cursor-pointer ${
                    importMode === "replace"
                      ? "bg-[var(--danger)] text-white font-medium"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  覆盖还原
                </button>
              </div>
            </div>

            {isTauriRuntime() && (
              <div className="p-3.5 rounded-lg border border-dashed border-[var(--border)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold">从本地 .json 文件导入</div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    支持 v2 配置及旧版 v1 配置自动升级导入
                  </div>
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  onClick={handleImportFile}
                >
                  <Upload className="w-3.5 h-3.5" />
                  选择文件导入
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-semibold">或直接粘贴配置 JSON</div>
              <TextArea
                rows={5}
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder='粘贴 { "schemaVersion": 2, "tags": [...], "machines": [...], "databases": [...], "projects": [...] }'
                className="font-mono text-[11.5px]"
              />
              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!importJson.trim()}
                  loading={busy}
                  onClick={handleImportPasted}
                >
                  <Upload className="w-3.5 h-3.5" />
                  应用粘贴的配置
                </Button>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </ModalDialog>
  );
}
