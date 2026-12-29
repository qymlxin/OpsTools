# Ops Tools v2 产品与架构设计文档

> **版本**：v2.0（资源解耦与项目编排架构）  
> **状态**：原型验证中  
> **核心理念**：将**基础连接资源（TAG / SSH 机器 / 隧道及扩展资源）**与**业务场景编排（项目本地环境一键搭建）**彻底解耦，实现一处维护、多处复用、一键拉起。

---

## 1. 背景与重构目标

在 v1 版本中，SSH 机器和隧道规则直接嵌套在「项目 → 环境」层级下，存在以下局限：
- **配置冗余**：多项目共用同一台跳板机或同一组中间件机器时，需要在每个项目下重复配置。
- **分类僵化**：一台机器往往同时具备多种属性（如既是 `DEV` 环境，又属于 `华东机房` 或 `公共基础设施`），单一树形归属无法满足多维检索。
- **扩展受限**：后续引入配置文件、环境变量、运维脚本等资源时，需要一个以「机器/资源池 → 项目按需引入」为底座的统一模型。

### v2 核心目标
1. **独立的「SSH 管理」模块**：
   - 左侧为目录型树形导航，支持维护 **TAG（环境/标签）** 与 **SSH 机器**。
   - **多 TAG 关联**：一台 SSH 机器可绑定 0~N 个 TAG；TAG 支持自定义颜色且**允许颜色重复**，通过**彩色小标签 + 鼠标悬停显示标签名称**实现紧凑展示与精准区分。
   - **灵活分组切换**：左侧目录支持切换 **按 TAG 分组**、**按项目分组**、**不分组（平铺）** 三种视图；按 TAG 分组时，拥有多个 TAG 的机器会在所有对应 TAG 目录下同时挂载展示。
   - **左右联动视图**：点击左侧**目录节点**（TAG / 项目 / 全部）时，右侧展示该目录下的 **SSH 机器列表**；点击左侧**具体 SSH 机器**时，右侧展示该机器的 **连接详情与隧道配置**。
2. **独立的「项目管理」模块**：
   - 左侧选择项目，右侧为该项目专属的**本地环境编排工作台**。
   - 项目通过「选择关联机器」引入已有 SSH 机器，**机器下挂载的隧道资源（及未来扩展的配置文件、环境变量、脚本等资源）自动带入项目**。
   - 提供**项目隧道一键开启 / 一键停止**（支持按项目整体或按 TAG 环境快速过滤启动），实现本地开发/测试环境的秒级搭建。

---

## 2. 领域模型设计（Schema v2）

```mermaid
erDiagram
    Tag ||--o{ MachineTag : "tagged"
    SshMachine ||--o{ MachineTag : "has tags (0..N)"
    SshMachine ||--o{ TunnelRule : "owns tunnels"
    SshMachine ||--o{ ResourceAttachment : "future: configs/scripts"
    Project ||--o{ ProjectMachineBinding : "binds machines (0..N)"
    SshMachine ||--o{ ProjectMachineBinding : "referenced by projects"

    Tag {
        string id PK
        string name
        string color "hex/preset, 可重复"
        string description
        int sortOrder
    }

    SshMachine {
        string id PK
        string name
        string description
        string[] tagIds "多对多 TAG 引用"
        SshConnectionConfig connection
        TunnelRule[] tunnels
        string createdAt
        string updatedAt
    }

    TunnelRule {
        string id PK
        string name
        bool enabled
        enum forwardType "local | remote | dynamic"
        string localBind
        u16 localPort
        string remoteHost
        u16 remotePort
    }

    Project {
        string id PK
        string name
        string description
        string color
        bool exclusiveTagMode "同项目切换 TAG 时是否互斥停旧"
        ProjectMachineBinding[] machineBindings
        string createdAt
        string updatedAt
    }

    ProjectMachineBinding {
        string machineId FK
        bool autoStart "参与项目一键开启"
        string[] disabledTunnelIds "可选: 在此项目中屏蔽的个别规则"
        string note
    }
```

### 2.1 数据结构说明（JSON Schema v2）

