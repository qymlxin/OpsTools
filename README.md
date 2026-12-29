# Ops Tools

轻量级跨平台个人开发运维桌面工具箱，基于 **Tauri v2 + Rust + React 19 + Tailwind CSS v4 + Radix UI** 构建。

## 核心功能（v0.2.0）

- **统一资产目录（SSH 机器 + 数据库连接）**
  - 左侧树形目录支持 **按 TAG / 按项目 / 不分组** 三种视图，以及 **全部 / SSH / 数据库** 类型过滤；
  - 右上角统一 `+` 下拉菜单支持新建 SSH 机器、新建数据库连接、管理 TAG；
  - **多 TAG 挂载**：资产支持绑定多个 TAG，按 TAG 分组时会在对应目录下同时挂载，彩色圆点支持颜色重复并通过悬停提示区分名称；
  - 点击目录节点展示该目录下的统一资产列表，点击具体资产进入详情工作台。
- **SSH 端口转发隧道 & 免 Agent 主机状态监控**
  - 支持 `-L`（本地）、`-R`（远程）、`-D`（SOCKS5 动态）转发与 `-J` ProxyJump，支持从 `~/.ssh/config`（含 `Include` 与 `Key=Value`）一键导入；
  - 内置 **HexHub 风格实时主机监控**：免 Agent 通过 SSH 采集系统信息、CPU 使用率与 Load Average、内存与 Swap、各磁盘挂载分区容量、网卡实时上下行速率与 Top 进程，支持自动轮询刷新与 SVG 趋势折线。
- **多引擎数据库连接管理（对标 Navicat 常见配置）**
  - 内置 11 种主流引擎：MySQL、MariaDB、PostgreSQL、Redis、MongoDB、SQLite、SQL Server、Oracle、ClickHouse、OceanBase、PolarDB；
  - 支持常规参数、**SSH 隧道（可直接复用已有 SSH 机器资产）**、SSL / TLS 证书与高级参数；
  - 支持协议级真实连通性测试（含延迟与版本/握手信息回显）以及一键复制标准 URI 和 CLI 命令。
- **项目维度精细化编排**
  - 独立的「项目管理」页面，按业务项目关联 SSH 机器与数据库资产，自动带入机器下挂载的隧道资源；
  - 支持 **⚡ 一键开启项目隧道**（以及按 TAG 互斥切换环境，防止共用本地端口冲突）与系统托盘常驻快捷控制。
- **跨电脑迁移 & v1 无损升级**
  - 单文件 JSON 配置持久化，私钥与证书自动规整为 `~/...` 便携路径，导出时支持一键清除数据库密码；自动兼容并迁移旧版 Schema v1 配置。

详细架构设计见 [docs/design-v2-ssh-and-projects.md](docs/design-v2-ssh-and-projects.md)。

## 本地开发与构建

```bash
# 安装前端依赖
npm install

# 启动 Tauri 桌面端开发模式
npm run tauri dev

# 前端构建检查
npm run build

# 运行 Rust 后端单元测试
cargo test --manifest-path src-tauri/Cargo.toml
```

## CI 与 Release

- 推送到 `main` 或发起 PR 自动运行 `.github/workflows/ci.yml`（前端 Typecheck/Build + Linux/macOS Rust 单元测试）。
- 推送 `v*` 标签（如 `git tag v0.2.0 && git push origin v0.2.0`）自动触发 `.github/workflows/release.yml` 构建 macOS（Apple Silicon / Intel）、Windows、Linux 跨平台安装包并发布 GitHub Release。
