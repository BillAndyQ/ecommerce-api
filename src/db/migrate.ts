import "dotenv/config";
import sql from "mssql";
import { ensureApiUser } from "./apiUser.js";
import {
  createSqlConfig,
  getAdminCredentials,
  getApiCredentials,
  getDatabaseName,
} from "./config.js";
import { runMigrations } from "./migrations.js";

let pool: sql.ConnectionPool | undefined;
try {
  const credentials = getApiCredentials();
  pool = await new sql.ConnectionPool(
    createSqlConfig(getAdminCredentials(), getDatabaseName())
  ).connect();

  const applied = await runMigrations(pool);
  console.log(applied.length ? `Aplicadas: ${applied.join(", ")}` : "Nada pendiente");

  await ensureApiUser(pool, credentials);
  console.log(`Usuario de la API listo: ${credentials.user}`);
} catch (err) {
  console.error("Error preparando la base:", err);
  process.exitCode = 1;
} finally {
  await pool?.close();
}
