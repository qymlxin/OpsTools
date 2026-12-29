import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FolderOpen,
  PlugZap,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  Button,
  Checkbox,
  Input,
  Select,
  SlideSheet,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import {
  buildDatabaseUri,
  DB_ENGINE_LIST,
  DB_ENGINE_MAP,
} from "@/lib/db-presets";
import { pickLocalFile, testDbConnection } from "@/lib/tauri";
import { createId } from "@/lib/utils";
import type {
  DatabaseAsset,
  DatabaseType,
  DbSshTunnelMode,
  DbTestResult,
  SshMachine,
  Tag,
} from "@/types/assets";

interface DatabaseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingDb: DatabaseAsset | null;
  defaultTagIds?: string[];
  tags: Tag[];
  machines: SshMachine[];
  onSave: (db: DatabaseAsset) => void;
}

function createEmptyDb(defaultTagIds: string[] = []): DatabaseAsset {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: "",
    dbType: "mysql",
    description: "",
    tagIds: [...defaultTagIds],
    host: "127.0.0.1",
    port: 3306,
    database: "",
    filePath: "",
    username: "root",
    password: "",
    sshTunnel: {
      enabled: false,
      mode: "machine",
      machineId: "",
      host: "",
      port: 22,
      username: "",
      identityFile: "",
    },
    ssl: {
      enabled: false,
      mode: "prefer",
      caCert: "",
      clientCert: "",
      clientKey: "",
    },
    advanced: {
      connectTimeoutSecs: 10,
      readOnly: false,
      charset: "utf8mb4",
      schema: "",
      authSource: "admin",
      replicaSet: "",
      serviceName: "",
      tenant: "",
      extraParams: {},
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function DatabaseDialog({
  open,
  onOpenChange,
  editingDb,
  defaultTagIds = [],
  tags,
  machines,
  onSave,
}: DatabaseDialogProps) {
  const [draft, setDraft] = useState<DatabaseAsset>(() =>
    createEmptyDb(defaultTagIds),
  );
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<DbTestResult | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(
        editingDb ? structuredClone(editingDb) : createEmptyDb(defaultTagIds),
      );
      setShowPwd(false);
      setError("");
      setTestResult(null);
    }
  }, [open, editingDb, defaultTagIds]);

  const engine = DB_ENGINE_MAP[draft.dbType];

  const handleEngineChange = (nextType: DatabaseType) => {
    const prevMeta = DB_ENGINE_MAP[draft.dbType];
    const nextMeta = DB_ENGINE_MAP[nextType];
    setDraft((prev) => ({
      ...prev,
      dbType: nextType,
      port:
        prev.port === prevMeta.defaultPort || prev.port === 0
          ? nextMeta.defaultPort
          : prev.port,
      username:
        prev.username === prevMeta.defaultUser
          ? nextMeta.defaultUser
          : prev.username,
    }));
    setTestResult(null);
  };

  const toggleTag = (tagId: string) => {
    setDraft((prev) => ({
      ...prev,
      tagIds: prev.tagIds.includes(tagId)
        ? prev.tagIds.filter((id) => id !== tagId)
        : [...prev.tagIds, tagId],
    }));
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testDbConnection(draft);
      setTestResult(res);
    } catch (e) {
      setTestResult({
        success: false,
        latencyMs: 0,
        serverInfo: null,
        message: String(e),
        viaSshTunnel: draft.sshTunnel.enabled,
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = () => {
    if (!draft.name.trim()) {
      setError("请填写数据库连接名称");
      return;
    }
    if (engine.isFileBased) {
      if (!draft.filePath.trim()) {
        setError("请选择或填写 SQLite 数据库文件路径");
        return;
      }
    } else {
      if (!draft.host.trim()) {
        setError("请填写数据库主机地址");
        return;
      }
      if (!draft.port || draft.port < 1 || draft.port > 65535) {
        setError("端口号必须在 1~65535 之间");
        return;
      }
    }
    if (draft.sshTunnel.enabled) {
      if (draft.sshTunnel.mode === "machine" && !draft.sshTunnel.machineId) {
        setError("请选择要复用的 SSH 跳板机资产");
        return;
      }
      if (draft.sshTunnel.mode === "custom" && !draft.sshTunnel.host.trim()) {
        setError("请填写自定义 SSH 隧道主机地址");
        return;
      }
    }

    onSave({
      ...draft,
      name: draft.name.trim(),
      description: draft.description.trim(),
      updatedAt: new Date().toISOString(),
    });
    onOpenChange(false);
  };

  return (
    <SlideSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editingDb ? `编辑数据库连接 · ${editingDb.name}` : "新建数据库连接资产"}
      description="支持 Navicat 常见 11 种主流数据库，支持常规 / SSH 隧道（可复用已有 SSH 资产）/ SSL / 高级参数"
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <Button variant="secondary" loading={testing} onClick={handleTest}>
            <PlugZap className="w-3.5 h-3.5" />
            测试连接
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={handleSubmit}>
              {editingDb ? "保存修改" : "创建数据库连接"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="px-3 py-2 rounded-lg bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {testResult && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
              testResult.success
                ? "bg-[var(--success-soft)] border-[var(--success)]/40 text-[var(--success)]"
                : "bg-[var(--danger-soft)] border-[var(--danger)]/40 text-[var(--danger)]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate font-medium">{testResult.message}</span>
            </div>
            <span className="font-mono shrink-0">{testResult.latencyMs} ms</span>
          </div>
        )}

        {/* Engine Selector Grid */}
        <div>
          <label className="block text-xs font-semibold text-[var(--text-primary)] mb-2">
            选择数据库类型（{DB_ENGINE_LIST.length} 种常见引擎）
          </label>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
            {DB_ENGINE_LIST.map((item) => {
              const active = draft.dbType === item.type;
              return (
                <button
                  key={item.type}
                  type="button"
                  onClick={() => handleEngineChange(item.type)}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--accent-soft)] border-[var(--accent)] text-[var(--text-primary)] font-semibold"
                      : "bg-[var(--bg-app)] border-[var(--border)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                  }`}
                >
                  <Database
                    className="w-3.5 h-3.5 shrink-0"
                    style={{ color: item.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs truncate">{item.label}</div>
                    <div className="text-[10px] font-mono text-[var(--text-muted)]">
                      {item.isFileBased ? "File" : `:${item.defaultPort}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Navicat-style Configuration Tabs */}
        <Tabs defaultValue="general" className="space-y-3">
          <TabsList>
            <TabsTrigger value="general">常规 (General)</TabsTrigger>
            {!engine.isFileBased && (
              <TabsTrigger value="ssh">
                SSH 隧道{draft.sshTunnel.enabled ? " ●" : ""}
              </TabsTrigger>
            )}
            {engine.supportsSsl && (
              <TabsTrigger value="ssl">
                SSL / TLS{draft.ssl.enabled ? " ●" : ""}
              </TabsTrigger>
            )}
            <TabsTrigger value="advanced">高级 (Advanced)</TabsTrigger>
          </TabsList>

          {/* Tab 1: General */}
          <TabsContent value="general" className="space-y-3.5 outline-none">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  连接名称 *
                </label>
                <Input
                  value={draft.name}
                  onChange={(e) => {
                    setDraft((p) => ({ ...p, name: e.target.value }));
                    setError("");
                  }}
                  placeholder={`例如：订单中心 ${engine.label} (DEV)`}
                />
              </div>
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  备注说明
                </label>
                <Input
                  value={draft.description}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, description: e.target.value }))
                  }
                  placeholder="用途或权限说明"
                />
              </div>
            </div>

            {engine.isFileBased ? (
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  SQLite 数据库文件路径 *
                </label>
                <div className="flex gap-1.5">
                  <Input
                    value={draft.filePath}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, filePath: e.target.value }))
                    }
                    placeholder="~/data/app.sqlite"
                    className="font-mono flex-1"
                  />
                  <Button
                    variant="secondary"
                    size="icon"
                    onClick={async () => {
                      const path = await pickLocalFile("选择 SQLite 数据库文件");
                      if (path) setDraft((p) => ({ ...p, filePath: path }));
                    }}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-12 gap-2.5">
                  <div className="col-span-6">
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      主机地址 (Host) *
                    </label>
                    <Input
                      value={draft.host}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, host: e.target.value }))
                      }
                      placeholder="127.0.0.1 / db.internal"
                      className="font-mono"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      端口 *
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={65535}
                      value={draft.port}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          port: Number(e.target.value) || engine.defaultPort,
                        }))
                      }
                      className="font-mono"
                    />
                  </div>
                  <div className="col-span-4">
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      {engine.dbFieldLabel}
                    </label>
                    <Input
                      value={draft.database}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, database: e.target.value }))
                      }
                      placeholder={engine.dbFieldPlaceholder}
                      className="font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      用户名
                    </label>
                    <Input
                      value={draft.username}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, username: e.target.value }))
                      }
                      placeholder={engine.defaultUser || "可选"}
                      className="font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      密码（导出配置时支持自动脱敏）
                    </label>
                    <div className="relative">
                      <Input
                        type={showPwd ? "text" : "password"}
                        value={draft.password}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, password: e.target.value }))
                        }
                        placeholder="留空表示无密码"
                        className="font-mono pr-8"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPwd((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        {showPwd ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* Multi-TAG picker */}
            <div>
              <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1.5">
                归属 TAG（可多选，与 SSH 机器共用同一套目录标签体系）
              </label>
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
                          : "bg-[var(--bg-app)] border-[var(--border)] text-[var(--text-secondary)]"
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

            <div className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]">
              <div className="text-[11px] text-[var(--text-muted)] mb-1">
                连接串预览（已隐藏密码）
              </div>
              <div className="font-mono text-[11.5px] text-[var(--text-secondary)] break-all select-text">
                {buildDatabaseUri(draft, false)}
              </div>
            </div>
          </TabsContent>

          {/* Tab 2: SSH Tunnel */}
          {!engine.isFileBased && (
            <TabsContent value="ssh" className="space-y-3.5 outline-none">
              <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    使用 SSH 隧道连接数据库
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    可直接复用资产库中的 SSH 跳板机，测试连接时会自动建立临时隧道
                  </div>
                </div>
                <Switch
                  checked={draft.sshTunnel.enabled}
                  onCheckedChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      sshTunnel: { ...p.sshTunnel, enabled: v },
                    }))
                  }
                />
              </div>

              {draft.sshTunnel.enabled && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { mode: "machine", label: "复用已有 SSH 机器资产（推荐）" },
                        { mode: "custom", label: "自定义跳板机参数" },
                      ] as Array<{ mode: DbSshTunnelMode; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            sshTunnel: { ...p.sshTunnel, mode: opt.mode },
                          }))
                        }
                        className={`p-2.5 rounded-lg border text-xs text-left cursor-pointer ${
                          draft.sshTunnel.mode === opt.mode
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] font-medium"
                            : "border-[var(--border)] bg-[var(--bg-app)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {draft.sshTunnel.mode === "machine" ? (
                    <div>
                      <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                        选择 SSH 机器资产 *
                      </label>
                      <Select
                        value={draft.sshTunnel.machineId}
                        onValueChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            sshTunnel: { ...p.sshTunnel, machineId: v },
                          }))
                        }
                        placeholder="选择一台已维护的 SSH 机器..."
                        options={machines.map((m) => ({
                          value: m.id,
                          label: `${m.name} (${m.connection.host})`,
                        }))}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-12 gap-2.5">
                      <div className="col-span-6">
                        <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                          SSH 主机 *
                        </label>
                        <Input
                          value={draft.sshTunnel.host}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              sshTunnel: { ...p.sshTunnel, host: e.target.value },
                            }))
                          }
                          placeholder="bastion.example.com"
                          className="font-mono"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                          端口
                        </label>
                        <Input
                          type="number"
                          value={draft.sshTunnel.port}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              sshTunnel: {
                                ...p.sshTunnel,
                                port: Number(e.target.value) || 22,
                              },
                            }))
                          }
                          className="font-mono"
                        />
                      </div>
                      <div className="col-span-4">
                        <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                          用户名
                        </label>
                        <Input
                          value={draft.sshTunnel.username}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              sshTunnel: {
                                ...p.sshTunnel,
                                username: e.target.value,
                              },
                            }))
                          }
                          className="font-mono"
                        />
                      </div>
                      <div className="col-span-12">
                        <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                          私钥路径
                        </label>
                        <div className="flex gap-1.5">
                          <Input
                            value={draft.sshTunnel.identityFile}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                sshTunnel: {
                                  ...p.sshTunnel,
                                  identityFile: e.target.value,
                                },
                              }))
                            }
                            placeholder="~/.ssh/id_ed25519"
                            className="font-mono flex-1"
                          />
                          <Button
                            variant="secondary"
                            size="icon"
                            onClick={async () => {
                              const path = await pickLocalFile("选择 SSH 私钥");
                              if (path) {
                                setDraft((p) => ({
                                  ...p,
                                  sshTunnel: {
                                    ...p.sshTunnel,
                                    identityFile: path,
                                  },
                                }));
                              }
                            }}
                          >
                            <FolderOpen className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </TabsContent>
          )}

          {/* Tab 3: SSL / TLS */}
          {engine.supportsSsl && (
            <TabsContent value="ssl" className="space-y-3.5 outline-none">
              <div className="flex items-center justify-between p-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
                  <div>
                    <div className="text-xs font-medium text-[var(--text-primary)]">
                      启用 SSL / TLS 加密连接
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      证书路径会自动转换为 ~/... 便携格式
                    </div>
                  </div>
                </div>
                <Switch
                  checked={draft.ssl.enabled}
                  onCheckedChange={(v) =>
                    setDraft((p) => ({ ...p, ssl: { ...p.ssl, enabled: v } }))
                  }
                />
              </div>

              {draft.ssl.enabled && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      SSL 模式
                    </label>
                    <Select
                      value={draft.ssl.mode}
                      onValueChange={(v) =>
                        setDraft((p) => ({ ...p, ssl: { ...p.ssl, mode: v } }))
                      }
                      options={[
                        { value: "prefer", label: "prefer（优先加密）" },
                        { value: "require", label: "require（强制加密）" },
                        { value: "verify-ca", label: "verify-ca（校验证书链）" },
                        { value: "verify-full", label: "verify-full（校验链 + 主机名）" },
                      ]}
                    />
                  </div>

                  {(
                    [
                      { key: "caCert", label: "CA 根证书 (ca.pem)" },
                      { key: "clientCert", label: "客户端证书 (client-cert.pem)" },
                      { key: "clientKey", label: "客户端私钥 (client-key.pem)" },
                    ] as const
                  ).map((field) => (
                    <div key={field.key}>
                      <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                        {field.label}
                      </label>
                      <div className="flex gap-1.5">
                        <Input
                          value={draft.ssl[field.key]}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              ssl: { ...p.ssl, [field.key]: e.target.value },
                            }))
                          }
                          placeholder="可选，点击右侧选择文件"
                          className="font-mono flex-1"
                        />
                        <Button
                          variant="secondary"
                          size="icon"
                          onClick={async () => {
                            const path = await pickLocalFile(`选择${field.label}`);
                            if (path) {
                              setDraft((p) => ({
                                ...p,
                                ssl: { ...p.ssl, [field.key]: path },
                              }));
                            }
                          }}
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          )}

          {/* Tab 4: Advanced */}
          <TabsContent value="advanced" className="space-y-3.5 outline-none">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                  连接超时 (秒)
                </label>
                <Input
                  type="number"
                  min={2}
                  max={60}
                  value={draft.advanced.connectTimeoutSecs}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      advanced: {
                        ...p.advanced,
                        connectTimeoutSecs: Number(e.target.value) || 10,
                      },
                    }))
                  }
                  className="font-mono"
                />
              </div>
              <div className="flex items-center justify-between px-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                <span className="text-xs text-[var(--text-primary)]">
                  只读标识（防误操作提醒）
                </span>
                <Switch
                  checked={draft.advanced.readOnly}
                  onCheckedChange={(v) =>
                    setDraft((p) => ({
                      ...p,
                      advanced: { ...p.advanced, readOnly: v },
                    }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {(draft.dbType === "mysql" ||
                draft.dbType === "mariadb" ||
                draft.dbType === "polardb") && (
                <div>
                  <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                    字符集 (Charset)
                  </label>
                  <Input
                    value={draft.advanced.charset}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: { ...p.advanced, charset: e.target.value },
                      }))
                    }
                    placeholder="utf8mb4"
                    className="font-mono"
                  />
                </div>
              )}

              {draft.dbType === "postgresql" && (
                <div>
                  <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                    默认 Schema
                  </label>
                  <Input
                    value={draft.advanced.schema}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: { ...p.advanced, schema: e.target.value },
                      }))
                    }
                    placeholder="public"
                    className="font-mono"
                  />
                </div>
              )}

              {draft.dbType === "mongodb" && (
                <>
                  <div>
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      Auth Source
                    </label>
                    <Input
                      value={draft.advanced.authSource}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          advanced: {
                            ...p.advanced,
                            authSource: e.target.value,
                          },
                        }))
                      }
                      placeholder="admin"
                      className="font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                      Replica Set
                    </label>
                    <Input
                      value={draft.advanced.replicaSet}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          advanced: {
                            ...p.advanced,
                            replicaSet: e.target.value,
                          },
                        }))
                      }
                      placeholder="rs0（可选）"
                      className="font-mono"
                    />
                  </div>
                </>
              )}

              {draft.dbType === "oracle" && (
                <div>
                  <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                    Service Name / SID
                  </label>
                  <Input
                    value={draft.advanced.serviceName}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: {
                          ...p.advanced,
                          serviceName: e.target.value,
                        },
                      }))
                    }
                    placeholder="ORCL"
                    className="font-mono"
                  />
                </div>
              )}

              {draft.dbType === "oceanbase" && (
                <div>
                  <label className="block text-[11.5px] text-[var(--text-secondary)] mb-1">
                    租户名 (Tenant)
                  </label>
                  <Input
                    value={draft.advanced.tenant}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: { ...p.advanced, tenant: e.target.value },
                      }))
                    }
                    placeholder="sys / biz_tenant"
                    className="font-mono"
                  />
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </SlideSheet>
  );
}
