import "dotenv/config";
import { runMigrations } from "./migrations.js";
import { closeDbPool, getDbPool } from "./sqlserver.js";

try {
  const applied = await runMigrations(await getDbPool());
  console.log(applied.length ? `Aplicadas: ${applied.join(", ")}` : "Nada pendiente");
} catch (err) {
  console.error("Error aplicando migraciones:", err);
  process.exitCode = 1;
} finally {
  await closeDbPool().catch(() => {});
}
