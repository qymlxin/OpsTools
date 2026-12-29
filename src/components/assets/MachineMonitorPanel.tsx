import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Cpu,
  HardDrive,
  MemoryStick,
  Network,
  RefreshCw,
  Server,
} from "lucide-react";
import { Badge, Button, Select } from "@/components/ui/primitives";
import { getMachineMetrics } from "@/lib/tauri";
import {
  formatBytes,
  formatBytesPerSec,
  formatTimeShort,
  formatUptime,
} from "@/lib/utils";
import type { MachineMetricsSnapshot, SshMachine } from "@/types/assets";

interface MachineMonitorPanelProps {
  machine: SshMachine;
}

function Sparkline({
  values,
  color,
  max = 100,
}: {
  values: number[];
  color: string;
  max?: number;
}) {
  if (values.length < 2) {
    return (
      <div className="h-9 flex items-center text-[11px] text-[var(--text-muted)]">
        等待更多采样点绘制趋势...
      </div>
    );
  }
  const w = 180;
  const h = 36;
  const effectiveMax = Math.max(max, ...values, 1);
  const pts = values.map((v, i) => {
    const x = (i / Math.max(values.length - 1, 1)) * w;
    const y = h - (Math.min(v, effectiveMax) / effectiveMax) * (h - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const areaPts = `0,${h} ${pts.join(" ")} ${w},${h}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-9 overflow-visible">
      <polygon points={areaPts} fill={color} fillOpacity="0.14" />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={pts.join(" ")}
      />
    </svg>
  );
}

function MeterBar({
  percent,
  color,
}: {
  percent: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const autoColor =
    color ??
    (clamped >= 90
      ? "var(--danger)"
      : clamped >= 75
        ? "var(--warning)"
        : "var(--accent)");
  return (
    <div className="h-1.5 w-full rounded-full bg-[var(--bg-hover)] overflow-hidden">
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{ width: `${clamped}%`, backgroundColor: autoColor }}
      />
    </div>
  );
}

export function MachineMonitorPanel({ machine }: MachineMonitorPanelProps) {
  const [snapshot, setSnapshot] = useState<MachineMetricsSnapshot | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memHistory, setMemHistory] = useState<number[]>([]);
  const [netHistory, setNetHistory] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intervalSec, setIntervalSec] = useState<string>("0");

  const collect = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getMachineMetrics(machine.id);
      setSnapshot(data);
      setCpuHistory((prev) => [...prev, data.cpu.usagePercent].slice(-24));
      setMemHistory((prev) => [...prev, data.memory.usagePercent].slice(-24));
      const totalBps = data.networks.reduce(
        (acc, n) => acc + n.rxBytesPerSec + n.txBytesPerSec,
        0,
      );
      setNetHistory((prev) => [...prev, totalBps].slice(-24));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }, [machine.id]);

  // Reset history when switching machine & do initial collect
  useEffect(() => {
    setSnapshot(null);
    setCpuHistory([]);
    setMemHistory([]);
    setNetHistory([]);
    setError(null);
    collect();
  }, [machine.id, collect]);

  // Auto-refresh polling
  useEffect(() => {
    const sec = Number(intervalSec);
    if (!sec || sec <= 0) return;
    const timer = window.setInterval(() => {
      collect();
    }, sec * 1000);
    return () => window.clearInterval(timer);
  }, [intervalSec, collect]);

  const totalRx =
    snapshot?.networks.reduce((sum, n) => sum + n.rxBytesPerSec, 0) ?? 0;
  const totalTx =
    snapshot?.networks.reduce((sum, n) => sum + n.txBytesPerSec, 0) ?? 0;

  return (
    <div className="space-y-4">
      {/* Monitor Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[var(--accent)]" />
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            实时主机状态监控（免 Agent · SSH 采集）
          </span>
          {snapshot && (
            <Badge variant="success" className="font-mono">
              RTT {snapshot.rttMs} ms · {formatTimeShort(snapshot.collectedAt)}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="w-32">
            <Select
              value={intervalSec}
              onValueChange={setIntervalSec}
              options={[
                { value: "0", label: "手动刷新" },
                { value: "3", label: "每 3 秒刷新" },
                { value: "5", label: "每 5 秒刷新" },
                { value: "10", label: "每 10 秒刷新" },
              ]}
            />
          </div>
          <Button variant="primary" size="sm" loading={loading} onClick={collect}>
            <RefreshCw className="w-3.5 h-3.5" />
            立即采集
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[var(--danger-soft)] border border-[var(--danger)]/40 text-xs text-[var(--danger)] flex items-center justify-between gap-3">
          <span className="select-text">{error}</span>
          <Button variant="danger-outline" size="xs" onClick={collect}>
            重试
          </Button>
        </div>
      )}

      {!snapshot && loading && (
        <div className="h-48 rounded-xl border border-[var(--border)] bg-[var(--bg-card)] flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
          <span className="w-5 h-5 rounded-full border-2 border-[var(--accent)] border-t-transparent animate-spin" />
          <span>正在通过 SSH 采集 {machine.connection.host} 的 CPU / 内存 / 磁盘 / 网络 / 进程数据...</span>
        </div>
      )}

      {snapshot && (
        <>
          {/* System Info Strip (HexHub-style host header) */}
          <div className="p-3.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                <Server className="w-3 h-3" /> 主机 / 系统
              </div>
              <div className="text-xs font-semibold text-[var(--text-primary)] mt-0.5 truncate">
                {snapshot.system.hostname}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {snapshot.system.osName}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">内核 / 架构</div>
              <div className="text-xs font-mono text-[var(--text-primary)] mt-0.5 truncate">
                {snapshot.system.kernel || "-"}
              </div>
              <div className="text-[11px] font-mono text-[var(--text-secondary)]">
                {snapshot.system.arch || "-"} · {snapshot.system.cpuCores} 核
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">持续运行时间</div>
              <div className="text-xs font-semibold font-mono text-[var(--text-primary)] mt-0.5">
                {formatUptime(snapshot.system.uptimeSecs)}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)] truncate">
                {snapshot.system.cpuModel}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[var(--text-muted)]">内网 IP</div>
              <div className="text-xs font-mono text-[var(--text-primary)] mt-0.5 truncate select-text">
                {snapshot.system.ipAddrs[0] || machine.connection.host}
              </div>
              {snapshot.system.ipAddrs.length > 1 && (
                <div className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                  +{snapshot.system.ipAddrs.slice(1).join(", ")}
                </div>
              )}
            </div>
          </div>

          {/* 3 Primary Metric Cards: CPU, Memory, Network */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {/* CPU Card */}
            <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Cpu className="w-3.5 h-3.5 text-[var(--accent)]" />
                  CPU 负载
                </div>
                <span className="text-lg font-bold font-mono text-[var(--text-primary)]">
                  {snapshot.cpu.usagePercent.toFixed(1)}%
                </span>
              </div>
              <MeterBar percent={snapshot.cpu.usagePercent} />
              <div className="grid grid-cols-3 gap-1 text-[11px] font-mono text-[var(--text-secondary)]">
                <span>User {snapshot.cpu.userPercent.toFixed(1)}%</span>
                <span>Sys {snapshot.cpu.systemPercent.toFixed(1)}%</span>
                <span>IO {snapshot.cpu.iowaitPercent.toFixed(1)}%</span>
              </div>
              <div className="pt-1 border-t border-[var(--border)] flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                <span>Load Average</span>
                <span className="text-[var(--text-primary)]">
                  {snapshot.cpu.load1.toFixed(2)} / {snapshot.cpu.load5.toFixed(2)} /{" "}
                  {snapshot.cpu.load15.toFixed(2)}
                </span>
              </div>
              <Sparkline values={cpuHistory} color="var(--accent)" max={100} />
            </div>

            {/* Memory Card */}
            <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <MemoryStick className="w-3.5 h-3.5 text-[var(--success)]" />
                  内存 & Swap
                </div>
                <span className="text-lg font-bold font-mono text-[var(--text-primary)]">
                  {snapshot.memory.usagePercent.toFixed(1)}%
                </span>
              </div>
              <MeterBar percent={snapshot.memory.usagePercent} />
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]">
                <span>
                  已用 {formatBytes(snapshot.memory.usedBytes)} /{" "}
                  {formatBytes(snapshot.memory.totalBytes)}
                </span>
                <span>缓存 {formatBytes(snapshot.memory.cachedBytes)}</span>
              </div>
              <div className="pt-1 border-t border-[var(--border)] space-y-1">
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--text-muted)]">
                  <span>Swap</span>
                  <span>
                    {snapshot.memory.swapTotalBytes > 0
                      ? `${formatBytes(snapshot.memory.swapUsedBytes)} / ${formatBytes(snapshot.memory.swapTotalBytes)} (${snapshot.memory.swapPercent.toFixed(0)}%)`
                      : "未启用"}
                  </span>
                </div>
                {snapshot.memory.swapTotalBytes > 0 && (
                  <MeterBar
                    percent={snapshot.memory.swapPercent}
                    color="var(--warning)"
                  />
                )}
              </div>
              <Sparkline values={memHistory} color="var(--success)" max={100} />
            </div>

            {/* Network Card */}
            <div className="p-4 rounded-xl bg-[var(--bg-card)] border border-[var(--border)] space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Network className="w-3.5 h-3.5 text-cyan-500" />
                  实时网络流量
                </div>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  {snapshot.networks.length} 网卡
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                  <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                    <ArrowDown className="w-3 h-3 text-[var(--success)]" /> 下行 RX
                  </div>
                  <div className="text-xs font-bold font-mono text-[var(--text-primary)] mt-0.5">
                    {formatBytesPerSec(totalRx)}
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border)]">
                  <div className="text-[10.5px] text-[var(--text-muted)] flex items-center gap-1">
                    <ArrowUp className="w-3 h-3 text-[var(--accent)]" /> 上行 TX
                  </div>
                  <div className="text-xs font-bold font-mono text-[var(--text-primary)] mt-0.5">
                    {formatBytesPerSec(totalTx)}
                  </div>
                </div>
              </div>
              <div className="space-y-1 max-h-16 overflow-y-auto">
                {snapshot.networks.slice(0, 3).map((nic) => (
                  <div
                    key={nic.interface}
                    className="flex items-center justify-between text-[11px] font-mono text-[var(--text-secondary)]"
                  >
                    <span className="truncate">{nic.interface}</span>
                    <span>
                      ↓{formatBytes(nic.rxTotalBytes)} ↑{formatBytes(nic.txTotalBytes)}
                    </span>
                  </div>
                ))}
              </div>
              <Sparkline values={netHistory} color="#06b6d4" max={1024} />
            </div>
          </div>

          {/* Bottom Split: Disks & Top Processes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {/* Disk Partitions */}
            <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                  磁盘挂载分区 ({snapshot.disks.length})
                </span>
              </div>
              <div className="p-3.5 space-y-3 max-h-60 overflow-y-auto">
                {snapshot.disks.length === 0 ? (
                  <div className="text-xs text-[var(--text-muted)] text-center py-4">
                    未检测到磁盘分区数据
                  </div>
                ) : (
                  snapshot.disks.map((d) => (
                    <div key={`${d.filesystem}-${d.mountPoint}`} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="font-semibold text-[var(--text-primary)] truncate">
                          {d.mountPoint}
                          <span className="text-[var(--text-muted)] font-normal ml-1.5">
                            ({d.filesystem})
                          </span>
                        </span>
                        <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                          {formatBytes(d.usedBytes)} / {formatBytes(d.totalBytes)} (
                          {d.usagePercent.toFixed(0)}%)
                        </span>
                      </div>
                      <MeterBar percent={d.usagePercent} />
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Top Processes */}
            <div className="rounded-xl bg-[var(--bg-card)] border border-[var(--border)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between">
                <span className="text-xs font-semibold">
                  Top 进程（按 CPU 排序）
                </span>
                <span className="text-[11px] font-mono text-[var(--text-muted)]">
                  前 {snapshot.topProcesses.length} 项
                </span>
              </div>
              <div className="max-h-60 overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[11px] text-[var(--text-muted)]">
                      <th className="py-1.5 px-3 font-medium">PID</th>
                      <th className="py-1.5 px-2 font-medium">用户</th>
                      <th className="py-1.5 px-2 font-medium text-right">CPU%</th>
                      <th className="py-1.5 px-2 font-medium text-right">MEM%</th>
                      <th className="py-1.5 px-3 font-medium">进程</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.topProcesses.map((p) => (
                      <tr
                        key={p.pid}
                        className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--bg-hover)]/50 font-mono text-[11.5px]"
                      >
                        <td className="py-1.5 px-3 text-[var(--text-muted)]">
                          {p.pid}
                        </td>
                        <td className="py-1.5 px-2 text-[var(--text-secondary)]">
                          {p.user}
                        </td>
                        <td className="py-1.5 px-2 text-right font-semibold text-[var(--text-primary)]">
                          {p.cpuPercent.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-[var(--text-secondary)]">
                          {p.memPercent.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-3 truncate max-w-[160px] text-[var(--text-primary)]">
                          {p.command}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
