import { readFile } from "node:fs/promises";
import sql from "mssql";
import { createSqlConfig, getAdminCredentials } from "./config.js";

const SCRIPT = new URL("../../northwind.sql", import.meta.url);

const connect = (database: string) =>
  new sql.ConnectionPool({
    ...createSqlConfig(getAdminCredentials(), database),
    requestTimeout: 60_000,
    pool: { min: 1, max: 1 }, // Los SET del script deben valer para todos los bloques
  }).connect();

// northwind.sql empieza borrando y creando la base "Northwind".
// Aquí solo se ejecuta lo que viene después de `use "Northwind"`.
const readBatches = async (): Promise<string[]> => {
  const script = await readFile(SCRIPT, "utf16le");
  const batches = script.split(/^\s*GO\s*$/gim).map((batch) => batch.trim());
  const start = batches.findIndex((batch) => /^use\s+"Northwind"$/i.test(batch));
  if (start === -1) throw new Error('No se encontró `use "Northwind"` en northwind.sql');

  const content = batches.slice(start + 1).filter(Boolean);
  if (content.some((batch) => /^\s*use\s|\b(drop|create|alter)\s+database\b/im.test(batch))) {
    throw new Error("northwind.sql cambia de base de datos: no es seguro ejecutarlo");
  }
  return ["SET QUOTED_IDENTIFIER ON", "SET DATEFORMAT mdy", ...content];
};

// Crea la base con los datos de Northwind solo si no existe; nunca toca una existente.
// Se carga con otro nombre y se renombra al final: si se interrumpe, no queda a medias.
export const createNorthwindIfMissing = async (name: string): Promise<boolean> => {
  if (!/^\w+$/.test(name)) throw new Error(`Nombre de base de datos no válido: "${name}"`);
  const loading = `${name}_Loading`;

  const master = await connect("master");
  try {
    const { recordset } = await master
      .request()
      .input("name", sql.NVarChar(128), name)
      .query<{ id: number | null }>("SELECT DB_ID(@name) AS id");
    if (recordset[0]?.id != null) return false;

    // Resto de una carga anterior interrumpida
    await master.request().batch(`
      IF DB_ID('${loading}') IS NOT NULL
      BEGIN
        ALTER DATABASE [${loading}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
        DROP DATABASE [${loading}];
      END
      CREATE DATABASE [${loading}];
    `);

    const pool = await connect(loading);
    try {
      for (const batch of await readBatches()) await pool.request().batch(batch);
    } finally {
      await pool.close();
    }

    await master.request().batch(`
      ALTER DATABASE [${loading}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
      ALTER DATABASE [${loading}] MODIFY NAME = [${name}];
      ALTER DATABASE [${name}] SET MULTI_USER;
    `);
    return true;
  } finally {
    await master.close();
  }
};
