import "dotenv/config";
import { getApiCredentials, getDatabaseName } from "./config.js";
import { prepareDatabase } from "./prepare.js";

try {
  const { created, applied } = await prepareDatabase(getDatabaseName(), getApiCredentials());
  console.log(created ? "Datos de Northwind cargados" : "La base ya existe: se conservan sus datos");
  console.log(applied.length ? `Migraciones aplicadas: ${applied.join(", ")}` : "Sin migraciones pendientes");
} catch (err) {
  console.error("Error preparando la base:", err);
  process.exitCode = 1;
}
