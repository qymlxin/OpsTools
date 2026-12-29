import type { DatabaseAsset, DatabaseType } from "@/types/assets";

export interface DbEngineMeta {
  type: DatabaseType;
  label: string;
  shortLabel: string;
  category: "关系型" | "缓存 / NoSQL" | "分析 / 分布式";
  defaultPort: number;
  defaultUser: string;
  color: string;
  isFileBased?: boolean;
  dbFieldLabel: string;
  dbFieldPlaceholder: string;
  supportsSsl: boolean;
}

export const DB_ENGINE_LIST: DbEngineMeta[] = [
  {
    type: "mysql",
    label: "MySQL",
    shortLabel: "MySQL",
    category: "关系型",
    defaultPort: 3306,
    defaultUser: "root",
    color: "#00758f",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "例如：order_db（可选）",
    supportsSsl: true,
  },
  {
    type: "mariadb",
    label: "MariaDB",
    shortLabel: "MariaDB",
    category: "关系型",
    defaultPort: 3306,
    defaultUser: "root",
    color: "#c49a6c",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "例如：app_db（可选）",
    supportsSsl: true,
  },
  {
    type: "postgresql",
    label: "PostgreSQL",
    shortLabel: "PG",
    category: "关系型",
    defaultPort: 5432,
    defaultUser: "postgres",
    color: "#336791",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "postgres",
    supportsSsl: true,
  },
  {
    type: "redis",
    label: "Redis",
    shortLabel: "Redis",
    category: "缓存 / NoSQL",
    defaultPort: 6379,
    defaultUser: "",
    color: "#dc382d",
    dbFieldLabel: "DB 编号",
    dbFieldPlaceholder: "0",
    supportsSsl: true,
  },
  {
    type: "mongodb",
    label: "MongoDB",
    shortLabel: "Mongo",
    category: "缓存 / NoSQL",
    defaultPort: 27017,
    defaultUser: "",
    color: "#10aa50",
    dbFieldLabel: "默认数据库",
    dbFieldPlaceholder: "admin",
    supportsSsl: true,
  },
  {
    type: "sqlite",
    label: "SQLite",
    shortLabel: "SQLite",
    category: "关系型",
    defaultPort: 0,
    defaultUser: "",
    color: "#0f80cc",
    isFileBased: true,
    dbFieldLabel: "数据库文件路径",
    dbFieldPlaceholder: "~/data/app.db",
    supportsSsl: false,
  },
  {
    type: "sqlserver",
    label: "SQL Server",
    shortLabel: "MSSQL",
    category: "关系型",
    defaultPort: 1433,
    defaultUser: "sa",
    color: "#cc2927",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "master",
    supportsSsl: true,
  },
  {
    type: "oracle",
    label: "Oracle",
    shortLabel: "Oracle",
    category: "关系型",
    defaultPort: 1521,
    defaultUser: "system",
    color: "#f80000",
    dbFieldLabel: "服务名 / SID",
    dbFieldPlaceholder: "ORCL / XEPDB1",
    supportsSsl: true,
  },
  {
    type: "clickhouse",
    label: "ClickHouse",
    shortLabel: "CK",
    category: "分析 / 分布式",
    defaultPort: 8123,
    defaultUser: "default",
    color: "#f59e0b",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "default",
    supportsSsl: true,
  },
  {
    type: "oceanbase",
    label: "OceanBase",
    shortLabel: "OB",
    category: "分析 / 分布式",
    defaultPort: 2881,
    defaultUser: "root",
    color: "#0066ff",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "test",
    supportsSsl: true,
  },
  {
    type: "polardb",
    label: "PolarDB",
    shortLabel: "PolarDB",
    category: "分析 / 分布式",
    defaultPort: 3306,
    defaultUser: "root",
    color: "#ff6a00",
    dbFieldLabel: "初始数据库",
    dbFieldPlaceholder: "app_db",
    supportsSsl: true,
  },
];

export const DB_ENGINE_MAP: Record<DatabaseType, DbEngineMeta> =
  Object.fromEntries(DB_ENGINE_LIST.map((m) => [m.type, m])) as Record<
    DatabaseType,
    DbEngineMeta
  >;

