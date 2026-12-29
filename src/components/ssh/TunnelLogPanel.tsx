import { useEffect, useRef } from "react";
import { Button, Space, Tag, Typography } from "@douyinfe/semi-ui-19";
import {
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconDeleteStroked,
  IconTerminal,
} from "@douyinfe/semi-icons";
import { formatTimeShort } from "@/lib/utils";
import type { EnvRuntimeState, LogEntry, SshEnvironment } from "@/types/ssh";

interface TunnelLogPanelProps {
  env: SshEnvironment | null;
  runtimeState?: EnvRuntimeState;
  logs: LogEntry[];
  expanded: boolean;
  onToggleExpanded: () => void;
  onClear: (envId: string) => void;
  onCopyCommand: (cmd: string) => void;
}

const { Text } = Typography;

export function TunnelLogPanel({
  env,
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
  }, [logs.length, env?.id, expanded]);

  if (!env) return null;

  const status = runtimeState?.status ?? "stopped";
  const lastLog = logs[logs.length - 1];

  return (
    <div className={`log-drawer ${expanded ? "expanded" : "collapsed"}`}>
      <div className="log-drawer-header" onClick={onToggleExpanded}>
        <Space spacing={8} style={{ minWidth: 0, flex: 1 }}>
          <span className="log-drawer-chevron">
            {expanded ? <IconChevronDown /> : <IconChevronRight />}
          </span>
          <IconTerminal style={{ color: "var(--semi-color-text-2)" }} />
          <Text strong size="small">
            运行日志 · {env.name}
          </Text>
          <Tag
            size="small"
            type="light"
            color={
              status === "running"
                ? "green"
                : status === "error"
                  ? "red"
                  : status === "starting"
                    ? "amber"
                    : "grey"
            }
          >
            {status === "running"
              ? `运行中${runtimeState?.pid ? ` · PID ${runtimeState.pid}` : ""}`
              : status === "starting"
                ? "连接中..."
                : status === "error"
                  ? "异常"
                  : "已停止"}
          </Tag>
          {logs.length > 0 && (
            <Text type="tertiary" size="small" className="font-mono">
              {logs.length} 行
            </Text>
          )}
          {!expanded && lastLog && (
            <Text
              type="tertiary"
              size="small"
              ellipsis={{ showTooltip: false }}
              className="font-mono"
              style={{ maxWidth: 420, marginLeft: 4 }}
            >
              {lastLog.message}
            </Text>
          )}
        </Space>

        <div onClick={(e) => e.stopPropagation()}>
          <Space spacing={4}>
            {runtimeState?.commandPreview && (
              <Button
                size="small"
                theme="borderless"
                type="tertiary"
                icon={<IconCopy />}
                onClick={() => onCopyCommand(runtimeState.commandPreview)}
              >
                复制命令
              </Button>
            )}
            {logs.length > 0 && (
              <Button
                size="small"
                theme="borderless"
                type="tertiary"
                icon={<IconDeleteStroked />}
                onClick={() => onClear(env.id)}
              >
                清空
              </Button>
            )}
          </Space>
        </div>
      </div>

      {expanded && (
        <div ref={scrollRef} className="log-drawer-body select-text">
          {logs.length === 0 ? (
            <div className="log-drawer-empty">
              暂无日志输出，启动该环境隧道后会实时显示 SSH 进程日志。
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
                  className="log-line"
                >
                  <span className="log-ts">
                    {formatTimeShort(entry.timestamp)}
                  </span>
                  <span className="log-level" style={{ color: levelColor }}>
                    [{entry.level}]
                  </span>
                  <span className="log-msg">{entry.message}</span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
