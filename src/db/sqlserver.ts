import sql from "mssql";
import { createSqlConfig, getApiCredentials, getDatabaseName } from "./config.js";

const POOL = {
  max: 10,
  min: 0,
  idleTimeoutMillis: 30000,
};

let poolPromise: Promise<sql.ConnectionPool> | null = null;

export const getDbPool = async (): Promise<sql.ConnectionPool> => {
  if (!poolPromise) {
    poolPromise = sql
      .connect({ ...createSqlConfig(getApiCredentials(), getDatabaseName()), pool: POOL })
      .catch((err) => {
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