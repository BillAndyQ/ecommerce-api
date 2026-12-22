import "./environment.js";
import sql from "mssql";
import { createSqlConfig, getAdminCredentials } from "../../src/db/config.js";

// Prepara y revisa datos con permisos que la API no tiene
let pool: Promise<sql.ConnectionPool> | null = null;

export const getAdminPool = (): Promise<sql.ConnectionPool> =>
  (pool ??= new sql.ConnectionPool(
    createSqlConfig(getAdminCredentials(), "Northwind_Test")
  ).connect());

export const closeAdminPool = async (): Promise<void> => {
  await (await pool)?.close();
  pool = null;
};
