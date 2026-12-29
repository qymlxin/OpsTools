import { useEffect, useMemo, useState } from "react";
import {
  Banner,
  Button,
  Collapsible,
  Divider,
  Input,
  InputNumber,
  Select,
  SideSheet,
  Space,
  Switch,
  Tag,
  Typography,
} from "@douyinfe/semi-ui-19";
import {
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconDeleteStroked,
  IconFolderOpen,
  IconImport,
  IconPlus,
} from "@douyinfe/semi-icons";
import {
  buildSshCommandPreview,
  createId,
  formatShellArgs,
  parseShellArgs,
} from "@/lib/utils";
import {
  listLocalSshKeys,
  listSystemSshHosts,
  pickIdentityFile,
} from "@/lib/tauri";
import type {
  ForwardType,
  SshConfigHostEntry,
  SshEnvironment,
  TunnelRule,
} from "@/types/ssh";

interface EnvironmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingEnv: SshEnvironment | null;
  projectName: string;
  onSave: (env: SshEnvironment) => void;
  onNotify: (msg: string) => void;
}

const { Text } = Typography;

const ENV_PRESETS = [
  { name: "dev", tag: "dev" },
  { name: "test", tag: "test" },
  { name: "staging", tag: "staging" },
  { name: "prod", tag: "prod" },
] as const;

const RULE_TEMPLATES: Array<{
  label: string;
  rule: Omit<TunnelRule, "id">;
}> = [
  {
    label: "MySQL",
    rule: {
      name: "MySQL",
      enabled: true,
      forwardType: "local",
      localBind: "127.0.0.1",
      localPort: 13306,
      remoteHost: "127.0.0.1",
      remotePort: 3306,
    },
  },
  {
    label: "Redis",
    rule: {
      name: "Redis",
      enabled: true,
      forwardType: "local",
      localBind: "127.0.0.1",
      localPort: 16379,
      remoteHost: "127.0.0.1",
      remotePort: 6379,
    },
  },
  {
    label: "Postgres",
    rule: {
      name: "PostgreSQL",
      enabled: true,
      forwardType: "local",
      localBind: "127.0.0.1",
      localPort: 15432,
      remoteHost: "127.0.0.1",
      remotePort: 5432,
    },
  },
  {
    label: "SOCKS5",
    rule: {
      name: "SOCKS5 代理",
      enabled: true,
      forwardType: "dynamic",
      localBind: "127.0.0.1",
      localPort: 10808,
      remoteHost: "",
      remotePort: 0,
    },
  },
];

