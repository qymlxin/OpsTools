use crate::models::{
    now_iso, CpuMetrics, DiskMountMetric, MachineMetricsSnapshot, MemoryMetrics,
    NetworkInterfaceMetric, ProcessMetric, SshMachine, SystemInfo,
};
use crate::ssh_manager::SshManager;
use std::collections::HashMap;
use std::process::{Command, Stdio};
use std::time::Instant;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

/// Zero-agent POSIX/Linux metrics collection script executed over SSH.
/// Samples `/proc/stat` and `/proc/net/dev` twice across a 400ms window to compute
/// accurate CPU utilization and live network RX/TX bytes/sec.
const COLLECT_SCRIPT: &str = r#"sh -c '
echo "===SYS==="
hostname 2>/dev/null || uname -n
uname -s
uname -r
uname -m
if [ -f /etc/os-release ]; then
  awk -F= "/^PRETTY_NAME=/{gsub(/\"/,\"\",\$2); print \$2; exit}" /etc/os-release
elif command -v sw_vers >/dev/null 2>&1; then
  echo "$(sw_vers -productName) $(sw_vers -productVersion)"
else
  uname -s
fi
if [ -r /proc/uptime ]; then
  awk "{print int(\$1)}" /proc/uptime
else
  echo 0
fi
if [ -r /proc/cpuinfo ]; then
  grep -m1 "model name" /proc/cpuinfo | cut -d: -f2 | sed "s/^ *//"
  nproc 2>/dev/null || grep -c ^processor /proc/cpuinfo
else
  sysctl -n machdep.cpu.brand_string 2>/dev/null || echo "Unknown CPU"
  sysctl -n hw.ncpu 2>/dev/null || echo 1
fi
echo "===IP==="
hostname -I 2>/dev/null || ip -o -4 addr show scope global 2>/dev/null | awk "{print \$4}" | cut -d/ -f1 | tr "\n" " "
echo ""
echo "===LOAD==="
if [ -r /proc/loadavg ]; then
  cat /proc/loadavg
else
  uptime | awk -F"load averages?: " "{print \$2}" | tr "," " "
fi
echo "===CPU1==="
[ -r /proc/stat ] && head -n 1 /proc/stat
echo "===NET1==="
[ -r /proc/net/dev ] && tail -n +3 /proc/net/dev
sleep 0.4
echo "===CPU2==="
[ -r /proc/stat ] && head -n 1 /proc/stat
echo "===NET2==="
[ -r /proc/net/dev ] && tail -n +3 /proc/net/dev
echo "===MEM==="
if [ -r /proc/meminfo ]; then
  grep -E "^(MemTotal|MemAvailable|MemFree|Buffers|Cached|SwapTotal|SwapFree):" /proc/meminfo
fi
echo "===DISK==="
df -kP 2>/dev/null | tail -n +2
echo "===PROC==="
ps -eo pid,user,%cpu,%mem,comm --sort=-%cpu 2>/dev/null | head -n 16 || ps -eo pid,user,%cpu,%mem,comm -r 2>/dev/null | head -n 16
'"#;

fn parse_proc_stat_cpu(line: &str) -> Option<(u64, u64, u64, u64, u64)> {
    // cpu  user nice system idle iowait irq softirq steal ...
    let parts: Vec<u64> = line
        .split_whitespace()
        .skip(1)
        .filter_map(|s| s.parse::<u64>().ok())
        .collect();
    if parts.len() < 4 {
        return None;
    }
    let user = parts[0] + parts[1];
    let system = parts[2] + parts.get(5).copied().unwrap_or(0) + parts.get(6).copied().unwrap_or(0);
    let idle = parts[3];
    let iowait = parts.get(4).copied().unwrap_or(0);
    let total: u64 = parts.iter().sum();
    Some((total, user, system, idle, iowait))
}

fn parse_net_dev(lines: &[&str]) -> HashMap<String, (u64, u64)> {
    let mut map = HashMap::new();
    for line in lines {
        let Some((iface, rest)) = line.split_once(':') else {
            continue;
        };
        let iface = iface.trim();
        if iface.is_empty() || iface == "lo" || iface.starts_with("lo") {
            continue;
        }
        let cols: Vec<u64> = rest
            .split_whitespace()
            .filter_map(|s| s.parse::<u64>().ok())
            .collect();
        if cols.len() >= 9 {
            map.insert(iface.to_string(), (cols[0], cols[8]));
        }
    }
    map
}

