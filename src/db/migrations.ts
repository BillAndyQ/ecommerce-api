import { readdir, readFile } from "node:fs/promises";
import sql from "mssql";

const MIGRATIONS_DIR = new URL("../../db/migrations/", import.meta.url);

// Aplica, en orden y una sola vez, los scripts de db/migrations.
// Cada script y su registro van en la misma transacción.
export const runMigrations = async (pool: sql.ConnectionPool): Promise<string[]> => {
  await pool.request().query(`
    IF OBJECT_ID('dbo.SchemaMigrations') IS NULL
      CREATE TABLE dbo.SchemaMigrations (
        Name varchar(200) NOT NULL CONSTRAINT PK_SchemaMigrations PRIMARY KEY,
        AppliedAt datetime2(0) NOT NULL CONSTRAINT DF_SchemaMigrations_AppliedAt DEFAULT SYSUTCDATETIME()
      );
  `);

  const { recordset } = await pool
    .request()
    .query<{ Name: string }>("SELECT Name FROM dbo.SchemaMigrations");
  const applied = new Set(recordset.map((row) => row.Name));

  const pending = (await readdir(MIGRATIONS_DIR))
    .filter((name) => name.endsWith(".sql") && !applied.has(name))
    .sort();

  for (const name of pending) {
    const script = await readFile(new URL(name, MIGRATIONS_DIR), "utf8");
    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
      await new sql.Request(transaction).batch(script);
      await new sql.Request(transaction)
        .input("name", sql.VarChar(200), name)
        .query("INSERT INTO dbo.SchemaMigrations (Name) VALUES (@name)");
      await transaction.commit();
    } catch (err) {
      // Algunos errores ya anulan la transacción en el servidor
      await transaction.rollback().catch(() => {});
      throw err;
    }
  }

  return pending;
};