export function buildDatabaseUri(
  db: DatabaseAsset,
  includePassword = false,
): string {
  if (db.dbType === "sqlite") {
    return `sqlite://${db.filePath || "/path/to/db.sqlite"}`;
  }

  const host = db.host.trim() || "127.0.0.1";
  const port = db.port || DB_ENGINE_MAP[db.dbType].defaultPort;
  const user = db.username.trim();
  const pwdPart =
    includePassword && db.password
      ? `:${encodeURIComponent(db.password)}`
      : db.password
        ? ":***"
        : "";
  const auth = user
    ? `${encodeURIComponent(user)}${pwdPart}@`
    : pwdPart
      ? `${pwdPart}@`
      : "";
  const dbName = db.database.trim();

  switch (db.dbType) {
    case "mysql":
    case "mariadb":
    case "oceanbase":
    case "polardb": {
      const tenantUser =
        db.dbType === "oceanbase" && db.advanced.tenant && user
          ? `${encodeURIComponent(`${user}@${db.advanced.tenant}`)}${pwdPart}@`
          : auth;
      return `mysql://${tenantUser}${host}:${port}${dbName ? `/${dbName}` : ""}`;
    }
    case "postgresql": {
      const params: string[] = [];
      if (db.ssl.enabled && db.ssl.mode) params.push(`sslmode=${db.ssl.mode}`);
      if (db.advanced.schema) params.push(`search_path=${db.advanced.schema}`);
      const qs = params.length ? `?${params.join("&")}` : "";
      return `postgresql://${auth}${host}:${port}/${dbName || "postgres"}${qs}`;
    }
    case "redis": {
      const scheme = db.ssl.enabled ? "rediss" : "redis";
      return `${scheme}://${auth}${host}:${port}/${dbName || "0"}`;
    }
    case "mongodb": {
      const params: string[] = [];
      if (db.advanced.authSource)
        params.push(`authSource=${db.advanced.authSource}`);
      if (db.advanced.replicaSet)
        params.push(`replicaSet=${db.advanced.replicaSet}`);
      const qs = params.length ? `?${params.join("&")}` : "";
      return `mongodb://${auth}${host}:${port}/${dbName || ""}${qs}`;
    }
    case "sqlserver":
      return `sqlserver://${auth}${host}:${port}${dbName ? `;database=${dbName}` : ""}`;
    case "oracle":
      return `oracle://${auth}${host}:${port}/${db.advanced.serviceName || dbName || "ORCL"}`;
    case "clickhouse": {
      const scheme = db.ssl.enabled ? "https" : "http";
      return `${scheme}://${auth}${host}:${port}/${dbName || "default"}`;
    }
  }
}

export function buildDatabaseCliCommand(db: DatabaseAsset): string {
  const host = db.host.trim() || "127.0.0.1";
  const port = db.port || DB_ENGINE_MAP[db.dbType].defaultPort;
  const user = db.username.trim();
  const dbName = db.database.trim();

  switch (db.dbType) {
    case "sqlite":
      return `sqlite3 "${db.filePath || "app.db"}"`;
    case "mysql":
    case "mariadb":
    case "polardb":
      return `mysql -h ${host} -P ${port}${user ? ` -u ${user}` : ""}${db.password ? " -p" : ""}${dbName ? ` ${dbName}` : ""}`;
    case "oceanbase": {
      const fullUser =
        db.advanced.tenant && user ? `${user}@${db.advanced.tenant}` : user;
      return `obclient -h ${host} -P ${port}${fullUser ? ` -u '${fullUser}'` : ""}${db.password ? " -p" : ""}${dbName ? ` -D ${dbName}` : ""}`;
    }
    case "postgresql":
      return `psql -h ${host} -p ${port}${user ? ` -U ${user}` : ""}${dbName ? ` -d ${dbName}` : ""}`;
    case "redis":
      return `redis-cli -h ${host} -p ${port}${dbName ? ` -n ${dbName}` : ""}${user ? ` --user ${user}` : ""}${db.password ? " --askpass" : ""}`;
    case "mongodb":
      return `mongosh "${buildDatabaseUri(db, false)}"`;
    case "sqlserver":
      return `sqlcmd -S ${host},${port}${user ? ` -U ${user}` : ""}${dbName ? ` -d ${dbName}` : ""}`;
    case "oracle":
      return `sqlplus ${user || "system"}@${host}:${port}/${db.advanced.serviceName || dbName || "ORCL"}`;
    case "clickhouse":
      return `clickhouse-client --host ${host} --port ${port === 8123 ? 9000 : port}${user ? ` --user ${user}` : ""}${dbName ? ` --database ${dbName}` : ""}`;
  }
}
