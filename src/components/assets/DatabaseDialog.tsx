import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FolderOpen,
  PlugZap,
  XCircle,
} from "lucide-react";
import {
  Button,
  Checkbox,
  FieldLabel,
  Input,
  ModalDialog,
  Select,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/primitives";
import { DB_ENGINE_LIST, DB_ENGINE_MAP } from "@/lib/db-presets";
import { pickLocalFile, testDbConnection } from "@/lib/tauri";
import { cn, createId } from "@/lib/utils";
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
      setError("请输入连接名称");
      return;
    }
    if (engine.isFileBased) {
      if (!draft.filePath.trim()) {
        setError("请填写 SQLite 文件路径");
        return;
      }
    } else if (!draft.host.trim() || !draft.port) {
      setError("请填写主机地址与有效端口");
      return;
    }
    if (draft.sshTunnel.enabled) {
      if (draft.sshTunnel.mode === "machine" && !draft.sshTunnel.machineId) {
        setError("请选择要复用的 SSH 机器");
        return;
      }
      if (draft.sshTunnel.mode === "custom" && !draft.sshTunnel.host.trim()) {
        setError("请填写 SSH 隧道主机地址");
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
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editingDb ? `编辑 ${editingDb.name}` : "新建数据库连接"}
      maxWidth="max-w-xl"
      footer={
        <div className="w-full flex items-center justify-between gap-2">
          <Button variant="secondary" loading={testing} onClick={handleTest}>
            <PlugZap className="w-3.5 h-3.5" />
            测连
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button variant="primary" onClick={handleSubmit}>
              {editingDb ? "保存" : "创建"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="px-3 py-2 rounded-lg bg-[var(--danger-soft)] text-xs text-[var(--danger)]">
            {error}
          </div>
        )}

        {testResult && (
          <div
            className={`px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 ${
              testResult.success
                ? "bg-[var(--success-soft)] text-[var(--success)]"
                : "bg-[var(--danger-soft)] text-[var(--danger)]"
            }`}
          >
            <span className="flex items-center gap-1.5 truncate font-medium">
              {testResult.success ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              {testResult.message}
            </span>
            <span className="font-mono shrink-0">{testResult.latencyMs}ms</span>
          </div>
        )}

        {/* Engine + Name Row */}
        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-5">
            <FieldLabel required>数据库类型</FieldLabel>
            <Select
              value={draft.dbType}
              onValueChange={(v) => handleEngineChange(v as DatabaseType)}
              options={DB_ENGINE_LIST.map((item) => ({
                value: item.type,
                label: item.label,
              }))}
            />
          </div>
          <div className="col-span-7">
            <FieldLabel required>连接名称</FieldLabel>
            <Input
              value={draft.name}
              onChange={(e) => {
                setDraft((p) => ({ ...p, name: e.target.value }));
                setError("");
              }}
              placeholder={`例如：订单中心 ${engine.label}`}
              autoFocus
            />
          </div>
        </div>

        <Tabs defaultValue="general" className="space-y-3.5">
          <div className="border-b border-[var(--border)]">
            <TabsList>
              <TabsTrigger value="general">
                <Database className="w-3.5 h-3.5" style={{ color: engine.color }} />
                常规
              </TabsTrigger>
              {!engine.isFileBased && (
                <TabsTrigger value="ssh">
                  SSH 隧道{draft.sshTunnel.enabled ? " ●" : ""}
                </TabsTrigger>
              )}
              {engine.supportsSsl && (
                <TabsTrigger value="ssl">
                  SSL{draft.ssl.enabled ? " ●" : ""}
                </TabsTrigger>
              )}
              <TabsTrigger value="advanced">高级</TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="general" className="space-y-3.5 outline-none">
            {engine.isFileBased ? (
              <div>
                <FieldLabel required>数据库文件</FieldLabel>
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
                      const path = await pickLocalFile("选择 SQLite 文件");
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
                    <FieldLabel required>主机</FieldLabel>
                    <Input
                      value={draft.host}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, host: e.target.value }))
                      }
                      className="font-mono"
                    />
                  </div>
                  <div className="col-span-2">
                    <FieldLabel required>端口</FieldLabel>
                    <Input
                      type="number"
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
                    <FieldLabel>{engine.dbFieldLabel}</FieldLabel>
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

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <FieldLabel>用户名</FieldLabel>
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
                    <FieldLabel>密码</FieldLabel>
                    <div className="relative">
                      <Input
                        type={showPwd ? "text" : "password"}
                        value={draft.password}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, password: e.target.value }))
                        }
                        placeholder="可选"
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
          </TabsContent>

          {!engine.isFileBased && (
            <TabsContent value="ssh" className="space-y-3 outline-none">
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                <span className="text-xs font-medium">启用 SSH 隧道</span>
                <Switch
                  size="xs"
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
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                    {(
                      [
                        { mode: "machine", label: "复用已有 SSH 机器" },
                        { mode: "custom", label: "自定义跳板机" },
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
                        className={cn(
                          "py-1.5 rounded-md text-xs cursor-pointer transition-colors",
                          draft.sshTunnel.mode === opt.mode
                            ? "bg-[var(--bg-card)] text-[var(--text-primary)] font-medium shadow-xs"
                            : "text-[var(--text-muted)]",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {draft.sshTunnel.mode === "machine" ? (
                    <div>
                      <FieldLabel required>选择 SSH 机器</FieldLabel>
                      <Select
                        value={draft.sshTunnel.machineId}
                        onValueChange={(v) =>
                          setDraft((p) => ({
                            ...p,
                            sshTunnel: { ...p.sshTunnel, machineId: v },
                          }))
                        }
                        placeholder="选择一台 SSH 机器..."
                        options={machines.map((m) => ({
                          value: m.id,
                          label: `${m.name} (${m.connection.host})`,
                        }))}
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-12 gap-2.5">
                      <div className="col-span-6">
                        <FieldLabel required>SSH 主机</FieldLabel>
                        <Input
                          value={draft.sshTunnel.host}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              sshTunnel: { ...p.sshTunnel, host: e.target.value },
                            }))
                          }
                          className="font-mono"
                        />
                      </div>
                      <div className="col-span-2">
                        <FieldLabel>端口</FieldLabel>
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
                        <FieldLabel>用户名</FieldLabel>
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
                        <FieldLabel>私钥</FieldLabel>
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

          {engine.supportsSsl && (
            <TabsContent value="ssl" className="space-y-3 outline-none">
              <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                <span className="text-xs font-medium">启用 SSL / TLS</span>
                <Switch
                  size="xs"
                  checked={draft.ssl.enabled}
                  onCheckedChange={(v) =>
                    setDraft((p) => ({ ...p, ssl: { ...p.ssl, enabled: v } }))
                  }
                />
              </div>
              {draft.ssl.enabled && (
                <div className="space-y-2.5">
                  <div>
                    <FieldLabel>模式</FieldLabel>
                    <Select
                      value={draft.ssl.mode}
                      onValueChange={(v) =>
                        setDraft((p) => ({ ...p, ssl: { ...p.ssl, mode: v } }))
                      }
                      options={[
                        { value: "prefer", label: "prefer" },
                        { value: "require", label: "require" },
                        { value: "verify-ca", label: "verify-ca" },
                        { value: "verify-full", label: "verify-full" },
                      ]}
                    />
                  </div>
                  {(
                    [
                      { key: "caCert", label: "CA 证书" },
                      { key: "clientCert", label: "客户端证书" },
                      { key: "clientKey", label: "客户端私钥" },
                    ] as const
                  ).map((f) => (
                    <div key={f.key}>
                      <FieldLabel>{f.label}</FieldLabel>
                      <div className="flex gap-1.5">
                        <Input
                          value={draft.ssl[f.key]}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              ssl: { ...p.ssl, [f.key]: e.target.value },
                            }))
                          }
                          placeholder="可选"
                          className="font-mono flex-1"
                        />
                        <Button
                          variant="secondary"
                          size="icon"
                          onClick={async () => {
                            const path = await pickLocalFile(`选择${f.label}`);
                            if (path) {
                              setDraft((p) => ({
                                ...p,
                                ssl: { ...p.ssl, [f.key]: path },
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

          <TabsContent value="advanced" className="space-y-3 outline-none">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <FieldLabel>超时 (秒)</FieldLabel>
                <Input
                  type="number"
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
              <div className="flex items-center justify-between px-3 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)] mt-5 h-8">
                <span className="text-xs">只读标识</span>
                <Switch
                  size="xs"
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
              {(draft.dbType === "mysql" ||
                draft.dbType === "mariadb" ||
                draft.dbType === "polardb") && (
                <div>
                  <FieldLabel>Charset</FieldLabel>
                  <Input
                    value={draft.advanced.charset}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: { ...p.advanced, charset: e.target.value },
                      }))
                    }
                    className="font-mono"
                  />
                </div>
              )}
              {draft.dbType === "postgresql" && (
                <div>
                  <FieldLabel>Schema</FieldLabel>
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
                <div>
                  <FieldLabel>Auth Source</FieldLabel>
                  <Input
                    value={draft.advanced.authSource}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: { ...p.advanced, authSource: e.target.value },
                      }))
                    }
                    placeholder="admin"
                    className="font-mono"
                  />
                </div>
              )}
              {draft.dbType === "oceanbase" && (
                <div>
                  <FieldLabel>租户 (Tenant)</FieldLabel>
                  <Input
                    value={draft.advanced.tenant}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        advanced: { ...p.advanced, tenant: e.target.value },
                      }))
                    }
                    className="font-mono"
                  />
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </ModalDialog>
  );
}
