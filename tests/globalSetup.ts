import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import sql from "mssql";
import { createClient } from "redis";
import { ensureApiUser } from "../src/db/apiUser.js";
import { createSqlConfig, getAdminCredentials } from "../src/db/config.js";
import { runMigrations } from "../src/db/migrations.js";

export const TEST_DATABASE = "Northwind_Test";

const connect = (database: string) =>
  new sql.ConnectionPool({
    ...createSqlConfig(getAdminCredentials(), database),
    requestTimeout: 60_000,
    pool: { min: 1, max: 1 }, // Los SET del script deben valer para todos los bloques
  }).connect();

// northwind.sql empieza borrando y creando la base "Northwind".
// Aquí solo se ejecuta lo que viene después de `use "Northwind"`.
const readNorthwindBatches = async () => {
  const script = await readFile(new URL("../northwind.sql", import.meta.url), "utf16le");
  const batches = script.split(/^\s*GO\s*$/gim).map((batch) => batch.trim());
  const start = batches.findIndex((batch) => /^use\s+"Northwind"$/i.test(batch));
  if (start === -1) throw new Error('No se encontró `use "Northwind"` en northwind.sql');

  const content = batches.slice(start + 1).filter(Boolean);
  if (content.some((batch) => /^\s*use\s|\b(drop|create|alter)\s+database\b/im.test(batch))) {
    throw new Error("northwind.sql cambia de base de datos: no es seguro usarlo en las pruebas");
  }
  return ["SET QUOTED_IDENTIFIER ON", "SET DATEFORMAT mdy", ...content];
};

// Si falta un servicio, lo dice claramente en vez de fallar prueba por prueba
const requireService = async <T>(name: string, connection: Promise<T>): Promise<T> => {
  try {
    return await connection;
  } catch (err) {
    throw new Error(
      `No se puede conectar con ${name}. Ejecuta "docker compose up -d", espera unos segundos y repite.`,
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

export default async function setup() {
  await requireService("Redis", checkRedis());
  const master = await requireService("SQL Server", connect("master"));
  try {
    const { recordset } = await master.request().query<{ id: number | null }>(
      `SELECT OBJECT_ID('${TEST_DATABASE}.dbo.TestDataLoaded') AS id`
    );
    if (recordset[0]?.id == null) {
      // No existe o quedó a medias: se crea de nuevo
      await master.request().batch(`
        IF DB_ID('${TEST_DATABASE}') IS NOT NULL
        BEGIN
          ALTER DATABASE [${TEST_DATABASE}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
          DROP DATABASE [${TEST_DATABASE}];
        END
        CREATE DATABASE [${TEST_DATABASE}];
      `);
      const pool = await connect(TEST_DATABASE);
      try {
        for (const batch of await readNorthwindBatches()) {
          await pool.request().batch(batch);
        }
        await pool.request().batch("CREATE TABLE dbo.TestDataLoaded (Done bit)");
      } finally {
        await pool.close();
      }
    }
  } finally {
    await master.close();
  }

  const pool = await connect(TEST_DATABASE);
  try {
    await runMigrations(pool);
    // Lo heredan los procesos que ejecutan las pruebas (ver helpers/environment.ts)
    process.env.TEST_DB_PASSWORD = `Aa1-${randomBytes(24).toString("hex")}`;
    await ensureApiUser(pool, {
      user: "northwind_test_api",
      password: process.env.TEST_DB_PASSWORD,
    });
  } finally {
    await pool.close();
  }
}
