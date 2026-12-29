use crate::config_store::expand_tilde_path;
use crate::models::{
    DatabaseAsset, DatabaseType, DbSshTunnelMode, DbTestResult, SshConnectionConfig, SshMachine,
};
use crate::ssh_manager::SshManager;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream, ToSocketAddrs};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

struct TempTunnelGuard {
    child: Child,
}

impl Drop for TempTunnelGuard {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn spawn_ephemeral_ssh_tunnel(
    conn: &SshConnectionConfig,
    target_host: &str,
    target_port: u16,
) -> Result<(u16, TempTunnelGuard), String> {
    let listener =
        TcpListener::bind("127.0.0.1:0").map_err(|e| format!("无法分配临时本地端口: {e}"))?;
    let local_port = listener
        .local_addr()
        .map_err(|e| format!("读取临时本地端口失败: {e}"))?
        .port();
    drop(listener);

    let mut args = vec![
        "-N".to_string(),
        "-o".to_string(),
        "ExitOnForwardFailure=yes".to_string(),
    ];
    args.extend(SshManager::build_base_ssh_args(conn, true)?);
    args.push("-L".to_string());
    args.push(format!(
        "127.0.0.1:{local_port}:{target_host}:{target_port}"
    ));
    args.push(conn.host.trim().to_string());

    let mut cmd = Command::new("ssh");
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("拉起临时 SSH 隧道失败: {e}"))?;

    // Wait up to 6s for local port to listen
    let deadline = Instant::now() + Duration::from_secs(6);
    while Instant::now() < deadline {
        if let Ok(Some(status)) = child.try_wait() {
            let mut err_text = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                let _ = stderr.read_to_string(&mut err_text);
            }
            let detail = err_text.trim();
            return Err(if detail.is_empty() {
                format!("SSH 隧道建立失败 (exit {:?})", status.code())
            } else {
                format!("SSH 隧道建立失败: {detail}")
            });
        }
        if TcpListener::bind(format!("127.0.0.1:{local_port}")).is_err() {
            return Ok((local_port, TempTunnelGuard { child }));
        }
        thread::sleep(Duration::from_millis(120));
    }

    let _ = child.kill();
    let _ = child.wait();
    Err("建立临时 SSH 隧道超时".to_string())
}

fn test_sqlite(db: &DatabaseAsset) -> DbTestResult {
    let start = Instant::now();
    let expanded = expand_tilde_path(&db.file_path);
    if expanded.is_empty() {
        return DbTestResult {
            success: false,
            latency_ms: start.elapsed().as_millis() as u64,
            server_info: None,
            message: "SQLite 文件路径不能为空".to_string(),
            via_ssh_tunnel: false,
        };
    }

    let path = Path::new(&expanded);
    if !path.exists() {
        return DbTestResult {
            success: false,
            latency_ms: start.elapsed().as_millis() as u64,
            server_info: None,
            message: format!("文件不存在: {expanded}"),
            via_ssh_tunnel: false,
        };
    }

    match fs::File::open(path) {
        Ok(mut f) => {
            let meta = fs::metadata(path).ok();
            let size = meta.map(|m| m.len()).unwrap_or(0);
            let mut header = [0u8; 16];
            let read_n = f.read(&mut header).unwrap_or(0);
            let is_valid_magic = read_n == 16 && &header == b"SQLite format 3\0";
            let info = if size == 0 {
                "空数据库文件 (0 B)".to_string()
            } else if is_valid_magic {
                format!("SQLite 3 数据库 ({size} bytes)")
            } else {
                format!("文件可读，但非标准 SQLite 3 头 ({size} bytes)")
            };
            DbTestResult {
                success: size == 0 || is_valid_magic,
                latency_ms: start.elapsed().as_millis() as u64,
                server_info: Some(info.clone()),
                message: if size == 0 || is_valid_magic {
                    format!("连接成功 · {info}")
                } else {
                    info
                },
                via_ssh_tunnel: false,
            }
        }
        Err(e) => DbTestResult {
            success: false,
            latency_ms: start.elapsed().as_millis() as u64,
            server_info: None,
            message: format!("无法打开 SQLite 文件: {e}"),
            via_ssh_tunnel: false,
        },
    }
}

/// Parse MySQL/MariaDB initial handshake packet (protocol v10) to extract server version string.
pub fn parse_mysql_handshake_version(buf: &[u8]) -> Option<String> {
    if buf.len() < 6 {
        return None;
    }
    // 3-byte payload len + 1-byte seq id (0) + 1-byte protocol version (10 / 0x0a)
    if buf[4] != 0x0a {
        return None;
    }
    let rest = &buf[5..];
    let nul_pos = rest.iter().position(|&b| b == 0)?;
    let version = String::from_utf8_lossy(&rest[..nul_pos]).trim().to_string();
    if version.is_empty() {
        None
    } else {
        Some(version)
    }
}

