import type { TagColor } from "@douyinfe/semi-ui-19/lib/es/tag";
import type { SshEnvironment, TunnelRule } from "@/types/ssh";

export function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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

/**
 * Parse shell-style extra arguments, preserving quoted tokens such as:
 * `-o "ProxyCommand ssh -W %h:%p bastion"`
 */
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
    .map((a) =>
      /\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a,
    )
    .join(" ");
}

export function buildSshCommandPreview(env: SshEnvironment): string {
  const host = env.connection.host.trim();
  if (!host) return "# 请先填写 SSH 主机地址";
  const enabled = env.tunnels.filter((t) => t.enabled);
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
    `ServerAliveInterval=${Math.max(5, env.connection.serverAliveInterval || 30)}`,
    "-o",
    `ServerAliveCountMax=${Math.max(1, env.connection.serverAliveCountMax || 3)}`,
  ];

  if (env.connection.strictHostKeyChecking?.trim()) {
    args.push(
      "-o",
      `StrictHostKeyChecking=${env.connection.strictHostKeyChecking.trim()}`,
    );
  }
  if (env.connection.port && env.connection.port !== 22) {
    args.push("-p", String(env.connection.port));
  }
  if (env.connection.username.trim()) {
    args.push("-l", env.connection.username.trim());
  }
  if (env.connection.identityFile.trim()) {
    args.push("-i", env.connection.identityFile.trim());
  }
  if (env.connection.proxyJump.trim()) {
    args.push("-J", env.connection.proxyJump.trim());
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

  for (const extra of env.connection.extraArgs || []) {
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

export const PROJECT_COLORS: Record<string, { label: string; hex: string }> = {
  emerald: { label: "翡翠绿", hex: "#10b981" },
  blue: { label: "飞书蓝", hex: "#0077fa" },
  violet: { label: "霓虹紫", hex: "#7c3aed" },
  amber: { label: "琥珀橙", hex: "#f59e0b" },
  rose: { label: "珊瑚红", hex: "#f43f5e" },
  cyan: { label: "科技青", hex: "#06b6d4" },
};

export const ENV_TAG_META: Record<string, { label: string; color: TagColor }> =
  {
    dev: { label: "DEV", color: "light-blue" },
    test: { label: "TEST", color: "violet" },
    staging: { label: "STAGING", color: "amber" },
    prod: { label: "PROD", color: "red" },
    custom: { label: "CUSTOM", color: "grey" },
  };