配置文件仍持久化在 Tauri `app_data_dir/ops-tools-config.json` 中，私钥路径统一规整为 `~/...` 便携格式。

```json
{
  "schemaVersion": 2,
  "updatedAt": "2026-12-24T06:30:00Z",
  "tags": [
    {
      "id": "tag-dev",
      "name": "DEV 开发环境",
      "color": "#3b82f6",
      "description": "研发日常联调环境",
      "sortOrder": 0
    },
    {
      "id": "tag-east",
      "name": "华东机房",
      "color": "#3b82f6",
      "description": "允许与 DEV 同色，悬停显示名称区分",
      "sortOrder": 1
    }
  ],
  "machines": [
    {
      "id": "m-dev-bastion",
      "name": "dev-bastion",
      "description": "华东开发跳板机",
      "tagIds": ["tag-dev", "tag-east"],
      "connection": {
        "host": "dev-bastion.example.com",
        "port": 22,
        "username": "devuser",
        "identityFile": "~/.ssh/id_ed25519",
        "proxyJump": "",
        "serverAliveInterval": 30,
        "serverAliveCountMax": 3,
        "strictHostKeyChecking": "accept-new",
        "extraArgs": []
      },
      "tunnels": [
        {
          "id": "r-mysql",
          "name": "MySQL",
          "enabled": true,
          "forwardType": "local",
          "localBind": "127.0.0.1",
          "localPort": 13306,
          "remoteHost": "10.10.1.20",
          "remotePort": 3306
        }
      ],
      "createdAt": "...",
      "updatedAt": "..."
    }
  ],
  "projects": [
    {
      "id": "proj-order",
      "name": "订单中心",
      "description": "核心交易与订单本地联调环境",
      "color": "#0077fa",
      "exclusiveTagMode": true,
      "machineBindings": [
        {
          "machineId": "m-dev-bastion",
          "autoStart": true,
          "disabledTunnelIds": [],
          "note": "订单库与缓存隧道"
        }
      ],
      "createdAt": "...",
      "updatedAt": "..."
    }
  ]
}
```

### 2.2 未来资源扩展机制（面向配置文件 / 环境变量 / 脚本）

为了支撑后续在「机器」与「项目」中挂载更多资源类型，模型在设计上遵循**统一资源带入模式**：
- **资源归属**：基础资源（当前为 `tunnels`，后续可扩展 `configFiles`、`envPresets`、`scripts`）挂在 `SshMachine`（或独立资源库）上。
- **项目带入**：`Project` 只需绑定 `machineId`，UI 与编排引擎自动汇总所有关联机器的资源，按资源类型分组展示（例如项目详情内的 `SSH 隧道` / `配置文件（扩展位）` / `启动脚本（扩展位）` 标签页）。
- **项目级定制**：通过 `ProjectMachineBinding` 允许项目在不修改源机器配置的前提下，勾选某台机器是否参与「一键启动」，或按需屏蔽某条不需要的隧道规则。

---

## 3. 界面信息架构与交互流程

```mermaid
flowchart LR
    Rail["左侧全局工具栏<br/>SSH管理 | 项目管理 | 备份迁移 | 主题"]
    Rail --> SSHView["模块一：SSH 管理"]
    Rail --> ProjView["模块二：项目管理"]

    SSHView --> Tree["左侧目录树<br/>分组切换: 按TAG / 按项目 / 不分组"]
    Tree -->|"点击目录节点<br/>(TAG / 项目 / 全部)"| DirList["右侧：目录 SSH 列表视图<br/>目录信息 + 筛选 + 机器列表 + 批量启停"]
    Tree -->|"点击具体机器节点"| MachineDetail["右侧：机器详情与隧道视图<br/>连接参数 + 多TAG标识 + 隧道规则表 + 实时日志"]

    ProjView --> ProjList["左侧：项目列表<br/>新建/搜索/活跃隧道计数"]
    ProjList -->|"选择项目"| ProjStage["右侧：项目工作台<br/>一键开启/停止全部隧道 + 按TAG过滤启动<br/>+ 关联机器与带入的隧道资源 + 扩展资源位"]
```

### 3.1 模块一：SSH 管理（资源维护）

