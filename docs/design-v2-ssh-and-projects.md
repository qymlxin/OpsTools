# Ops Tools v2 产品与架构设计文档

> **版本**：v2.0（统一资产中心 · 数据库连接 · 机器监控 · 项目编排）  
> **技术栈**：Tauri v2 + Rust + React 19 + TypeScript + Tailwind CSS v4 + Radix UI + Lucide Icons  
> **核心理念**：借鉴 HexHub「目录（TAG）+ 资产（SSH / 数据库）」与 Navicat 多数据库配置体系，将**基础运维资产维护**与**项目维度本地环境一键搭建**彻底解耦。

---

## 1. 架构总览

```mermaid
flowchart LR
    Rail["左侧全局导航栏<br/>资产管理 | 项目管理 | 备份迁移 | 主题 | 托盘"]
    Rail --> Assets["模块一：资产管理（SSH + 数据库）"]
    Rail --> Projects["模块二：项目管理（本地环境编排）"]

    Assets --> Tree["左侧目录树<br/>右上角 + 菜单（新建 SSH / 新建数据库 / 新建 TAG）<br/>分组切换: 按TAG / 按项目 / 不分组<br/>类型过滤: 全部 / SSH / 数据库"]
    Tree -->|"点击目录节点"| DirView["右侧：目录资产列表<br/>SSH + 数据库统一列表 / 批量操作"]
    Tree -->|"点击 SSH 机器"| SshDetail["右侧：SSH 机器工作台<br/>Tab 1: 隧道配置 + 实时日志<br/>Tab 2: HexHub 风格机器实时状态监控"]
    Tree -->|"点击数据库资产"| DbDetail["右侧：数据库连接工作台<br/>连接概览 / 协议级测连 / 复制 URI & CLI"]

    Projects --> ProjList["左侧：项目列表（新建/编辑/删除项目）"]
    ProjList -->|"选择项目"| ProjDetail["右侧：项目环境工作台<br/>⚡ 一键开启项目隧道（支持按 TAG 互斥切换）<br/>Tab 1: 带入的 SSH 隧道资源<br/>Tab 2: 关联的数据库资源<br/>Tab 3: 配置文件等扩展资源位"]
```

---

## 2. 统一领域模型（Schema v2）

配置文件仍持久化在 `app_data_dir/ops-tools-config.json`，支持 `v1 → v2` 自动无损迁移（迁移前自动备份 `ops-tools-config.v1.bak.json`）。所有私钥与 SSL 证书路径统一规整为 `~/...` 便携路径。

### 2.1 Tag（目录/环境标签）
- `id`, `name`, `color`（Hex 颜色，**允许重复**）, `description`, `sortOrder`
- 一台资产可同时归属 `0..N` 个 TAG；按 TAG 分组时在所有所属 TAG 目录下挂载展示，并通过彩色小圆点 + Radix Tooltip 悬停显示完整名称。

### 2.2 SshMachine（SSH 机器资产）
- `id`, `name`, `description`, `tagIds: string[]`
- `connection`: `host`, `port`, `username`, `identityFile`, `proxyJump`, `serverAliveInterval`, `serverAliveCountMax`, `strictHostKeyChecking`, `extraArgs`
- `tunnels`: `-L`（本地）、`-R`（远程）、`-D`（SOCKS5 动态）规则列表
- **运行时监控（HexHub 风格）**：零 Agent，通过标准 SSH 命令采集远端系统信息（OS/内核/架构/Uptime/IP）、CPU（总使用率/user/sys/iowait/Load 1·5·15）、内存与 Swap、磁盘各挂载分区容量、网卡实时收发速率与累计流量、Top 进程排行。

### 2.3 DatabaseAsset（数据库资产 — 对标 Navicat 主流配置）
- **支持的数据库清单（11 种常见引擎）**：
  - 关系型：`MySQL (3306)`、`MariaDB (3306)`、`PostgreSQL (5432)`、`SQLite (本地文件)`、`SQL Server (1433)`、`Oracle (1521)`
  - 缓存与 NoSQL：`Redis (6379)`、`MongoDB (27017)`
  - 分析与分布式国产/云库：`ClickHouse (8123)`、`OceanBase (2881)`、`PolarDB (3306)`
- **分组配置项（参考 Navicat General / SSH / SSL / Advanced）**：
  - **常规**：名称、类型、多 TAG、Host、Port、初始数据库/DB 编号/ServiceName、SQLite 文件路径、用户名、密码（支持可选脱敏导出）
  - **SSH 隧道**：支持开关，可选择**直接复用已有 SSH 机器资产**（`machineId`）或自定义跳板机
  - **SSL / TLS**：支持开关、模式（`prefer`/`require`/`verify-ca`/`verify-full`）、CA/客户端证书与私钥路径（`~/...` 便携化）
  - **高级**：连接超时、只读标记、字符集、PostgreSQL Schema、MongoDB AuthSource、自定义参数
- **真实连接测试能力**：
  - SQLite 本地文件校验（存在性/权限/Magic Header）
  - TCP + 协议级探测（MySQL/MariaDB 握手解析版本号、Redis AUTH/PING 校验、PostgreSQL Startup 探测、ClickHouse HTTP `/ping` 校验、其余数据库 TCP RTT 测通），且支持**自动通过关联 SSH 机器建临时隧道完成端到端实测**。
  - 支持一键复制标准 URI 与原生 CLI 连接命令。

### 2.4 Project（项目维度精细化管理）
- 项目的创建、编辑、删除统一收口在「项目管理」页面。
- 每个项目绑定：
  - `machineBindings`: `machineId`, `autoStart`（参与项目一键开启）, `disabledTunnelIds`（项目级屏蔽个别规则，不改源机器）, `note`
  - `databaseBindings`: `databaseId`, `note`
  - `exclusiveTagMode`: 项目按 TAG 切换开启隧道时，是否自动停止同项目下其他 TAG 的活跃机器，防止本地端口冲突。
- 引入机器后自动带入该机器下挂载的隧道资源（以及后续的配置文件、环境变量等资源）。

---

## 3. CI / CD 自动化
- `.github/workflows/ci.yml`：自动执行前端 `tsc && vite build` 与 Rust `cargo test` / `cargo check`。
- `.github/workflows/release.yml`：推送 `v*` 标签自动触发多平台（macOS Apple Silicon / Intel、Windows、Linux）Tauri 打包并发布 GitHub Release。