function createEmptyEnv(): SshEnvironment {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: "dev",
    tag: "dev",
    description: "",
    connection: {
      host: "",
      port: 22,
      username: "",
      identityFile: "",
      proxyJump: "",
      serverAliveInterval: 30,
      serverAliveCountMax: 3,
      strictHostKeyChecking: "accept-new",
      extraArgs: [],
    },
    tunnels: [
      {
        id: createId(),
        name: "MySQL",
        enabled: true,
        forwardType: "local",
        localBind: "127.0.0.1",
        localPort: 13306,
        remoteHost: "127.0.0.1",
        remotePort: 3306,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };
}

export function EnvironmentDialog({
  open,
  onOpenChange,
  editingEnv,
  projectName,
  onSave,
  onNotify,
}: EnvironmentDialogProps) {
  const [draft, setDraft] = useState<SshEnvironment>(() => createEmptyEnv());
  const [extraArgsText, setExtraArgsText] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [sshHosts, setSshHosts] = useState<SshConfigHostEntry[]>([]);
  const [localKeys, setLocalKeys] = useState<string[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      const next = editingEnv
        ? structuredClone(editingEnv)
        : createEmptyEnv();
      setDraft(next);
      setExtraArgsText(formatShellArgs(next.connection.extraArgs || []));
      setShowAdvanced(
        Boolean(
          next.connection.extraArgs?.length ||
            next.connection.serverAliveInterval !== 30 ||
            next.connection.strictHostKeyChecking !== "accept-new",
        ),
      );
      setError("");

      listSystemSshHosts()
        .then(setSshHosts)
        .catch(() => setSshHosts([]));
      listLocalSshKeys()
        .then(setLocalKeys)
        .catch(() => setLocalKeys([]));
    }
  }, [open, editingEnv]);

  const draftWithExtra = useMemo<SshEnvironment>(() => {
    const extraArgs = parseShellArgs(extraArgsText);
    return {
      ...draft,
      connection: {
        ...draft.connection,
        extraArgs,
      },
    };
  }, [draft, extraArgsText]);

  const commandPreview = useMemo(
    () => buildSshCommandPreview(draftWithExtra),
    [draftWithExtra],
  );

  const updateConnection = <K extends keyof SshEnvironment["connection"]>(
    key: K,
    value: SshEnvironment["connection"][K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      connection: { ...prev.connection, [key]: value },
    }));
  };

  const applySshHostEntry = (alias: string) => {
    const entry = sshHosts.find((h) => h.alias === alias);
    if (!entry) return;
    setDraft((prev) => ({
      ...prev,
      connection: {
        ...prev.connection,
        host: entry.hostName || entry.alias,
        port: entry.port || 22,
        username: entry.user || prev.connection.username,
        identityFile: entry.identityFile || prev.connection.identityFile,
        proxyJump: entry.proxyJump || prev.connection.proxyJump,
      },
    }));
    onNotify(`已从 ~/.ssh/config 导入主机 "${entry.alias}"`);
  };

  const handleBrowseKey = async () => {
    const selected = await pickIdentityFile();
    if (selected) {
      updateConnection("identityFile", selected);
    }
  };

  const addRule = (template?: Omit<TunnelRule, "id">) => {
    const newRule: TunnelRule = template
      ? { ...template, id: createId() }
      : {
          id: createId(),
          name: `服务 ${draft.tunnels.length + 1}`,
          enabled: true,
          forwardType: "local",
          localBind: "127.0.0.1",
          localPort: 18080 + draft.tunnels.length,
          remoteHost: "127.0.0.1",
          remotePort: 8080,
        };
    setDraft((prev) => ({
      ...prev,
      tunnels: [...prev.tunnels, newRule],
    }));
  };

  const updateRule = <K extends keyof TunnelRule>(
    id: string,
    key: K,
    value: TunnelRule[K],
  ) => {
    setDraft((prev) => ({
      ...prev,
      tunnels: prev.tunnels.map((r) =>
        r.id === id ? { ...r, [key]: value } : r,
      ),
    }));
  };

  const removeRule = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      tunnels: prev.tunnels.filter((r) => r.id !== id),
    }));
  };

  const handleSubmit = () => {
    if (!draftWithExtra.name.trim()) {
      setError("请填写环境名称（例如 dev / test / prod）");
      return;
    }
    if (!draftWithExtra.connection.host.trim()) {
      setError("请填写 SSH 主机地址（IP / 域名 / ~/.ssh/config 别名）");
      return;
    }
    if (draftWithExtra.tunnels.length === 0) {
      setError("请至少添加一条端口转发规则");
      return;
    }
    for (const rule of draftWithExtra.tunnels) {
      if (!rule.localPort || rule.localPort < 1 || rule.localPort > 65535) {
        setError(`规则「${rule.name || "未命名"}」的本地端口必须在 1~65535 之间`);
        return;
      }
      if (
        rule.forwardType !== "dynamic" &&
        (!rule.remotePort || rule.remotePort < 1 || rule.remotePort > 65535)
      ) {
        setError(`规则「${rule.name || "未命名"}」的目标端口必须在 1~65535 之间`);
        return;
      }
    }

    const now = new Date().toISOString();
    onSave({
      ...draftWithExtra,
      name: draftWithExtra.name.trim(),
      description: draftWithExtra.description.trim(),
      updatedAt: now,
    });
    onOpenChange(false);
  };

  return (
    <SideSheet
      visible={open}
      onCancel={() => onOpenChange(false)}
      width={720}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span>
            {editingEnv
              ? `编辑环境 · ${editingEnv.name}`
              : `新建环境 · ${projectName}`}
          </span>
        </div>
      }
      footer={
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button onClick={() => onOpenChange(false)}>取消</Button>
          <Button theme="solid" type="primary" onClick={handleSubmit}>
            {editingEnv ? "保存环境配置" : "创建环境"}
          </Button>
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {error && (
          <Banner
            type="danger"
            fullMode={false}
            closeIcon={null}
            description={error}
          />
        )}

        {/* Section 1: Environment Info */}
        <section>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
            }}
          >
            <Text strong>1. 环境信息</Text>
            <Space spacing={6}>
              {ENV_PRESETS.map((preset) => (
                <Button
                  key={preset.name}
                  size="small"
                  theme="light"
                  type="tertiary"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      name: preset.name,
                      tag: preset.tag,
                    }))
                  }
                >
                  {preset.name}
                </Button>
              ))}
            </Space>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 150px 1.4fr",
              gap: 10,
            }}
          >
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                环境名称 *
              </Text>
              <Input
                value={draft.name}
                onChange={(val) => setDraft((prev) => ({ ...prev, name: val }))}
                placeholder="dev / test / prod"
              />
            </div>
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                环境标签
              </Text>
              <Select
                value={draft.tag}
                onChange={(val) =>
                  setDraft((prev) => ({ ...prev, tag: String(val) }))
                }
                style={{ width: "100%" }}
                optionList={[
                  { value: "dev", label: "DEV（开发）" },
                  { value: "test", label: "TEST（测试）" },
                  { value: "staging", label: "STAGING（预发）" },
                  { value: "prod", label: "PROD（生产）" },
                  { value: "custom", label: "CUSTOM（自定义）" },
                ]}
              />
            </div>
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                备注说明
              </Text>
              <Input
                value={draft.description}
                onChange={(val) =>
                  setDraft((prev) => ({ ...prev, description: val }))
                }
                placeholder="例如：华东测试机房跳板机"
              />
            </div>
          </div>
        </section>

        <Divider margin="2px" />

        {/* Section 2: SSH Connection */}
        <section>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 10,
            }}
          >
            <Text strong>2. SSH 连接与跳板机</Text>
            {sshHosts.length > 0 && (
              <Select
                size="small"
                prefix={<IconImport />}
                placeholder="从 ~/.ssh/config 一键导入"
                style={{ width: 220 }}
                onChange={(val) => applySshHostEntry(String(val))}
                optionList={sshHosts.map((h) => ({
                  value: h.alias,
                  label: h.hostName ? `${h.alias} (${h.hostName})` : h.alias,
                }))}
              />
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.6fr 96px 1fr",
              gap: 10,
              marginBottom: 10,
            }}
          >
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                主机地址 (Host) *
              </Text>
              <Input
                value={draft.connection.host}
                onChange={(val) => updateConnection("host", val)}
                placeholder="bastion.example.com / 10.0.1.2"
                inputStyle={{ fontFamily: "var(--font-mono)" }}
              />
            </div>
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                端口
              </Text>
              <InputNumber
                hideButtons
                min={1}
                max={65535}
                value={draft.connection.port}
                onChange={(val) =>
                  updateConnection("port", Number(val) || 22)
                }
                style={{ width: "100%", fontFamily: "var(--font-mono)" }}
              />
            </div>
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                用户名（可选）
              </Text>
              <Input
                value={draft.connection.username}
                onChange={(val) => updateConnection("username", val)}
                placeholder="root / ubuntu"
                inputStyle={{ fontFamily: "var(--font-mono)" }}
              />
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.35fr 1fr",
              gap: 10,
              marginBottom: 8,
            }}
          >
            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                私钥文件（自动保存为 ~/... 便携路径）
              </Text>
              <div style={{ display: "flex", gap: 6 }}>
                <Input
                  value={draft.connection.identityFile}
                  onChange={(val) => updateConnection("identityFile", val)}
                  placeholder="~/.ssh/id_ed25519（留空用 ssh-agent）"
                  inputStyle={{ fontFamily: "var(--font-mono)" }}
                  style={{ flex: 1 }}
                />
                <Button
                  icon={<IconFolderOpen />}
                  onClick={handleBrowseKey}
                  title="选择私钥文件"
                />
              </div>
              {localKeys.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 4,
                    marginTop: 6,
                  }}
                >
                  {localKeys.slice(0, 5).map((k) => (
                    <Tag
                      key={k}
                      size="small"
                      type="light"
                      style={{ cursor: "pointer", fontFamily: "var(--font-mono)" }}
                      onClick={() => updateConnection("identityFile", k)}
                    >
                      {k}
                    </Tag>
                  ))}
                </div>
              )}
            </div>

            <div>
              <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                跳板机 ProxyJump (-J，可选)
              </Text>
              <Input
                value={draft.connection.proxyJump}
                onChange={(val) => updateConnection("proxyJump", val)}
                placeholder="user@jump-host:22"
                inputStyle={{ fontFamily: "var(--font-mono)" }}
              />
              <Text type="tertiary" size="small" style={{ display: "block", marginTop: 6, lineHeight: "17px" }}>
                后台隧道以非交互模式 (BatchMode) 运行，请使用免密私钥或先通过 ssh-add 加入 ssh-agent。
              </Text>
            </div>
          </div>

          <Button
            theme="borderless"
            type="tertiary"
            size="small"
            icon={showAdvanced ? <IconChevronDown /> : <IconChevronRight />}
            onClick={() => setShowAdvanced((v) => !v)}
            style={{ paddingLeft: 0 }}
          >
            高级连接参数（心跳保活 / StrictHostKeyChecking / 额外参数）
          </Button>

          <Collapsible isOpen={showAdvanced}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr 1.2fr 1.2fr",
                gap: 10,
                padding: 12,
                marginTop: 6,
                borderRadius: 8,
                background: "var(--semi-color-fill-0)",
                border: "1px solid var(--semi-color-border)",
              }}
            >
              <div>
                <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                  心跳间隔 (秒)
                </Text>
                <InputNumber
                  size="small"
                  hideButtons
                  min={5}
                  value={draft.connection.serverAliveInterval}
                  onChange={(val) =>
                    updateConnection("serverAliveInterval", Number(val) || 30)
                  }
                  style={{ width: "100%" }}
                />
              </div>
              <div>
                <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                  最大重试次数
                </Text>
                <InputNumber
                  size="small"
                  hideButtons
                  min={1}
                  value={draft.connection.serverAliveCountMax}
                  onChange={(val) =>
                    updateConnection("serverAliveCountMax", Number(val) || 3)
                  }
                  style={{ width: "100%" }}
                />
              </div>
              <div>
                <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                  HostKey 校验
                </Text>
                <Select
                  size="small"
                  value={draft.connection.strictHostKeyChecking}
                  onChange={(val) =>
                    updateConnection("strictHostKeyChecking", String(val))
                  }
                  style={{ width: "100%" }}
                  optionList={[
                    { value: "accept-new", label: "accept-new" },
                    { value: "yes", label: "yes" },
                    { value: "no", label: "no" },
                  ]}
                />
              </div>
              <div>
                <Text size="small" type="secondary" style={{ display: "block", marginBottom: 4 }}>
                  额外 SSH 参数
                </Text>
                <Input
                  size="small"
                  value={extraArgsText}
                  onChange={(val) => setExtraArgsText(val)}
                  placeholder="-C -4"
                  inputStyle={{ fontFamily: "var(--font-mono)" }}
                />
              </div>
            </div>
          </Collapsible>
        </section>

        <Divider margin="2px" />

        {/* Section 3: Forwarding Rules */}
        <section>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <Space spacing={8}>
              <Text strong>3. 端口转发规则</Text>
              <Tag size="small" color="blue">
                {draft.tunnels.length} 条
              </Tag>
            </Space>
            <Space spacing={6}>
              {RULE_TEMPLATES.map((tpl) => (
                <Button
                  key={tpl.label}
                  size="small"
                  theme="light"
                  type="tertiary"
                  icon={<IconPlus />}
                  onClick={() => addRule(tpl.rule)}
                >
                  {tpl.label}
                </Button>
              ))}
              <Button
                size="small"
                theme="light"
                type="primary"
                icon={<IconPlus />}
                onClick={() => addRule()}
              >
                自定义
              </Button>
            </Space>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "36px 96px 104px 1.2fr 1.2fr 30px",
              gap: 8,
              padding: "0 10px 6px 10px",
            }}
          >
            <Text type="tertiary" size="small" style={{ textAlign: "center" }}>启用</Text>
            <Text type="tertiary" size="small">规则名称</Text>
            <Text type="tertiary" size="small">转发类型</Text>
            <Text type="tertiary" size="small">监听地址 (-L/-D 本地 · -R 远端)</Text>
            <Text type="tertiary" size="small">目标地址 (-L 远端 · -R 本地)</Text>
            <span />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {draft.tunnels.map((rule) => (
              <div
                key={rule.id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "36px 96px 104px 1.2fr 1.2fr 30px",
                  alignItems: "center",
                  gap: 8,
                  padding: 10,
                  borderRadius: 8,
                  border: "1px solid var(--semi-color-border)",
                  background: "var(--semi-color-bg-2)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <Switch
                    size="small"
                    checked={rule.enabled}
                    onChange={(checked) => updateRule(rule.id, "enabled", checked)}
                  />
                </div>
                <Input
                  size="small"
                  value={rule.name}
                  onChange={(val) => updateRule(rule.id, "name", val)}
                  placeholder="服务名"
                />
                <Select
                  size="small"
                  value={rule.forwardType}
                  onChange={(val) =>
                    updateRule(rule.id, "forwardType", val as ForwardType)
                  }
                  style={{ width: "100%" }}
                  optionList={[
                    { value: "local", label: "本地 (-L)" },
                    { value: "remote", label: "远程 (-R)" },
                    { value: "dynamic", label: "代理 (-D)" },
                  ]}
                />
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <Input
                    size="small"
                    value={rule.localBind}
                    onChange={(val) => updateRule(rule.id, "localBind", val)}
                    placeholder={rule.forwardType === "remote" ? "远端绑定" : "127.0.0.1"}
                    inputStyle={{ fontFamily: "var(--font-mono)", fontSize: 12 }}
                  />
                  <Text type="tertiary">:</Text>
                  <InputNumber
                    size="small"
                    hideButtons
                    value={rule.localPort || undefined}
                    onChange={(val) =>
                      updateRule(rule.id, "localPort", Number(val) || 0)
                    }
                    placeholder={rule.forwardType === "remote" ? "远端端口" : "本地端口"}
                    style={{ width: 82, fontFamily: "var(--font-mono)" }}
                  />
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {rule.forwardType === "dynamic" ? (
                    <Text type="tertiary" size="small">
                      SOCKS5 动态转发
                    </Text>
                  ) : (
                    <>
                      <Input
                        size="small"
                        value={rule.remoteHost}
                        onChange={(val) => updateRule(rule.id, "remoteHost", val)}
                        placeholder={rule.forwardType === "remote" ? "本地主机" : "目标主机"}
                        inputStyle={{
                          fontFamily: "var(--font-mono)",
                          fontSize: 12,
                        }}
                      />
                      <Text type="tertiary">:</Text>
                      <InputNumber
                        size="small"
                        hideButtons
                        value={rule.remotePort || undefined}
                        onChange={(val) =>
                          updateRule(rule.id, "remotePort", Number(val) || 0)
                        }
                        placeholder={rule.forwardType === "remote" ? "本地端口" : "目标端口"}
                        style={{ width: 82, fontFamily: "var(--font-mono)" }}
                      />
                    </>
                  )}
                </div>
                <Button
                  size="small"
                  theme="borderless"
                  type="danger"
                  icon={<IconDeleteStroked />}
                  disabled={draft.tunnels.length <= 1}
                  onClick={() => removeRule(rule.id)}
                />
              </div>
            ))}
          </div>
        </section>

        {/* Live SSH Command Preview */}
        <section>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 6,
            }}
          >
            <Text size="small" type="tertiary">
              等效 SSH 命令预览
            </Text>
            <Button
              size="small"
              theme="borderless"
              icon={<IconCopy />}
              onClick={() => {
                navigator.clipboard.writeText(commandPreview);
                onNotify("已复制 SSH 命令");
              }}
            >
              复制命令
            </Button>
          </div>
          <pre className="cmd-preview-box">{commandPreview}</pre>
        </section>
      </div>
    </SideSheet>
  );
}
