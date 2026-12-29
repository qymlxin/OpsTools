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
  TagDots,
  Tooltip,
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
      {/* Clean 2-Line Header */}
      <header className="shrink-0 px-6 py-4 bg-[var(--bg-card)] border-b border-[var(--border)] space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <Database
              className="w-4 h-4 shrink-0"
              style={{ color: engine.color }}
            />
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)] truncate m-0">
              {database.name}
            </h2>
            <span className="text-xs font-mono text-[var(--text-muted)] shrink-0">
              {engine.label}
            </span>
            <TagDots tagIds={database.tagIds} tagsMap={tagsMap} size={8} />
            {database.advanced.readOnly && <Badge variant="warning">只读</Badge>}
            {database.ssl.enabled && (
              <Badge variant="success">
                <ShieldCheck className="w-3 h-3" />
                SSL
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="primary"
              size="sm"
              loading={testing}
              onClick={handleTest}
            >
              <PlugZap className="w-3.5 h-3.5" />
              测连
            </Button>
            <Tooltip content="编辑连接">
              <Button variant="ghost" size="icon" onClick={onEdit}>
                <Pencil className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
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
                  复制 URI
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
                  删除连接
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 text-[11.5px] text-[var(--text-muted)]">
          <div className="flex items-center gap-2 font-mono min-w-0 truncate">
            <span className="text-[var(--text-secondary)] select-text truncate">
              {engine.isFileBased
                ? database.filePath
                : `${database.host}:${database.port}${database.database ? ` / ${database.database}` : ""}`}
            </span>
            {database.sshTunnel.enabled && jumpMachine && (
              <button
                type="button"
                onClick={() => onJumpToMachine(jumpMachine.id)}
                className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline cursor-pointer shrink-0 font-sans"
              >
                <Server className="w-3 h-3" />
                经 {jumpMachine.name} ↗
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {parentGroup && (
              <button
                type="button"
                onClick={() => onBreadcrumbGroup(parentGroup.key)}
                className="text-[11px] hover:text-[var(--text-primary)] cursor-pointer"
              >
                ← {parentGroup.title}
              </button>
            )}
            {relatedProjects.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onJumpToProject(p.id)}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)] hover:text-[var(--accent)] cursor-pointer"
              >
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: p.color }}
                />
                {p.name}
                <ExternalLink className="w-2.5 h-2.5 opacity-60" />
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
        {testResult && (
          <div
            className={`px-3.5 py-2.5 rounded-lg text-xs flex items-center justify-between gap-3 ${
              testResult.success
                ? "bg-[var(--success-soft)] text-[var(--success)]"
                : "bg-[var(--danger-soft)] text-[var(--danger)]"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {testResult.success ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0" />
              )}
              <span className="font-medium truncate">{testResult.message}</span>
            </div>
            <span className="font-mono shrink-0">{testResult.latencyMs} ms</span>
          </div>
        )}

        {/* Clean Key-Value Spec Card */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-card)] divide-y divide-[var(--border)]">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-[var(--border)]">
            <div className="p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">地址</div>
              <div className="text-xs font-mono text-[var(--text-primary)] mt-1 truncate select-text">
                {engine.isFileBased
                  ? database.filePath || "-"
                  : `${database.host}:${database.port}`}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                {engine.dbFieldLabel}
              </div>
              <div className="text-xs font-mono text-[var(--text-primary)] mt-1 truncate select-text">
                {database.database || "-"}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">账号</div>
              <div className="text-xs font-mono text-[var(--text-primary)] mt-1 truncate select-text">
                {database.username || "-"}
                {database.password ? " · ••••" : ""}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] text-[var(--text-muted)]">
                通道 / 安全
              </div>
              <div className="text-xs text-[var(--text-primary)] mt-1 truncate">
                {database.sshTunnel.enabled ? "SSH 隧道" : "直连"}
                {database.ssl.enabled ? ` · SSL (${database.ssl.mode})` : ""}
              </div>
            </div>
          </div>

          {/* URI Row */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 flex items-center gap-3">
              <span className="text-[11px] font-medium text-[var(--text-muted)] w-8 shrink-0">
                URI
              </span>
              <span className="font-mono text-xs text-[var(--text-primary)] truncate select-text">
                {uri}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {database.password && (
                <Tooltip content={showPwdUri ? "隐藏密码" : "显示密码"}>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowPwdUri((v) => !v)}
                  >
                    {showPwdUri ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </Tooltip>
              )}
              <Button
                variant="ghost"
                size="xs"
                onClick={() => handleCopy("uri", uri, "连接 URI")}
              >
                {copiedKey === "uri" ? (
                  <Check className="w-3.5 h-3.5 text-[var(--success)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                复制
              </Button>
            </div>
          </div>

          {/* CLI Row */}
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1 flex items-center gap-3">
              <span className="text-[11px] font-medium text-[var(--text-muted)] w-8 shrink-0">
                CLI
              </span>
              <span className="font-mono text-xs text-[var(--text-secondary)] truncate select-text">
                {cliCmd}
              </span>
            </div>
            <Button
              variant="ghost"
              size="xs"
              onClick={() => handleCopy("cli", cliCmd, " CLI 命令")}
            >
              {copiedKey === "cli" ? (
                <Check className="w-3.5 h-3.5 text-[var(--success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              复制
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
