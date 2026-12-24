import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { afterAll, beforeAll, expect, it } from "vitest";
import { getDbPool } from "../src/db/sqlserver.js";

const run = async (query: string) => (await getDbPool()).request().query(query);

beforeAll(startServices);
afterAll(stopServices);

it("la API no se conecta como administrador", async () => {
  const { recordset } = await run(
    "SELECT SUSER_SNAME() AS name, IS_SRVROLEMEMBER('sysadmin') AS admin, IS_MEMBER('db_owner') AS owner"
  );
  expect(recordset[0]).toEqual({ name: "northwind_test_api", admin: 0, owner: 0 });
});

// WHERE 1 = 0: aunque el permiso existiera por error, no se tocaría ningún dato
it.each([
  "DELETE FROM Orders WHERE 1 = 0",
  "DELETE FROM [Order Details] WHERE 1 = 0",
  "UPDATE [Order Details] SET UnitPrice = 0 WHERE 1 = 0",
  "UPDATE Customers SET Phone = '' WHERE 1 = 0",
  "UPDATE Employees SET ReportsTo = NULL WHERE 1 = 0",
  "DELETE FROM IdempotencyKeys WHERE 1 = 0",
  "INSERT INTO SchemaMigrations (Name) SELECT 'x' WHERE 1 = 0",
])("no puede: %s", async (query) => {
  await expect(run(query)).rejects.toMatchObject({ number: 229 }); // Permiso denegado
});

it("no puede crear tablas", async () => {
  await expect(run("CREATE TABLE dbo.Prueba (id int)")).rejects.toMatchObject({ number: 262 });
});

it("no puede entrar en otras bases", async () => {
  await expect(run("SELECT TOP 1 * FROM Northwind.dbo.Orders")).rejects.toMatchObject({ number: 916 });
});
