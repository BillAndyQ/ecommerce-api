import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, countOrders, createProduct, getStock, orderBody, resetOrders } from "./helpers/orders.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getAdminPool } from "./helpers/admin.js";

beforeAll(startServices);
beforeEach(resetOrders);
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

describe("crear un pedido", () => {
  it("guarda el pedido, calcula los importes y descuenta el stock", async () => {
    const a = await createProduct(10, 12.5);
    const b = await createProduct(20, 4);
    const res = await as("suyama").post("/orders", {
      customerId: "alfki",
      requiredDate: "2999-12-31",
      freight: 5.25,
      lines: [
        { productId: b, quantity: 5 },
        { productId: a, quantity: 3, discount: 0.15 },
      ],
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      status: "pending",
      requiredDate: "2999-12-31",
      customer: { id: "ALFKI", name: "Alfreds Futterkiste" },
      employee: { id: 6, name: "Michael Suyama" },
      shipper: null,
      shipTo: { name: "Alfreds Futterkiste", city: "Berlin", country: "Germany" },
      lines: [
        { productId: a, unitPrice: 12.5, quantity: 3, discount: 0.15, total: 31.88 }, // 31,875
        { productId: b, unitPrice: 4, quantity: 5, discount: 0, total: 20 },
      ],
      subtotal: 51.88,
      freight: 5.25,
      total: 57.13,
    });
    expect(await getStock(a)).toBe(7);
    expect(await getStock(b)).toBe(15);
  });

  it("no cambia nada si falta stock en una sola línea", async () => {
    const enough = await createProduct(10);
    const scarce = await createProduct(2);
    const before = await countOrders();

    const res = await as("suyama").post(
      "/orders",
      orderBody({ productId: enough, quantity: 1 }, { productId: scarce, quantity: 3 })
    );

    expect(res.status).toBe(409);
    expect(res.body.details).toEqual({ productId: scarce, requested: 3, available: 2 });
    expect(await getStock(enough)).toBe(10);
    expect(await countOrders()).toBe(before);
  });

  it("tampoco si el cliente no existe, aunque ya se hubiera descontado el stock", async () => {
    const productId = await createProduct(10);
    const res = await as("suyama").post("/orders", {
      ...orderBody({ productId, quantity: 1 }),
      customerId: "ZZZZZ",
    });
    expect(res.status).toBe(400);
    expect(await getStock(productId)).toBe(10);
  });

  it("no vende productos descatalogados ni inexistentes", async () => {
    const old = await createProduct(10, 10, true);
    expect((await as("suyama").post("/orders", orderBody({ productId: old, quantity: 1 }))).status).toBe(409);
    expect((await as("suyama").post("/orders", orderBody({ productId: 999999, quantity: 1 }))).status).toBe(400);
  });

  it("conserva el precio de la venta aunque el producto cambie después", async () => {
    const productId = await createProduct(10, 10);
    const { id } = (await as("suyama").post("/orders", orderBody({ productId, quantity: 1 }))).body.data;
    await (await getAdminPool()).request().query(`UPDATE Products SET UnitPrice = 99 WHERE ProductID = ${productId}`);
    expect((await as("suyama").get(`/orders/${id}`)).body.data.total).toBe(10);
  });

  it.each([
    ["sin líneas", { customerId: "ALFKI", lines: [] }],
    ["con un producto repetido", orderBody({ productId: 1, quantity: 1 }, { productId: 1, quantity: 2 })],
    ["con cantidad cero", orderBody({ productId: 1, quantity: 0 })],
    ["con descuento mayor que 1", orderBody({ productId: 1, quantity: 1, discount: 1.1 })],
    ["con fecha pasada", { ...orderBody({ productId: 1, quantity: 1 }), requiredDate: "2020-01-01" }],
    ["con el precio puesto por el cliente", { customerId: "ALFKI", lines: [{ productId: 1, quantity: 1, unitPrice: 0.01 }] }],
  ])("rechaza un pedido %s", async (_name, body) => {
    expect((await as("suyama").post("/orders", body)).status).toBe(400);
  });
});

describe("a nombre de quién", () => {
  it.each([
    ["suyama", 1, 403],
    ["buchanan", 6, 201],
    ["buchanan", 1, 403],
    ["admin", 1, 201],
    ["admin", 9999, 400],
    ["admin", undefined, 400],
  ] as const)("%s, para el empleado %s: %i", async (user, employeeId, status) => {
    const productId = await createProduct(10);
    const res = await as(user).post("/orders", { ...orderBody({ productId, quantity: 1 }), employeeId });
    expect(res.status).toBe(status);
    if (status === 201) expect(res.body.data.employee.id).toBe(employeeId);
    expect(await getStock(productId)).toBe(status === 201 ? 9 : 10);
  });
});

describe("pedidos simultáneos", () => {
  it("con 5 unidades y 12 pedidos a la vez, solo 5 se venden", async () => {
    const productId = await createProduct(5);
    const results = await Promise.all(
      Array.from({ length: 12 }, () => as("suyama").post("/orders", orderBody({ productId, quantity: 1 })))
    );
    const statuses = results.map((res) => res.status).sort();
    expect(statuses).toEqual([...Array(5).fill(201), ...Array(7).fill(409)]);
    expect(await getStock(productId)).toBe(0);
  });

  it("no se bloquean entre sí con los productos en distinto orden", async () => {
    const a = await createProduct(100);
    const b = await createProduct(100);
    const results = await Promise.all(
      Array.from({ length: 16 }, (_, i) => {
        const lines = [{ productId: a, quantity: 1 }, { productId: b, quantity: 1 }];
        return as("suyama").post("/orders", orderBody(...(i % 2 ? lines : lines.reverse())));
      })
    );
    expect(results.map((res) => res.status)).toEqual(Array(16).fill(201));
    expect([await getStock(a), await getStock(b)]).toEqual([84, 84]);
  });
});
