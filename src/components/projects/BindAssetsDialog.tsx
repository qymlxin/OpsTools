import { useEffect, useState } from "react";
import { Database, Search, Server } from "lucide-react";
import {
  Button,
  Checkbox,
  ModalDialog,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TagDots,
} from "@/components/ui/primitives";
import { DB_ENGINE_MAP } from "@/lib/db-presets";
import type {
  DatabaseAsset,
  Project,
  ProjectDatabaseBinding,
  ProjectMachineBinding,
  SshMachine,
  Tag,
} from "@/types/assets";

interface BindAssetsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project;
  machines: SshMachine[];
  databases: DatabaseAsset[];
  tagsMap: Map<string, Tag>;
  onSaveBindings: (
    machineBindings: ProjectMachineBinding[],
    databaseBindings: ProjectDatabaseBinding[],
  ) => Promise<void>;
}

export function BindAssetsDialog({
  open,
  onOpenChange,
  project,
  machines,
  databases,
  tagsMap,
  onSaveBindings,
}: BindAssetsDialogProps) {
  const [machineBindings, setMachineBindings] = useState<
    ProjectMachineBinding[]
  >([]);
  const [dbBindings, setDbBindings] = useState<ProjectDatabaseBinding[]>([]);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setMachineBindings(structuredClone(project.machineBindings));
      setDbBindings(structuredClone(project.databaseBindings));
      setQuery("");
    }
  }, [open, project]);

  const q = query.trim().toLowerCase();
  const filteredMachines = machines.filter(
    (m) =>
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.connection.host.toLowerCase().includes(q) ||
      m.tagIds.some((tid) => tagsMap.get(tid)?.name.toLowerCase().includes(q)),
  );
  const filteredDbs = databases.filter(
    (d) =>
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.host.toLowerCase().includes(q) ||
      d.dbType.toLowerCase().includes(q) ||
      d.tagIds.some((tid) => tagsMap.get(tid)?.name.toLowerCase().includes(q)),
  );

  const toggleMachine = (machineId: string) => {
    setMachineBindings((prev) => {
      if (prev.some((b) => b.machineId === machineId)) {
        return prev.filter((b) => b.machineId !== machineId);
      }
      return [
        ...prev,
        { machineId, autoStart: true, disabledTunnelIds: [], note: "" },
      ];
    });
  };

  const toggleDb = (databaseId: string) => {
    setDbBindings((prev) => {
      if (prev.some((b) => b.databaseId === databaseId)) {
        return prev.filter((b) => b.databaseId !== databaseId);
      }
      return [...prev, { databaseId, note: "" }];
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveBindings(machineBindings, dbBindings);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`为项目「${project.name}」选择关联资产`}
      description="勾选 SSH 机器或数据库后，其下挂载的隧道规则与连接信息将自动带入该项目"
      maxWidth="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button variant="primary" loading={saving} onClick={handleSave}>
            保存关联 ({machineBindings.length} SSH · {dbBindings.length} DB)
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="按名称、Host 或 TAG 搜索资产..."
            className="h-8 w-full rounded-md bg-[var(--bg-app)] border border-[var(--border)] pl-8 pr-3 text-xs outline-none focus:border-[var(--accent)]"
          />
        </div>

        <Tabs defaultValue="ssh" className="space-y-3">
          <TabsList>
            <TabsTrigger value="ssh">
              <Server className="w-3.5 h-3.5" />
              SSH 机器 ({machineBindings.length}/{machines.length})
            </TabsTrigger>
            <TabsTrigger value="db">
              <Database className="w-3.5 h-3.5" />
              数据库连接 ({dbBindings.length}/{databases.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="ssh" className="space-y-1.5 max-h-72 overflow-y-auto pr-1 outline-none">
            {filteredMachines.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                暂无可选 SSH 机器，请先在「资产目录」中创建
              </div>
            ) : (
              filteredMachines.map((m) => {
                const checked = machineBindings.some(
                  (b) => b.machineId === m.id,
                );
                return (
                  <div
                    key={m.id}
                    onClick={() => toggleMachine(m.id)}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]/60"
                        : "border-[var(--border)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleMachine(m.id)}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Server className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" />
                          <span className="text-xs font-medium truncate">
                            {m.name}
                          </span>
                          <TagDots tagIds={m.tagIds} tagsMap={tagsMap} size={7} />
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
                          {m.connection.host} · 带入 {m.tunnels.length} 条隧道
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                      {checked ? "已引入" : "未引入"}
                    </span>
                  </div>
                );
              })
            )}
          </TabsContent>

          <TabsContent value="db" className="space-y-1.5 max-h-72 overflow-y-auto pr-1 outline-none">
            {filteredDbs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                暂无可选数据库连接，请先在「资产目录」中创建
              </div>
            ) : (
              filteredDbs.map((db) => {
                const checked = dbBindings.some((b) => b.databaseId === db.id);
                const eng = DB_ENGINE_MAP[db.dbType];
                return (
                  <div
                    key={db.id}
                    onClick={() => toggleDb(db.id)}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]/60"
                        : "border-[var(--border)] bg-[var(--bg-app)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleDb(db.id)}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Database
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: eng.color }}
                          />
                          <span className="text-xs font-medium truncate">
                            {db.name}
                          </span>
                          <TagDots
                            tagIds={db.tagIds}
                            tagsMap={tagsMap}
                            size={7}
                          />
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 truncate">
                          {eng.label} ·{" "}
                          {eng.isFileBased
                            ? db.filePath
                            : `${db.host}:${db.port}`}
                        </div>
                      </div>
                    </div>
                    <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                      {checked ? "已引入" : "未引入"}
                    </span>
                  </div>
                );
              })
            )}
          </TabsContent>
        </Tabs>
      </div>
    </ModalDialog>
  );
}