fn probe_protocol(
    db: &DatabaseAsset,
    stream: &mut TcpStream,
    timeout: Duration,
) -> (bool, Option<String>, String) {
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));

    match db.db_type {
        DatabaseType::Mysql
        | DatabaseType::Mariadb
        | DatabaseType::Oceanbase
        | DatabaseType::Polardb => {
            let mut buf = [0u8; 256];
            match stream.read(&mut buf) {
                Ok(n) if n > 5 => {
                    if let Some(ver) = parse_mysql_handshake_version(&buf[..n]) {
                        (
                            true,
                            Some(format!("Server {ver}")),
                            format!("握手成功 · 服务端版本 {ver}"),
                        )
                    } else if buf[4] == 0xff {
                        let msg = String::from_utf8_lossy(&buf[7..n]).trim().to_string();
                        (false, None, format!("服务端拒绝连接: {msg}"))
                    } else {
                        (true, None, "TCP 连通且收到服务端响应".to_string())
                    }
                }
                Ok(_) => (true, None, "TCP 端口连通".to_string()),
                Err(e) => (true, None, format!("TCP 连通（读取握手超时: {e}）")),
            }
        }
        DatabaseType::Redis => {
            let mut cmds = String::new();
            if !db.password.is_empty() {
                if !db.username.trim().is_empty() {
                    cmds.push_str(&format!(
                        "*3\r\n$4\r\nAUTH\r\n${}\r\n{}\r\n${}\r\n{}\r\n",
                        db.username.trim().len(),
                        db.username.trim(),
                        db.password.len(),
                        db.password
                    ));
                } else {
                    cmds.push_str(&format!(
                        "*2\r\n$4\r\nAUTH\r\n${}\r\n{}\r\n",
                        db.password.len(),
                        db.password
                    ));
                }
            }
            cmds.push_str("*1\r\n$4\r\nPING\r\n");

            if let Err(e) = stream.write_all(cmds.as_bytes()) {
                return (false, None, format!("发送 Redis PING 失败: {e}"));
            }
            let mut buf = [0u8; 256];
            match stream.read(&mut buf) {
                Ok(n) if n > 0 => {
                    let resp = String::from_utf8_lossy(&buf[..n]).to_string();
                    if resp.contains("+PONG") {
                        (
                            true,
                            Some("Redis PONG".to_string()),
                            "Redis 认证与 PING 校验成功 (+PONG)".to_string(),
                        )
                    } else if resp.contains("-NOAUTH") || resp.contains("-WRONGPASS") {
                        (
                            false,
                            Some("认证失败".to_string()),
                            format!("Redis 端口可达但认证失败: {}", resp.trim()),
                        )
                    } else if resp.starts_with("+OK") {
                        (
                            true,
                            Some("Redis OK".to_string()),
                            "Redis 响应正常 (+OK)".to_string(),
                        )
                    } else {
                        (
                            true,
                            Some(resp.trim().to_string()),
                            format!("Redis 响应: {}", resp.trim()),
                        )
                    }
                }
                _ => (true, None, "Redis TCP 端口连通".to_string()),
            }
        }
        DatabaseType::Postgresql => {
            // Send PostgreSQL SSLRequest (length=8, code=80877103) to confirm PG protocol listener
            let ssl_req: [u8; 8] = [0x00, 0x00, 0x00, 0x08, 0x04, 0xd2, 0x16, 0x2f];
            if stream.write_all(&ssl_req).is_ok() {
                let mut byte = [0u8; 1];
                if let Ok(1) = stream.read(&mut byte) {
                    if byte[0] == b'S' {
                        return (
                            true,
                            Some("PostgreSQL (支持 SSL)".to_string()),
                            "PostgreSQL 协议探测成功（服务端支持 SSL）".to_string(),
                        );
                    } else if byte[0] == b'N' {
                        return (
                            true,
                            Some("PostgreSQL (非 SSL)".to_string()),
                            "PostgreSQL 协议探测成功（服务端未启用 SSL）".to_string(),
                        );
                    }
                }
            }
            (true, None, "PostgreSQL TCP 端口连通".to_string())
        }
        DatabaseType::Clickhouse => {
            let req = b"GET /ping HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n";
            if stream.write_all(req).is_ok() {
                let mut buf = [0u8; 256];
                if let Ok(n) = stream.read(&mut buf) {
                    let resp = String::from_utf8_lossy(&buf[..n]);
                    if resp.contains("Ok.") || resp.contains("200 OK") {
                        return (
                            true,
                            Some("ClickHouse HTTP OK".to_string()),
                            "ClickHouse HTTP /ping 探测成功".to_string(),
                        );
                    }
                }
            }
            (true, None, "ClickHouse TCP 端口连通".to_string())
        }
        _ => (
            true,
            None,
            format!("TCP 端口连通 ({}:{})", db.host, db.port),
        ),
    }
}

