import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  CopyPlus,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  MoreHorizontal,
  Pencil,
  PlugZap,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/primitives";
import {
  buildDatabaseCliCommand,
  buildDatabaseUri,
  DB_ENGINE_MAP,
} from "@/lib/db-presets";
import { testDbConnection } from "@/lib/tauri";
import type {
  DatabaseAsset,
  DbTestResult,
  Project,
  SshMachine,
  Tag,
} from "@/types/assets";

interface DatabaseDetailProps {
  database: DatabaseAsset;
  parentGroup: { key: string; title: string; color: string | null } | null;
  tagsMap: Map<string, Tag>;
  machinesMap: Map<string, SshMachine>;
  relatedProjects: Project[];
  onBreadcrumbAll: () => void;
  onBreadcrumbGroup: (groupKey: string) => void;
  onJumpToMachine: (machineId: string) => void;
  onJumpToProject: (projectId: string) => void;
  onEdit: () => void;
  onClone: () => void;
  onDelete: () => void;
  onNotify: (msg: string, kind?: "success" | "error" | "info") => void;
}

export function DatabaseDetail({
  database,
  parentGroup,
  tagsMap,
  machinesMap,
  relatedProjects,
  onBreadcrumbAll,
  onBreadcrumbGroup,
  onJumpToMachine,
  onJumpToProject,
  onEdit,
  onClone,
  onDelete,
  onNotify,
}: DatabaseDetailProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<DbTestResult | null>(null);
  const [showPwdUri, setShowPwdUri] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const engine = DB_ENGINE_MAP[database.dbType];
  const dbTags = database.tagIds
    .map((id) => tagsMap.get(id))
    .filter((t): t is Tag => Boolean(t));
  const jumpMachine =
    database.sshTunnel.enabled && database.sshTunnel.mode === "machine"
      ? machinesMap.get(database.sshTunnel.machineId)
      : null;

  const uri = buildDatabaseUri(database, showPwdUri);
  const cliCmd = buildDatabaseCliCommand(database);

  const handleCopy = async (key: string, text: string, label: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    onNotify(`已复制${label}`);
    setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 1500);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testDbConnection(database);
      setTestResult(res);
      onNotify(
        `${res.message} (${res.latencyMs}ms)`,
        res.success ? "success" : "error",
      );
    } catch (e) {
      setTestResult({
        success: false,
        latencyMs: 0,
        serverInfo: null,
        message: String(e),
        viaSshTunnel: database.sshTunnel.enabled,
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
      <header className="shrink-0 px-5 py-4 bg-[var(--bg-sidebar)] border-b border-[var(--border)] space-y-3">
        <div className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] flex-wrap">
          <button
            type="button"
            onClick={onBreadcrumbAll}
            className="hover:text-[var(--text-primary)] cursor-pointer"
          >
            全部运维资产
          </button>
          {parentGroup && (
            <>
              <span>/</span>
              <button
                type="button"
                onClick={() => onBreadcrumbGroup(parentGroup.key)}
                className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
              >
                {parentGroup.color && (
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: parentGroup.color }}
                  />
                )}
                <span>{parentGroup.title}</span>
              </button>
            </>
          )}
          <span>/</span>
          <span className="text-[var(--text-primary)] font-medium">
            {database.name}
          </span>
          <Badge variant="neutral">{engine.label}</Badge>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <Database
                className="w-4 h-4 shrink-0"
                style={{ color: engine.color }}
              />
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)] m-0">
                {database.name}
              </h2>
              <Badge variant="neutral">{engine.category}</Badge>
              {database.advanced.readOnly && (
                <Badge variant="warning">只读</Badge>
              )}
              {database.sshTunnel.enabled && (
                <Badge variant="accent">经 SSH 隧道</Badge>
              )}
              {database.ssl.enabled && (
                <Badge variant="success">
                  <ShieldCheck className="w-3 h-3" />
                  SSL ({database.ssl.mode})
                </Badge>
              )}
            </div>

            {database.description && (
              <p className="text-xs text-[var(--text-muted)] m-0">
                {database.description}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
              {dbTags.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--bg-app)] border border-[var(--border)] text-[11.5px] text-[var(--text-secondary)]"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: t.color }}
                  />
                  {t.name}
                </span>
              ))}

              {relatedProjects.length > 0 && (
                <div className="inline-flex items-center gap-1.5 ml-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    关联项目：
                  </span>
                  {relatedProjects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onJumpToProject(p.id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--bg-subtle)] hover:bg-[var(--bg-hover)] border border-[var(--border)] text-[11.5px] cursor-pointer"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: p.color }}
                      />
                      {p.name}
                      <ExternalLink className="w-2.5 h-2.5 text-[var(--text-muted)]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button variant="primary" size="sm" loading={testing} onClick={handleTest}>
              <PlugZap className="w-3.5 h-3.5" />
              测试连通性
            </Button>
            <Button variant="secondary" size="sm" onClick={onEdit}>
              <Pencil className="w-3.5 h-3.5" />
              编辑配置
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="secondary" size="icon">
                  <MoreHorizontal className="w-4 h-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onClone}>
                  <CopyPlus className="w-3.5 h-3.5" />
                  克隆连接
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => handleCopy("uri", uri, "连接 URI")}
                >
                  <Copy className="w-3.5 h-3.5" />
                  复制连接 URI
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => handleCopy("cli", cliCmd, " CLI 命令")}
                >
                  <Terminal className="w-3.5 h-3.5" />
                  复制 CLI 命令
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem danger onSelect={onDelete}>
                  <Trash2 className="w-3.5 h-3.5" />
                  删除数据库资产
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {testResult && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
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
              <div>
                <div className="font-semibold">{testResult.message}</div>
                {testResult.serverInfo && (
                  <div className="text-[11px] opacity-85 font-mono">
                    {testResult.serverInfo}
                  </div>
                )}
              </div>
            </div>
            <Badge variant={testResult.success ? "success" : "danger"} className="font-mono">
              {testResult.latencyMs} ms
            </Badge>
          </div>
        )}

        {/* Structured Connection Details Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-3">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              常规连接参数
            </div>
            <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs m-0">
              <div>
                <dt className="text-[11px] text-[var(--text-muted)]">引擎</dt>
                <dd className="font-medium mt-0.5 m-0">{engine.label}</dd>
              </div>
              {engine.isFileBased ? (
                <div className="col-span-2">
                  <dt className="text-[11px] text-[var(--text-muted)]">文件路径</dt>
                  <dd className="font-mono mt-0.5 m-0 break-all select-text">
                    {database.filePath || "-"}
                  </dd>
                </div>
              ) : (
                <>
                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">
                      主机 / 端口
                    </dt>
                    <dd className="font-mono mt-0.5 m-0 select-text">
                      {database.host}:{database.port}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">
                      {engine.dbFieldLabel}
                    </dt>
                    <dd className="font-mono mt-0.5 m-0 select-text">
                      {database.database || "-"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">
                      用户名
                    </dt>
                    <dd className="font-mono mt-0.5 m-0 select-text">
                      {database.username || "-"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">
                      密码状态
                    </dt>
                    <dd className="font-mono mt-0.5 m-0">
                      {database.password ? "已配置 (••••••••)" : "未设置"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[var(--text-muted)]">
                      超时 / 附加
                    </dt>
                    <dd className="font-mono mt-0.5 m-0">
                      {database.advanced.connectTimeoutSecs}s
                      {database.advanced.charset ? ` · ${database.advanced.charset}` : ""}
                      {database.advanced.schema ? ` · ${database.advanced.schema}` : ""}
                      {database.advanced.tenant ? ` · tenant:${database.advanced.tenant}` : ""}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </div>

          <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-3">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              SSH 通道与 SSL 安全配置
            </div>
            <div className="space-y-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)] mb-1">
                  SSH 隧道
                </div>
                {!database.sshTunnel.enabled ? (
                  <div className="text-[var(--text-secondary)]">
                    直连模式（未启用 SSH 隧道）
                  </div>
                ) : jumpMachine ? (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Server className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      <span className="font-medium truncate">
                        {jumpMachine.name}
                      </span>
                      <span className="font-mono text-[var(--text-muted)] truncate">
                        ({jumpMachine.connection.host})
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => onJumpToMachine(jumpMachine.id)}
                    >
                      查看机器 ↗
                    </Button>
                  </div>
                ) : (
                  <div className="font-mono text-[var(--text-secondary)]">
                    自定义：{database.sshTunnel.username ? `${database.sshTunnel.username}@` : ""}
                    {database.sshTunnel.host}:{database.sshTunnel.port}
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]">
                <div className="text-[11px] text-[var(--text-muted)] mb-1">
                  SSL / TLS
                </div>
                {database.ssl.enabled ? (
                  <div className="font-mono text-[var(--text-secondary)] space-y-0.5">
                    <div>模式：{database.ssl.mode}</div>
                    {database.ssl.caCert && (
                      <div className="truncate">CA: {database.ssl.caCert}</div>
                    )}
                  </div>
                ) : (
                  <div className="text-[var(--text-secondary)]">未启用 SSL</div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Quick Copy URI & CLI Commands */}
        <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              快捷连接串与 CLI 命令
            </span>
            {database.password && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => setShowPwdUri((v) => !v)}
              >
                {showPwdUri ? (
                  <EyeOff className="w-3 h-3" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
                {showPwdUri ? "隐藏密码" : "显示明文密码"}
              </Button>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]">
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] text-[var(--text-muted)] mb-0.5">
                  标准连接 URI
                </div>
                <div className="font-mono text-xs text-[var(--text-primary)] break-all select-text">
                  {uri}
                </div>
              </div>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => handleCopy("uri", uri, "连接 URI")}
              >
                {copiedKey === "uri" ? (
                  <Check className="w-3 h-3 text-[var(--success)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                复制
              </Button>
            </div>

            <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--bg-app)] border border-[var(--border)]">
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] text-[var(--text-muted)] mb-0.5">
                  终端 CLI 命令
                </div>
                <div className="font-mono text-xs text-[var(--text-primary)] break-all select-text">
                  {cliCmd}
                </div>
              </div>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => handleCopy("cli", cliCmd, " CLI 命令")}
              >
                {copiedKey === "cli" ? (
                  <Check className="w-3 h-3 text-[var(--success)]" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                复制
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
