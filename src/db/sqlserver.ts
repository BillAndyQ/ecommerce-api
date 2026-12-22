import sql, { type config as SqlConfig } from "mssql";

const sqlConfig: SqlConfig = {
  server: process.env.DB_SERVER ?? "localhost",
  port: Number(process.env.DB_PORT) || 1433,
  database: process.env.DB_DATABASE ?? "",
  user: process.env.DB_USER ?? "",
  password: process.env.DB_PASSWORD ?? "",
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
  options: {
    encrypt: process.env.DB_ENCRYPT !== "false",
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE === "true",
  },
};

let poolPromise: Promise<sql.ConnectionPool> | null = null;

export const getDbPool = async (): Promise<sql.ConnectionPool> => {
  if (!poolPromise) {
    poolPromise = sql.connect(sqlConfig).catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
};

export const closeDbPool = async (): Promise<void> => {
  if (poolPromise) {
    const pool = await poolPromise;
    await pool.close();
    poolPromise = null;
  }
};