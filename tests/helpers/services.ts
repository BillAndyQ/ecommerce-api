import "./environment.js";
import { closeAdminPool, getAdminPool } from "./admin.js";
import { connectRedis, disconnectRedis, withRedis } from "../../src/db/redis.js";
import { closeDbPool, getDbPool } from "../../src/db/sqlserver.js";

export const startServices = async () => {
  const { recordset } = await (await getDbPool()).request().query("SELECT DB_NAME() AS name");
  if (recordset[0].name !== "Northwind_Test") {
    throw new Error("Las pruebas no están usando la base de pruebas");
  }
  await connectRedis();
  await withRedis((redis) => redis.flushDb()); // Base 15, solo para pruebas
};

// Deja vacías las tablas y claves propias; los datos de Northwind no se tocan
export const resetUsers = async () => {
  await (await getAdminPool()).request().query("DELETE FROM AppUsers");
  await withRedis((redis) => redis.flushDb());
};

export const stopServices = async () => {
  disconnectRedis();
  await closeDbPool();
  await closeAdminPool();
};
