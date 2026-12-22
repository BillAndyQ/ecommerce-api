import sql from "mssql";
import { ensureApiUser } from "./apiUser.js";
import { createSqlConfig, getAdminCredentials, type Credentials } from "./config.js";
import { runMigrations } from "./migrations.js";
import { createNorthwindIfMissing } from "./northwind.js";

// Deja la base lista para la API. Se puede repetir: solo hace lo que falte
export const prepareDatabase = async (name: string, apiUser: Credentials) => {
  const created = await createNorthwindIfMissing(name);

  const pool = await new sql.ConnectionPool(createSqlConfig(getAdminCredentials(), name)).connect();
  try {
    const applied = await runMigrations(pool);
    await ensureApiUser(pool, apiUser);
    return { created, applied };
  } finally {
    await pool.close();
  }
};
