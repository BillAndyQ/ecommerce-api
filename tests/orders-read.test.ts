import { createToken } from "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, resetOrders } from "./helpers/orders.js";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { getAdminPool } from "./helpers/admin.js";

const count = async (where: string): Promise<number> =>
  (await (await getAdminPool()).request().query(`SELECT COUNT(*) AS n FROM Orders WHERE ${where}`)).recordset[0].n;

beforeAll(async () => {
  await startServices();
  await resetOrders();
});
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

describe("qué pedidos ve cada uno", () => {
  it.each([
    ["admin", "1 = 1"],
    ["fuller", "1 = 1"], // Dirige a toda la empresa, también a través de Buchanan
    ["buchanan", "EmployeeID IN (5, 6, 7, 9)"],
    ["suyama", "EmployeeID = 6"],
  ] as const)("%s", async (user, where) => {
    const res = await as(user).get("/orders?limit=100");
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(await count(where));
  });

  it("un pedido ajeno responde 404, igual que uno inexistente", async () => {
    const [{ OrderID }] = (await (await getAdminPool()).request().query("SELECT TOP 1 OrderID FROM Orders WHERE EmployeeID = 1")).recordset;
    expect((await as("davolio").get(`/orders/${OrderID}`)).status).toBe(200);
    const foreign = await as("suyama").get(`/orders/${OrderID}`);
    const missing = await as("suyama").get("/orders/999999");
    expect(foreign.status).toBe(404);
    expect(foreign.body).toEqual(missing.body);
  });

  it("sin empleado vinculado, sin rol o sin sesión no se ve nada", async () => {
    const get = (token: string) =>
      request(app).get("/api/v1/orders").set("Authorization", `Bearer ${token}`);
    expect((await get(createToken({ sub: "auth0|nuevo", role: "sales" }))).status).toBe(403);
    expect((await get(createToken({ sub: "auth0|suyama" }))).status).toBe(403);
    expect((await request(app).get("/api/v1/orders")).status).toBe(401);
  });
});

describe("filtros", () => {
  it.each([
    ["customerId=alfki", "CustomerID = 'ALFKI'"],
    ["status=pending", "ShippedDate IS NULL"],
    ["status=shipped", "ShippedDate IS NOT NULL"],
    ["from=1998-05-01&to=1998-05-06", "OrderDate >= '19980501' AND OrderDate < '19980507'"],
    ["status=shipped&customerId=ALFKI&from=1998-01-01", "ShippedDate IS NOT NULL AND CustomerID = 'ALFKI' AND OrderDate >= '19980101'"],
  ])("%s", async (query, where) => {
    const expected = await count(where);
    expect(expected).toBeGreaterThan(0);
    expect((await as("admin").get(`/orders?${query}`)).body.pagination.total).toBe(expected);
  });

  it.each(["status=otro", "from=ayer", "from=1998-02-01&to=1998-01-01", "customerId=AB"])(
    "rechaza %s",
    async (query) => {
      expect((await as("admin").get(`/orders?${query}`)).status).toBe(400);
    }
  );
});

it("los totales coinciden con los que calcula Northwind", async () => {
  const { recordset } = await (await getAdminPool()).request().query("SELECT OrderID, Subtotal FROM [Order Subtotals]");
  const expected = new Map(recordset.map((row) => [row.OrderID, row.Subtotal]));

  for (const page of [1, 5, 9]) {
    const { data } = (await as("admin").get(`/orders?limit=100&page=${page}`)).body;
    expect(data.length).toBeGreaterThan(0);
    const first = (await as("admin").get(`/orders/${data[0].id}`)).body.data;
    expect(first.subtotal).toBeCloseTo(expected.get(first.id), 1);
    expect(first.total).toBeCloseTo(first.subtotal + first.freight, 2);
    expect(data[0].total).toBe(first.total);
  }
});
