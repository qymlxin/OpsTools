import { useEffect, useRef } from "react";
import { ChevronDown, ChevronRight, Copy, Terminal, Trash2 } from "lucide-react";
import { Badge, Button } from "@/components/ui/primitives";
import { formatTimeShort } from "@/lib/utils";
import type { LogEntry, MachineRuntimeState, SshMachine } from "@/types/assets";

interface TunnelLogPanelProps {
  machine: SshMachine | null;
  runtimeState?: MachineRuntimeState;
  logs: LogEntry[];
  expanded: boolean;
  onToggleExpanded: () => void;
  onClear: (machineId: string) => void;
  onCopyCommand: (cmd: string) => void;
}

export function TunnelLogPanel({
  machine,
  runtimeState,
  logs,
  expanded,
  onToggleExpanded,
  onClear,
  onCopyCommand,
}: TunnelLogPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (expanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs.length, machine?.id, expanded]);

  if (!machine) return null;

  const status = runtimeState?.status ?? "stopped";
  const lastLog = logs[logs.length - 1];

  return (
    <div
      className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-sidebar)] flex flex-col transition-all"
      style={{ height: expanded ? 220 : 38 }}
    >
      <div
        onClick={onToggleExpanded}
        className="h-[38px] shrink-0 px-4 bg-[var(--bg-card)] hover:bg-[var(--bg-hover)] flex items-center justify-between gap-2 cursor-pointer transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
          )}
          <Terminal className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
          <span className="text-xs font-semibold text-[var(--text-primary)] shrink-0">
            运行日志 · {machine.name}
          </span>
          <Badge
            variant={
              status === "running"
                ? "success"
                : status === "starting"
                  ? "warning"
                  : status === "error"
                    ? "danger"
                    : "neutral"
            }
          >
            {status === "running"
              ? `运行中${runtimeState?.pid ? ` · PID ${runtimeState.pid}` : ""}`
              : status === "starting"
                ? "连接中..."
                : status === "error"
                  ? "异常"
                  : "已停止"}
          </Badge>
          {logs.length > 0 && (
            <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
              {logs.length} 行
            </span>
          )}
          {!expanded && lastLog && (
            <span className="text-[11px] font-mono text-[var(--text-muted)] truncate ml-2">
              {lastLog.message}
            </span>
          )}
        </div>

        <div
          className="flex items-center gap-1 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          {runtimeState?.commandPreview && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onCopyCommand(runtimeState.commandPreview)}
            >
              <Copy className="w-3 h-3" />
              复制命令
            </Button>
          )}
          {logs.length > 0 && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => onClear(machine.id)}
            >
              <Trash2 className="w-3 h-3" />
              清空
            </Button>
          )}
        </div>
      </div>

      {expanded && (
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto px-4 py-2.5 font-mono text-[11.5px] leading-relaxed bg-[var(--terminal-bg)] text-[var(--terminal-fg)] border-t border-[var(--border)] select-text"
        >
          {logs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[var(--text-muted)]">
              暂无日志输出，启动该机器的 SSH 隧道后会实时显示进程日志。
            </div>
          ) : (
            logs.map((entry, idx) => {
              const levelColor =
                entry.level === "error"
                  ? "#f87171"
                  : entry.level === "warn"
                    ? "#fbbf24"
                    : entry.level === "ssh"
                      ? "#38bdf8"
                      : "#34d399";
              return (
                <div
                  key={`${entry.timestamp}-${idx}`}
                  className="flex gap-2.5 mb-0.5"
                >
                  <span className="text-slate-500 shrink-0">
                    {formatTimeShort(entry.timestamp)}
                  </span>
                  <span
                    className="shrink-0 w-12 uppercase"
                    style={{ color: levelColor }}
                  >
                    [{entry.level}]
                  </span>
                  <span className="break-all">{entry.message}</span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