pub fn parse_monitor_output(
    machine_id: &str,
    rtt_ms: u64,
    raw: &str,
) -> MachineMetricsSnapshot {
    let mut sections: HashMap<&str, Vec<&str>> = HashMap::new();
    let mut current_key = "";
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("===") && trimmed.ends_with("===") && trimmed.len() > 6 {
            current_key = &trimmed[3..trimmed.len() - 3];
            sections.entry(current_key).or_default();
        } else if !current_key.is_empty() && !trimmed.is_empty() {
            sections.entry(current_key).or_default().push(trimmed);
        }
    }

    // 1. System Info
    let sys_lines = sections.get("SYS").cloned().unwrap_or_default();
    let mut system = SystemInfo {
        hostname: sys_lines.first().copied().unwrap_or("unknown").to_string(),
        os_name: sys_lines
            .get(4)
            .copied()
            .or_else(|| sys_lines.get(1).copied())
            .unwrap_or("Linux")
            .to_string(),
        kernel: sys_lines.get(2).copied().unwrap_or("").to_string(),
        arch: sys_lines.get(3).copied().unwrap_or("").to_string(),
        uptime_secs: sys_lines
            .get(5)
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(0),
        cpu_model: sys_lines.get(6).copied().unwrap_or("").to_string(),
        cpu_cores: sys_lines
            .get(7)
            .and_then(|s| s.parse::<u32>().ok())
            .unwrap_or(1),
        ip_addrs: sections
            .get("IP")
            .map(|ls| {
                ls.iter()
                    .flat_map(|l| l.split_whitespace())
                    .filter(|ip| !ip.starts_with("127.") && !ip.contains(':'))
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_default(),
    };
    if system.cpu_model.is_empty() {
        system.cpu_model = format!("{} vCPU ({})", system.cpu_cores, system.arch);
    }

    // 2. Load average & CPU
    let load_parts: Vec<f64> = sections
        .get("LOAD")
        .and_then(|ls| ls.first())
        .map(|l| {
            l.split_whitespace()
                .filter_map(|t| t.parse::<f64>().ok())
                .collect()
        })
        .unwrap_or_default();

    let mut cpu = CpuMetrics {
        load_1: load_parts.first().copied().unwrap_or(0.0),
        load_5: load_parts.get(1).copied().unwrap_or(0.0),
        load_15: load_parts.get(2).copied().unwrap_or(0.0),
        ..Default::default()
    };

    let c1 = sections
        .get("CPU1")
        .and_then(|ls| ls.first())
        .and_then(|l| parse_proc_stat_cpu(l));
    let c2 = sections
        .get("CPU2")
        .and_then(|ls| ls.first())
        .and_then(|l| parse_proc_stat_cpu(l));
    if let (Some((t1, u1, s1, i1, w1)), Some((t2, u2, s2, i2, w2))) = (c1, c2) {
        let dt = t2.saturating_sub(t1) as f64;
        if dt > 0.0 {
            let idle_delta = i2.saturating_sub(i1) as f64 + w2.saturating_sub(w1) as f64;
            cpu.usage_percent = (((dt - idle_delta) / dt) * 100.0).clamp(0.0, 100.0);
            cpu.user_percent = ((u2.saturating_sub(u1) as f64 / dt) * 100.0).clamp(0.0, 100.0);
            cpu.system_percent = ((s2.saturating_sub(s1) as f64 / dt) * 100.0).clamp(0.0, 100.0);
            cpu.iowait_percent = ((w2.saturating_sub(w1) as f64 / dt) * 100.0).clamp(0.0, 100.0);
        }
    }

    // 3. Memory
    let mut mem_kb: HashMap<&str, u64> = HashMap::new();
    for line in sections.get("MEM").cloned().unwrap_or_default() {
        if let Some((k, rest)) = line.split_once(':') {
            if let Some(val) = rest
                .split_whitespace()
                .next()
                .and_then(|v| v.parse::<u64>().ok())
            {
                mem_kb.insert(k.trim(), val);
            }
        }
    }
    let total_bytes = mem_kb.get("MemTotal").copied().unwrap_or(0) * 1024;
    let free_bytes = mem_kb.get("MemFree").copied().unwrap_or(0) * 1024;
    let cached_bytes = (mem_kb.get("Cached").copied().unwrap_or(0)
        + mem_kb.get("Buffers").copied().unwrap_or(0))
        * 1024;
    let available_bytes = mem_kb
        .get("MemAvailable")
        .map(|v| *v * 1024)
        .unwrap_or_else(|| free_bytes + cached_bytes);
    let used_bytes = total_bytes.saturating_sub(available_bytes);
    let swap_total_bytes = mem_kb.get("SwapTotal").copied().unwrap_or(0) * 1024;
    let swap_free_bytes = mem_kb.get("SwapFree").copied().unwrap_or(0) * 1024;
    let swap_used_bytes = swap_total_bytes.saturating_sub(swap_free_bytes);

    let memory = MemoryMetrics {
        total_bytes,
        used_bytes,
        available_bytes,
        cached_bytes,
        usage_percent: if total_bytes > 0 {
            (used_bytes as f64 / total_bytes as f64 * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        },
        swap_total_bytes,
        swap_used_bytes,
        swap_percent: if swap_total_bytes > 0 {
            (swap_used_bytes as f64 / swap_total_bytes as f64 * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        },
    };

    // 4. Disks
    let mut disks: Vec<DiskMountMetric> = Vec::new();
    let ignored_fs_prefixes = ["tmpfs", "devtmpfs", "overlay", "shm", "udev", "none", "map "];
    for line in sections.get("DISK").cloned().unwrap_or_default() {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 6 {
            continue;
        }
        let fs_name = cols[0];
        if ignored_fs_prefixes.iter().any(|p| fs_name.starts_with(p)) {
            continue;
        }
        let mount = cols[5..].join(" ");
        if mount.starts_with("/snap/") || mount.starts_with("/run/") || mount.starts_with("/sys") {
            continue;
        }
        let total_kb = cols[1].parse::<u64>().unwrap_or(0);
        let used_kb = cols[2].parse::<u64>().unwrap_or(0);
        let avail_kb = cols[3].parse::<u64>().unwrap_or(0);
        if total_kb == 0 {
            continue;
        }
        let pct = cols[4]
            .trim_end_matches('%')
            .parse::<f64>()
            .unwrap_or_else(|_| used_kb as f64 / total_kb as f64 * 100.0);
        disks.push(DiskMountMetric {
            filesystem: fs_name.to_string(),
            mount_point: mount,
            total_bytes: total_kb * 1024,
            used_bytes: used_kb * 1024,
            available_bytes: avail_kb * 1024,
            usage_percent: pct.clamp(0.0, 100.0),
        });
    }

    // 5. Networks (0.4s sample window -> * 2.5 for bytes/sec)
    let net1 = parse_net_dev(&sections.get("NET1").cloned().unwrap_or_default());
    let net2 = parse_net_dev(&sections.get("NET2").cloned().unwrap_or_default());
    let mut networks: Vec<NetworkInterfaceMetric> = net2
        .into_iter()
        .map(|(iface, (rx2, tx2))| {
            let (rx1, tx1) = net1.get(&iface).copied().unwrap_or((rx2, tx2));
            let rx_rate = ((rx2.saturating_sub(rx1) as f64) / 0.4) as u64;
            let tx_rate = ((tx2.saturating_sub(tx1) as f64) / 0.4) as u64;
            NetworkInterfaceMetric {
                interface: iface,
                rx_bytes_per_sec: rx_rate,
                tx_bytes_per_sec: tx_rate,
                rx_total_bytes: rx2,
                tx_total_bytes: tx2,
            }
        })
        .collect();
    networks.sort_by(|a, b| {
        (b.rx_bytes_per_sec + b.tx_bytes_per_sec)
            .cmp(&(a.rx_bytes_per_sec + a.tx_bytes_per_sec))
            .then_with(|| a.interface.cmp(&b.interface))
    });

    // 6. Top processes
    let mut top_processes: Vec<ProcessMetric> = Vec::new();
    for (idx, line) in sections
        .get("PROC")
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .enumerate()
    {
        if idx == 0 && line.to_ascii_uppercase().starts_with("PID") {
            continue;
        }
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.len() < 5 {
            continue;
        }
        let Ok(pid) = cols[0].parse::<u32>() else {
            continue;
        };
        top_processes.push(ProcessMetric {
            pid,
            user: cols[1].to_string(),
            cpu_percent: cols[2].parse::<f64>().unwrap_or(0.0),
            mem_percent: cols[3].parse::<f64>().unwrap_or(0.0),
            command: cols[4..].join(" "),
        });
    }

    MachineMetricsSnapshot {
        machine_id: machine_id.to_string(),
        collected_at: now_iso(),
        rtt_ms,
        system,
        cpu,
        memory,
        disks,
        networks,
        top_processes,
    }
}

pub fn fetch_machine_metrics(machine: &SshMachine) -> Result<MachineMetricsSnapshot, String> {
    let mut args = SshManager::build_base_ssh_args(&machine.connection, true)?;
    args.push(machine.connection.host.trim().to_string());
    args.push(COLLECT_SCRIPT.to_string());

    let start = Instant::now();
    let mut cmd = Command::new("ssh");
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("执行 SSH 监控采集命令失败: {e}"))?;
    let rtt_ms = start.elapsed().as_millis() as u64;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            format!("SSH 采集退出异常 (code: {:?})", output.status.code())
        } else {
            format!("SSH 连接或采集失败: {stderr}")
        });
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(parse_monitor_output(&machine.id, rtt_ms, &stdout))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_linux_metrics_snapshot_accurately() {
        let sample = r#"
===SYS===
prod-node-01
Linux
6.1.0-18-amd64
x86_64
Ubuntu 22.04.4 LTS
86420
AMD EPYC 7K62 48-Core Processor
8
===IP===
10.10.1.20 172.17.0.1
===LOAD===
1.25 0.98 0.72 2/314 19821
===CPU1===
cpu  1000 0 500 8000 500 0 0 0 0 0
===NET1===
  eth0: 1000000 1000 0 0 0 0 0 0 500000 500 0 0 0 0 0 0
===CPU2===
cpu  1200 0 600 8500 700 0 0 0 0 0
===NET2===
  eth0: 1400000 1400 0 0 0 0 0 0 700000 700 0 0 0 0 0 0
===MEM===
MemTotal:       16384000 kB
MemFree:         2048000 kB
MemAvailable:    8192000 kB
Buffers:          512000 kB
Cached:          4096000 kB
SwapTotal:       4096000 kB
SwapFree:        3072000 kB
===DISK===
/dev/vda1      104857600  41943040  62914560  40% /
tmpfs            8192000         0   8192000   0% /dev/shm
/dev/vdb1      524288000 445644800  78643200  85% /data
===PROC===
PID USER %CPU %MEM COMMAND
1024 mysql 32.5 18.2 mysqld
2048 redis 4.1 2.4 redis-server
"#;
        let snap = parse_monitor_output("m-1", 45, sample);
        assert_eq!(snap.system.hostname, "prod-node-01");
        assert_eq!(snap.system.os_name, "Ubuntu 22.04.4 LTS");
        assert_eq!(snap.system.cpu_cores, 8);
        assert_eq!(snap.system.uptime_secs, 86420);
        assert_eq!(snap.system.ip_addrs, vec!["10.10.1.20", "172.17.0.1"]);

        // CPU delta: total=1000, user=200 (20%), sys=100 (10%), idle=500, iowait=200 (20%) => usage=30%
        assert!((snap.cpu.usage_percent - 30.0).abs() < 0.1);
        assert!((snap.cpu.user_percent - 20.0).abs() < 0.1);
        assert!((snap.cpu.system_percent - 10.0).abs() < 0.1);
        assert!((snap.cpu.load_1 - 1.25).abs() < 0.01);

        // Memory: 16GB total, 8GB avail => 50% used; Swap: 4GB total, 3GB free => 25% used
        assert!((snap.memory.usage_percent - 50.0).abs() < 0.1);
        assert!((snap.memory.swap_percent - 25.0).abs() < 0.1);

        // Disks: tmpfs filtered out, 2 real mounts kept
        assert_eq!(snap.disks.len(), 2);
        assert_eq!(snap.disks[0].mount_point, "/");
        assert_eq!(snap.disks[1].mount_point, "/data");

        // Network: rx delta 400000 / 0.4s = 1_000_000 B/s
        assert_eq!(snap.networks.len(), 1);
        assert_eq!(snap.networks[0].interface, "eth0");
        assert_eq!(snap.networks[0].rx_bytes_per_sec, 1_000_000);
        assert_eq!(snap.networks[0].tx_bytes_per_sec, 500_000);

        // Top processes
        assert_eq!(snap.top_processes.len(), 2);
        assert_eq!(snap.top_processes[0].command, "mysqld");
    }
}