pub fn test_database_connection(
    db: &DatabaseAsset,
    all_machines: &[SshMachine],
) -> DbTestResult {
    if db.db_type == DatabaseType::Sqlite {
        return test_sqlite(db);
    }

    let start = Instant::now();
    let timeout = Duration::from_secs(db.advanced.connect_timeout_secs.clamp(2, 30) as u64);

    let db_host = if db.host.trim().is_empty() {
        "127.0.0.1"
    } else {
        db.host.trim()
    };
    let db_port = db.port;
    if db_port == 0 {
        return DbTestResult {
            success: false,
            latency_ms: 0,
            server_info: None,
            message: "数据库端口无效".to_string(),
            via_ssh_tunnel: false,
        };
    }

    let mut _tunnel_guard: Option<TempTunnelGuard> = None;
    let (connect_host, connect_port, via_ssh) = if db.ssh_tunnel.enabled {
        let ssh_conn = match db.ssh_tunnel.mode {
            DbSshTunnelMode::Machine => {
                match all_machines.iter().find(|m| m.id == db.ssh_tunnel.machine_id) {
                    Some(m) => m.connection.clone(),
                    None => {
                        return DbTestResult {
                            success: false,
                            latency_ms: start.elapsed().as_millis() as u64,
                            server_info: None,
                            message: "未找到关联的 SSH 跳板机资产".to_string(),
                            via_ssh_tunnel: true,
                        };
                    }
                }
            }
            DbSshTunnelMode::Custom => SshConnectionConfig {
                host: db.ssh_tunnel.host.clone(),
                port: if db.ssh_tunnel.port == 0 {
                    22
                } else {
                    db.ssh_tunnel.port
                },
                username: db.ssh_tunnel.username.clone(),
                identity_file: db.ssh_tunnel.identity_file.clone(),
                proxy_jump: String::new(),
                server_alive_interval: 15,
                server_alive_count_max: 2,
                strict_host_key_checking: "accept-new".to_string(),
                extra_args: Vec::new(),
            },
        };

        match spawn_ephemeral_ssh_tunnel(&ssh_conn, db_host, db_port) {
            Ok((local_port, guard)) => {
                _tunnel_guard = Some(guard);
                ("127.0.0.1".to_string(), local_port, true)
            }
            Err(e) => {
                return DbTestResult {
                    success: false,
                    latency_ms: start.elapsed().as_millis() as u64,
                    server_info: None,
                    message: e,
                    via_ssh_tunnel: true,
                };
            }
        }
    } else {
        (db_host.to_string(), db_port, false)
    };

    let addr_str = format!("{connect_host}:{connect_port}");
    let sock_addr = match addr_str.to_socket_addrs().ok().and_then(|mut it| it.next()) {
        Some(a) => a,
        None => {
            return DbTestResult {
                success: false,
                latency_ms: start.elapsed().as_millis() as u64,
                server_info: None,
                message: format!("无法解析主机地址: {connect_host}"),
                via_ssh_tunnel: via_ssh,
            };
        }
    };

    match TcpStream::connect_timeout(&sock_addr, timeout) {
        Ok(mut stream) => {
            let (ok, info, msg) = probe_protocol(db, &mut stream, Duration::from_secs(3));
            DbTestResult {
                success: ok,
                latency_ms: start.elapsed().as_millis() as u64,
                server_info: info,
                message: if via_ssh {
                    format!("[经 SSH 隧道] {msg}")
                } else {
                    msg
                },
                via_ssh_tunnel: via_ssh,
            }
        }
        Err(e) => DbTestResult {
            success: false,
            latency_ms: start.elapsed().as_millis() as u64,
            server_info: None,
            message: format!("无法连接 {db_host}:{db_port}: {e}"),
            via_ssh_tunnel: via_ssh,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_mysql_v10_handshake_version() {
        let mut pkt = vec![0x20, 0x00, 0x00, 0x00, 0x0a];
        pkt.extend_from_slice(b"8.0.36-MySQL\0extra_bytes");
        assert_eq!(
            parse_mysql_handshake_version(&pkt).as_deref(),
            Some("8.0.36-MySQL")
        );
    }

    #[test]
    fn rejects_non_v10_handshake() {
        let pkt = vec![0x05, 0x00, 0x00, 0x00, 0xff, 0x15, 0x04];
        assert_eq!(parse_mysql_handshake_version(&pkt), None);
    }
}
