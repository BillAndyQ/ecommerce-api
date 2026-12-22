import "dotenv/config";
import { randomBytes } from "node:crypto";
import sql from "mssql";
import { createClient } from "redis";
import { createSqlConfig, getAdminCredentials } from "../src/db/config.js";
import { prepareDatabase } from "../src/db/prepare.js";

// Si falta un servicio, lo dice claramente en vez de fallar prueba por prueba
const requireService = async (name: string, connect: () => Promise<void>) => {
  try {
    await connect();
  } catch (err) {
    throw new Error(
      `No se puede conectar con ${name}. Ejecuta "npm run services", espera unos segundos y repite.`,
      { cause: err }
    );
  }
};

const checkRedis = async () => {
  const redis = createClient({
    url: process.env.REDIS_URL || "redis://localhost:6379",
    socket: { reconnectStrategy: false, connectTimeout: 3_000 },
  });
  redis.on("error", () => {});
  await redis.connect();
  redis.destroy();
};

const checkSqlServer = async () => {
  const pool = new sql.ConnectionPool(createSqlConfig(getAdminCredentials(), "master"));
  await (await pool.connect()).close();
};

export default async function setup() {
  await requireService("Redis", checkRedis);
  await requireService("SQL Server", checkSqlServer);

  // Lo heredan los procesos que ejecutan las pruebas (ver helpers/environment.ts)
  process.env.TEST_DB_PASSWORD = `Aa1-${randomBytes(24).toString("hex")}`;
  await prepareDatabase("Northwind_Test", {
    user: "northwind_test_api",
    password: process.env.TEST_DB_PASSWORD,
  });
}