#### 左侧目录树规则
1. **顶部工具栏**：
   - 右上角提供统一的 **`+` 下拉菜单按钮**，点击可选择 **「新建 SSH 机器」** 或 **「新建 / 管理 TAG」**（项目不在此页面创建，项目的增删改统一归口到独立的「项目管理」页面）。
   - 分组模式切换：`按 TAG`（默认） / `按项目` / `不分组`。
   - 搜索框：实时按目录名、机器名、Host、TAG 名过滤目录树。
2. **层级视觉区分**：
   - 一级目录（TAG / 项目）使用**彩色文件夹图标（区分展开/收起状态）** + 旋转箭头 + 加粗标题 + 数量/运行中徽标；
   - 二级机器节点使用**树形竖向/横向分支连线** + **服务器图标**（运行中变绿），一眼区分目录与机器；右侧顶部配套**可点击面包屑**（区分目录列表视图与具体机器隧道视图）。
   - 支持「全部展开 / 全部收起」快捷操作。
3. **多归属挂载机制**：
   - **按 TAG 分组**：
     - 展示所有 TAG 目录（颜色圆点 + TAG 名 + 机器数 + 运行中计数）；若存在未打 TAG 的机器，自动显示「未打标签」目录。
     - 若机器 A 同时有 `DEV` 和 `华东机房` 两个 TAG，则机器 A **同时出现在这两个目录下**，且共享同一份运行状态（在任一位置启动或选中，两处状态实时同步）。
   - **按项目分组**：
     - 展示所有项目目录 + 「未归属项目」目录；属于多个项目的机器同样多处挂载。
   - **不分组**：
     - 显示「全部 SSH 机器」平铺列表，按名称或运行状态排序。
3. **多 TAG 视觉标识（支持颜色重复）**：
   - 在左侧树节点和右侧列表中，每台机器旁展示其全部 TAG 对应的**彩色小圆点/色块**（紧凑排列，不撑破布局）。
   - **鼠标悬停任意色点**时，弹出 Tooltip 显示该 TAG 的完整名称（及备注），因此即使多个 TAG 使用相同颜色也能清晰辨识。

#### 右侧上下文联动视图
- **当左侧选中「目录节点」（如某个 TAG、某个项目或「全部机器」）**：
  - 顶部显示该目录的概览（如 TAG 色标、名称、描述、编辑 TAG、在此目录下快速「+ 新增机器」自动带上该 TAG）。
  - 下方以清晰的列表/表格展示该目录下的所有 SSH 机器：名称、多 TAG 悬停色标、主机地址、隧道启用数、运行状态、单机启停/进入详情按钮，并支持目录级「全部停止」。
- **当左侧选中「具体 SSH 机器」**：
  - 顶部展示机器名称、运行状态/运行时长/PID、所属 TAG 彩色标签（点击可编辑）、所属项目反查链接，以及主操作按钮（启动 / 停止 / 重启 / 编辑 / 克隆 / 删除）。
  - 中部为连接信息条（`HOST` / `JUMP` / `KEY` / `KEEPALIVE` + 复制 SSH 命令）与**对齐的端口转发隧道规则表**（开关、类型 `-L/-R/-D`、规则名、监听地址、方向、目标地址、一键复制地址）。
  - 底部为可折叠的**实时终端日志抽屉**。

### 3.2 模块二：项目管理（环境一键编排）

#### 左侧项目列表
- 展示所有项目（项目色条、名称、关联机器数、当前运行中的机器/隧道徽标），顶部支持搜索与新建项目。

#### 右侧项目环境工作台
1. **项目头部与一键控制区**：
   - 项目标题、说明、汇总统计（已关联机器数、带入隧道总数、当前运行中数量）。
   - 核心操作：
     - **一键开启项目隧道**：自动启动该项目下所有勾选「参与一键开启 (`autoStart`)」的机器隧道（若选择了特定 TAG 过滤，则仅启动该 TAG 下的机器，且在开启 `exclusiveTagMode` 时自动停止同项目下其他 TAG 的活跃机器，防止共用本地端口冲突！）。
     - **一键停止项目隧道**：停止该项目关联的所有活跃机器隧道。
     - **关联机器**：打开机器选择器（支持按 TAG 筛选），勾选机器加入项目，机器下的隧道等资源即刻自动带入。
