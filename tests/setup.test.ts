import "./helpers/environment.js";
import { closeAdminPool, getAdminPool } from "./helpers/admin.js";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createNorthwindIfMissing } from "../src/db/northwind.js";

const NAME = "Northwind_SetupTest"; // Solo para esta prueba

const run = async (query: string) => (await getAdminPool()).request().query(query);
const drop = (name: string) =>
  run(`IF DB_ID('${name}') IS NOT NULL
       BEGIN ALTER DATABASE [${name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${name}]; END`);

beforeAll(() => drop(NAME));
afterAll(async () => {
  await drop(NAME);
  await closeAdminPool();
});

it("carga Northwind si falta, aunque una carga anterior se cortara, y nunca pisa una base existente", async () => {
  await run(`IF DB_ID('${NAME}_Loading') IS NULL CREATE DATABASE [${NAME}_Loading]`);
  expect(await createNorthwindIfMissing(NAME)).toBe(true);

  const { recordset } = await run(`
    SELECT (SELECT COUNT(*) FROM ${NAME}.dbo.Products) AS products,
      (SELECT COUNT(*) FROM ${NAME}.dbo.Orders) AS orders,
      DB_ID('${NAME}_Loading') AS loading`);
  expect(recordset[0]).toEqual({ products: 77, orders: 830, loading: null });

  await run(`UPDATE ${NAME}.dbo.Products SET UnitsInStock = 5 WHERE ProductID = 1`);
  expect(await createNorthwindIfMissing(NAME)).toBe(false);
  const { recordset: after } = await run(`SELECT UnitsInStock AS n FROM ${NAME}.dbo.Products WHERE ProductID = 1`);
  expect(after[0].n).toBe(5);
}, 60_000);
