import "./helpers/environment.js";
import { getAdminPool } from "./helpers/admin.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, createProduct, orderBody, resetOrders } from "./helpers/orders.js";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import app from "../src/app.js";

interface Month {
  month: string;
  orders: number;
  total: number;
}

const report = async (query = ""): Promise<Month[]> => {
  const res = await as("admin").get(`/admin/metrics${query}`);
  expect(res.status).toBe(200);
  return res.body.data;
};

beforeAll(startServices);
beforeEach(resetOrders);
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

it("solo lo ve quien tiene el permiso", async () => {
  expect((await request(app).get("/api/v1/admin/metrics")).status).toBe(401);
  expect((await as("suyama").get("/admin/metrics")).status).toBe(403);
  expect((await as("fuller").get("/admin/metrics")).status).toBe(403);
});

it("cuadra con las ventas de Northwind, mes a mes y en orden", async () => {
  // Calculado aparte, a partir de las líneas y sin agrupar en SQL
  const { recordset } = await (await getAdminPool()).request().query(`
    SELECT o.OrderID, CONVERT(char(7), o.OrderDate, 126) AS Month, d.UnitPrice * d.Quantity * (1 - d.Discount) AS Amount
    FROM Orders o INNER JOIN [Order Details] d ON d.OrderID = o.OrderID`);
  const expected = new Map<string, { ids: Set<number>; total: number }>();
  for (const { OrderID, Month, Amount } of recordset) {
    const month = expected.get(Month) ?? { ids: new Set(), total: 0 };
    month.ids.add(OrderID);
    month.total += Amount;
    expected.set(Month, month);
  }

  const months = await report();
  expect(months.map(({ month }) => month)).toEqual([...expected.keys()].sort());
  for (const { month, orders, total } of months) {
    expect(orders).toBe(expected.get(month)!.ids.size);
    expect(Math.abs(total - expected.get(month)!.total)).toBeLessThan(0.5); // Redondeo por línea
  }
  expect(months.reduce((sum, { orders }) => sum + orders, 0)).toBe(830);
});

it("cuenta cada pedido una vez, con descuento y sin transporte; al cancelarlo, desaparece", async () => {
  const a = await createProduct(10, 10);
  const b = await createProduct(10, 50);
  const created = await as("suyama").post("/orders", {
    ...orderBody({ productId: a, quantity: 2 }, { productId: b, quantity: 1, discount: 0.1 }),
    freight: 99,
  });
  const day = created.body.data.orderDate.slice(0, 10); // Hecho hoy, con hora
  const today = `?from=${day}&to=${day}`;

  expect(await report(today)).toEqual([{ month: day.slice(0, 7), orders: 1, total: 65 }]);

  // Cambiar el precio después no cambia lo ya vendido
  await (await getAdminPool()).request().query(`UPDATE Products SET UnitPrice = 999 WHERE ProductID = ${a}`);
  expect((await report(today))[0]!.total).toBe(65);

  await as("suyama").post(`/orders/${created.body.data.id}/cancel`);
  expect(await report(today)).toEqual([]);
});

it("filtra por fechas, con los dos extremos incluidos", async () => {
  const months = await report("?from=1998-01-01&to=1998-03-31");
  expect(months.map(({ month }) => month)).toEqual(["1998-01", "1998-02", "1998-03"]);
  expect((await report("?from=1998-04-01")).map(({ month }) => month)).toEqual(["1998-04", "1998-05"]);
  expect((await report("?to=1996-07-31")).map(({ month }) => month)).toEqual(["1996-07"]);
});

it.each(["?from=ayer", "?from=1998-02-01&to=1998-01-01"])("rechaza %s", async (query) => {
  expect((await as("admin").get(`/admin/metrics${query}`)).status).toBe(400);
});