2. **资源视图区（Tab 分区，面向未来扩展）**：
   - **Tab 1：SSH 隧道资源（已实现）**
     - 支持顶部按 TAG 快速筛选（`全部` / `DEV` / `TEST` / `PROD` ...）。
     - 以清晰的分组卡片/折叠表展示每台关联机器及其自动带入的隧道规则：
       - 机器栏：参与一键启动开关、机器名、多 TAG 悬停色标、Host、运行状态、单机启停、跳转至 SSH 管理编辑、移出项目。
       - 隧道明细：展示每条转发规则、本地监听地址（运行中带呼吸绿点 + 一键复制）、目标地址，以及项目级启用勾选（不破坏源机器定义）。
   - **Tab 2：配置文件 / 扩展资源（架构预留）**
     - 展示未来基于「机器/项目」带入的配置文件（如 `.env`、Nginx/K8s kubeconfig 片段、常用脚本）接入说明与扩展位。
3. **底部项目日志抽屉**：可切换查看该项目下各台机器的实时 SSH 日志。

---

## 4. 运行时与进程管理策略

1. **进程粒度统一为 `machineId`**：
   - 一台 SSH 机器在同一时刻最多运行一个 `ssh -N` 子进程（通过 `run_id` + `AtomicBool` 防竞态）。
   - 如果同一台机器同时被项目 A 和项目 B 引用，在任一页面（SSH 管理 / 项目 A / 项目 B / 系统托盘）启动或停止，所有视图通过 `ssh-state-changed` 事件实时同步状态。
2. **项目一键开启的端口冲突预检与互斥切换**：
   - 一键开启项目内多台机器前，先预检所有待启动机器的本地监听端口是否有内部冲突或已被外部进程占用，给出清晰提示。
   - 若用户使用「按 TAG 切换启动」（例如项目下同时关联了 `dev` 和 `test` 两套共用 `13306` 端口的机器），点击「切换到 TEST」会自动先停止同项目下其他 TAG 的活跃机器并等待端口释放，再依次启动 `TEST` 机器。
3. **系统托盘联动**：
   - 托盘菜单分两块：**按项目一键启停**（以及项目内 TAG 切换）与 **常用 SSH 机器快捷启停**，保持状态栏实时计数。

---

## 5. 旧配置平滑迁移策略（v1 → v2）

为保证现有用户的本地配置和导出 JSON 零损失升级，在 `config_store.rs` 加载与导入时自动检测 `schemaVersion`：
- 当检测到 `schemaVersion == 1`（包含 `ssh.projects[].environments[]`）时：
  1. 提取所有出现过的环境 `tag`（如 `dev` / `test` / `staging` / `prod`），生成对应的标准 `Tag` 列表并赋予默认颜色。
  2. 将每个 `SshEnvironment` 转换为一台独立的 `SshMachine`（名称如 `{project.name} · {env.name}` 或保留 `env.name`），绑定对应 `tagId`，完整保留 `connection` 与 `tunnels`。
  3. 保留原 `SshProject` 为 v2 `Project`，自动生成指向上述机器的 `machineBindings`。
  4. 升级完成后以 `schemaVersion: 2` 原子落盘（同时自动备份一份 `ops-tools-config.v1.bak.json` 以防回退需要）。

---

## 6. 关键边界情况与确认点

在进入正式代码开发前，结合交互原型重点确认以下细节：
1. **项目内存在多环境机器（如同时关联了 `dev` 和 `test` 且共用本地 13306 端口）时**：「一键开启」支持按所选 TAG 筛选启动，且支持切换 TAG 时自动停止旧 TAG 机器（项目可配置是否开启互斥）。
2. **同机器被多个项目引用时**：从项目 A 移除该机器不会删除 SSH 管理中的机器本体；只有主动停止或该机器本身停止时，隧道才会关闭。
3. **删除 TAG 时**：不删除该 TAG 下的机器，仅从对应机器的 `tagIds` 中移除该 TAG 引用（若机器因此无任何 TAG，自动归入「未打标签」目录）。
