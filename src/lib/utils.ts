import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { AppConfig, SshMachine, TunnelRule } from "@/types/assets";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val < 10 && idx > 0 ? val.toFixed(2) : val < 100 && idx > 0 ? val.toFixed(1) : Math.round(val)} ${units[idx]}`;
}

export function formatBytesPerSec(bps: number): string {
  return `${formatBytes(bps)}/s`;
}

export function formatUptime(secs: number): string {
  if (!secs || secs <= 0) return "-";
  const d = Math.floor(secs / 86400);
  const h = Math.floor((secs % 86400) / 3600);
  const m = Math.floor((secs % 3600) / 60);
  if (d > 0) return `${d} 天 ${h} 小时`;
  if (h > 0) return `${h} 小时 ${m} 分`;
  return `${m} 分钟`;
}

export function formatDurationSince(iso?: string | null): string {
  if (!iso) return "";
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000),
  );
  if (diffSec < 60) return `${diffSec}s`;
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  if (m < 60) return `${m}m ${s}s`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return `${h}h ${remM}m`;
}

export function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString("zh-CN", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function parseShellArgs(input: string): string[] {
  const result: string[] = [];
  let current = "";
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escaping = true;
      continue;
    }
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (/\s/.test(ch)) {
      if (current.length > 0) {
        result.push(current);
        current = "";
      }
      continue;
    }
    current += ch;
  }

  if (current.length > 0) {
    result.push(current);
  }
  return result;
}

export function formatShellArgs(args: string[]): string {
  return args
    .filter((a) => a.trim().length > 0)
    .map((a) => (/\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
    .join(" ");
}

export function formatSshTarget(machine: SshMachine): string {
  const user = machine.connection.username ? `${machine.connection.username}@` : "";
  const port =
    machine.connection.port && machine.connection.port !== 22
      ? `:${machine.connection.port}`
      : "";
  return `${user}${machine.connection.host}${port}`;
}

export function buildSshCommandPreview(
  machine: SshMachine,
  disabledTunnelIds: string[] = [],
): string {
  const host = machine.connection.host.trim();
  if (!host) return "# 请先填写 SSH 主机地址";
  const disabledSet = new Set(disabledTunnelIds);
  const enabled = machine.tunnels.filter(
    (t) => t.enabled && !disabledSet.has(t.id),
  );
  if (enabled.length === 0) return "# 请至少启用一条端口转发规则";

  const args: string[] = [
    "-N",
    "-o",
    "ExitOnForwardFailure=yes",
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=10",
    "-o",
    `ServerAliveInterval=${Math.max(5, machine.connection.serverAliveInterval || 30)}`,
    "-o",
    `ServerAliveCountMax=${Math.max(1, machine.connection.serverAliveCountMax || 3)}`,
  ];

  if (machine.connection.strictHostKeyChecking?.trim()) {
    args.push(
      "-o",
      `StrictHostKeyChecking=${machine.connection.strictHostKeyChecking.trim()}`,
    );
  }
  if (machine.connection.port && machine.connection.port !== 22) {
    args.push("-p", String(machine.connection.port));
  }
  if (machine.connection.username.trim()) {
    args.push("-l", machine.connection.username.trim());
  }
  if (machine.connection.identityFile.trim()) {
    args.push("-i", machine.connection.identityFile.trim());
  }
  if (machine.connection.proxyJump.trim()) {
    args.push("-J", machine.connection.proxyJump.trim());
  }

  for (const r of enabled) {
    const bind = r.localBind.trim() || "127.0.0.1";
    const remoteHost = r.remoteHost.trim() || "127.0.0.1";
    if (r.forwardType === "local") {
      args.push("-L", `${bind}:${r.localPort}:${remoteHost}:${r.remotePort}`);
    } else if (r.forwardType === "remote") {
      args.push("-R", `${bind}:${r.localPort}:${remoteHost}:${r.remotePort}`);
    } else {
      args.push("-D", `${bind}:${r.localPort}`);
    }
  }

  for (const extra of machine.connection.extraArgs || []) {
    if (extra.trim()) args.push(extra.trim());
  }

  args.push(host);
  return `ssh ${formatShellArgs(args)}`;
}

export function formatRuleEndpoints(rule: TunnelRule): {
  listen: string;
  target: string;
  direction: string;
  typeLabel: string;
} {
  const bind = rule.localBind.trim() || "127.0.0.1";
  const remoteHost = rule.remoteHost.trim() || "127.0.0.1";
  if (rule.forwardType === "dynamic") {
    return {
      listen: `${bind}:${rule.localPort}`,
      target: "SOCKS5 动态代理",
      direction: "⇄",
      typeLabel: "-D 代理",
    };
  }
  if (rule.forwardType === "remote") {
    return {
      listen: `${bind}:${rule.localPort}`,
      target: `${remoteHost}:${rule.remotePort}`,
      direction: "←",
      typeLabel: "-R 远程",
    };
  }
  return {
    listen: `${bind}:${rule.localPort}`,
    target: `${remoteHost}:${rule.remotePort}`,
    direction: "→",
    typeLabel: "-L 本地",
  };
}

export const TAG_COLOR_PRESETS = [
  { hex: "#3b82f6", label: "海蓝" },
  { hex: "#10b981", label: "翡翠" },
  { hex: "#8b5cf6", label: "霓紫" },
  { hex: "#f59e0b", label: "琥珀" },
  { hex: "#ef4444", label: "珊瑚红" },
  { hex: "#06b6d4", label: "青蓝" },
  { hex: "#ec4899", label: "玫粉" },
  { hex: "#64748b", label: "石墨" },
];

export function createDemoWorkspace(): AppConfig {
  const now = new Date().toISOString();
  const tagDev = createId();
  const tagTest = createId();
  const tagEast = createId();
  const tagProd = createId();

  const mDev = createId();
  const mShared = createId();
  const mTest = createId();

  const dbMysqlDev = createId();
  const dbRedisDev = createId();
  const dbPgTest = createId();

  return {
    schemaVersion: 2,
    updatedAt: now,
    tags: [
      { id: tagDev, name: "DEV 开发环境", color: "#3b82f6", description: "日常研发联调环境", sortOrder: 0 },
      { id: tagTest, name: "TEST 测试环境", color: "#8b5cf6", description: "QA 联调与回归测试", sortOrder: 1 },
      { id: tagEast, name: "华东机房", color: "#3b82f6", description: "与 DEV 同色，悬停色点可区分名称", sortOrder: 2 },
      { id: tagProd, name: "PROD 只读", color: "#ef4444", description: "生产只读排查跳板", sortOrder: 3 },
    ],
    machines: [
      {
        id: mDev,
        name: "dev-core-bastion",
        description: "核心开发跳板机（多 TAG：DEV + 华东机房）",
        tagIds: [tagDev, tagEast],
        connection: {
          host: "dev-bastion.example.com",
          port: 22,
          username: "devuser",
          identityFile: "~/.ssh/id_ed25519",
          proxyJump: "",
          serverAliveInterval: 30,
          serverAliveCountMax: 3,
          strictHostKeyChecking: "accept-new",
          extraArgs: [],
        },
        tunnels: [
          {
            id: createId(),
            name: "MySQL 主库",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 13306,
            remoteHost: "10.10.1.20",
            remotePort: 3306,
          },
          {
            id: createId(),
            name: "Redis 缓存",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 16379,
            remoteHost: "10.10.1.21",
            remotePort: 6379,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: mShared,
        name: "shared-middleware-gw",
        description: "公共中间件网关（同时挂在 DEV 与 TEST）",
        tagIds: [tagDev, tagTest],
        connection: {
          host: "mw-gw.example.com",
          port: 2222,
          username: "ops",
          identityFile: "~/.ssh/id_ed25519",
          proxyJump: "",
          serverAliveInterval: 30,
          serverAliveCountMax: 3,
          strictHostKeyChecking: "accept-new",
          extraArgs: [],
        },
        tunnels: [
          {
            id: createId(),
            name: "Elasticsearch",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 19200,
            remoteHost: "10.20.8.10",
            remotePort: 9200,
          },
          {
            id: createId(),
            name: "SOCKS5 内网代理",
            enabled: true,
            forwardType: "dynamic",
            localBind: "127.0.0.1",
            localPort: 10808,
            remoteHost: "",
            remotePort: 0,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
      {
        id: mTest,
        name: "test-core-bastion",
        description: "测试环境跳板机（与 dev 共用 13306 / 16379 本地端口）",
        tagIds: [tagTest, tagEast],
        connection: {
          host: "test-bastion.example.com",
          port: 22,
          username: "qauser",
          identityFile: "~/.ssh/id_ed25519",
          proxyJump: "",
          serverAliveInterval: 30,
          serverAliveCountMax: 3,
          strictHostKeyChecking: "accept-new",
          extraArgs: [],
        },
        tunnels: [
          {
            id: createId(),
            name: "MySQL 测试库",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 13306,
            remoteHost: "10.30.2.30",
            remotePort: 3306,
          },
          {
            id: createId(),
            name: "Redis 测试集群",
            enabled: true,
            forwardType: "local",
            localBind: "127.0.0.1",
            localPort: 16379,
            remoteHost: "10.30.2.31",
            remotePort: 6379,
          },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ],
    databases: [
      {
        id: dbMysqlDev,
        name: "订单中心 MySQL (DEV)",
        dbType: "mysql",
        description: "通过 dev-core-bastion 跳板访问内网订单主库",
        tagIds: [tagDev, tagEast],
        host: "10.10.1.20",
        port: 3306,
        database: "order_center",
        filePath: "",
        username: "order_dev",
        password: "",
        sshTunnel: {
          enabled: true,
          mode: "machine",
          machineId: mDev,
          host: "",
          port: 22,
          username: "",
          identityFile: "",
        },
        ssl: { enabled: false, mode: "prefer", caCert: "", clientCert: "", clientKey: "" },
        advanced: {
          connectTimeoutSecs: 10,
          readOnly: false,
          charset: "utf8mb4",
          schema: "",
          authSource: "",
          replicaSet: "",
          serviceName: "",
          tenant: "",
          extraParams: {},
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: dbRedisDev,
        name: "公共缓存 Redis (DEV)",
        dbType: "redis",
        description: "开发联调会话与库存缓存",
        tagIds: [tagDev],
        host: "127.0.0.1",
        port: 16379,
        database: "0",
        filePath: "",
        username: "",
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
        ssl: { enabled: false, mode: "prefer", caCert: "", clientCert: "", clientKey: "" },
        advanced: {
          connectTimeoutSecs: 10,
          readOnly: false,
          charset: "",
          schema: "",
          authSource: "",
          replicaSet: "",
          serviceName: "",
          tenant: "",
          extraParams: {},
        },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: dbPgTest,
        name: "报表分析 PostgreSQL (TEST)",
        dbType: "postgresql",
        description: "测试环境数据仓库",
        tagIds: [tagTest],
        host: "10.30.2.50",
        port: 5432,
        database: "analytics",
        filePath: "",
        username: "bi_reader",
        password: "",
        sshTunnel: {
          enabled: true,
          mode: "machine",
          machineId: mTest,
          host: "",
          port: 22,
          username: "",
          identityFile: "",
        },
        ssl: { enabled: true, mode: "require", caCert: "", clientCert: "", clientKey: "" },
        advanced: {
          connectTimeoutSecs: 10,
          readOnly: true,
          charset: "",
          schema: "public",
          authSource: "",
          replicaSet: "",
          serviceName: "",
          tenant: "",
          extraParams: {},
        },
        createdAt: now,
        updatedAt: now,
      },
    ],
    projects: [
      {
        id: createId(),
        name: "订单中心",
        description: "关联开发/测试跳板机与数据库资产，按 TAG 一键切换本地联调环境",
        color: "#3b82f6",
        exclusiveTagMode: true,
        machineBindings: [
          { machineId: mDev, autoStart: true, disabledTunnelIds: [], note: "开发环境主隧道" },
          { machineId: mShared, autoStart: true, disabledTunnelIds: [], note: "公共中间件" },
          { machineId: mTest, autoStart: false, disabledTunnelIds: [], note: "测试环境（按 TAG 切换启动）" },
        ],
        databaseBindings: [
          { databaseId: dbMysqlDev, note: "主业务库" },
          { databaseId: dbRedisDev, note: "缓存库" },
        ],
        createdAt: now,
        updatedAt: now,
      },
    ],
  };
}
