import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { getAdminPool } from "./helpers/admin.js";
import { as, countOrders, createProduct, getStock, orderBody, resetOrders, type UserName } from "./helpers/orders.js";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app.js";

const KEY = "3f0c2a9e-pedido-1";

const order = (body: object, key: string = KEY, user: UserName = "suyama") =>
  as(user).post("/orders", body).set("Idempotency-Key", key);

beforeAll(startServices);
beforeEach(resetOrders);
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

describe("crear pedidos con Idempotency-Key", () => {
  it("un pedido repetido no se crea otra vez: devuelve el primero", async () => {
    const productId = await createProduct(10);
    const before = await countOrders();
    const first = await order(orderBody({ productId, quantity: 2 }));
    const second = await order(orderBody({ productId, quantity: 2 }));

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body).toEqual(first.body);
    expect(first.headers["idempotency-replayed"]).toBeUndefined();
    expect(second.headers["idempotency-replayed"]).toBe("true");
    expect(await getStock(productId)).toBe(8);
    expect(await countOrders()).toBe(before + 1);
  });

  it("8 envíos iguales a la vez crean un solo pedido", async () => {
    const productId = await createProduct(50);
    const before = await countOrders();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => order(orderBody({ productId, quantity: 2 })))
    );

    expect(results.map((res) => res.status)).toEqual(Array(8).fill(201));
    expect(new Set(results.map((res) => res.body.data.id)).size).toBe(1);
    expect(results.filter((res) => res.headers["idempotency-replayed"])).toHaveLength(7);
    expect(await getStock(productId)).toBe(48);
    expect(await countOrders()).toBe(before + 1);
  });

  it("con otra clave, o sin clave, es un pedido nuevo", async () => {
    const productId = await createProduct(10);
    const body = orderBody({ productId, quantity: 1 });
    const responses = [
      await order(body, "clave-uno"),
      await order(body, "clave-dos"),
      await as("suyama").post("/orders", body),
      await as("suyama").post("/orders", body),
    ];
    expect(new Set(responses.map((res) => res.body.data.id)).size).toBe(4);
    expect(await getStock(productId)).toBe(6);
  });

  it("rechaza la misma clave con otros datos", async () => {
    const productId = await createProduct(10);
    await order(orderBody({ productId, quantity: 1 }));
    const res = await order(orderBody({ productId, quantity: 5 }));
    expect(res.status).toBe(422);
    expect(await getStock(productId)).toBe(9);
  });

  it("si el pedido falla, se puede reintentar con la misma clave", async () => {
    const productId = await createProduct(0);
    const body = orderBody({ productId, quantity: 1 });
    expect((await order(body)).status).toBe(409);

    await (await getAdminPool()).request().query(`UPDATE Products SET UnitsInStock = 5 WHERE ProductID = ${productId}`);
    const retry = await order(body);
    expect(retry.status).toBe(201);
    expect(retry.headers["idempotency-replayed"]).toBeUndefined();
    expect(await getStock(productId)).toBe(4);
  });

  it("la clave de un usuario no da acceso al pedido de otro", async () => {
    const productId = await createProduct(10);
    const body = orderBody({ productId, quantity: 1 });
    const suyama = await order(body);
    const davolio = await order(body, KEY, "davolio");
    expect(davolio.status).toBe(201);
    expect(davolio.body.data.id).not.toBe(suyama.body.data.id);
    expect(davolio.body.data.employee.id).toBe(1);
  });

  it.each(["corta", "con espacios dentro", "x".repeat(65)])("rechaza la clave %j", async (key) => {
    const productId = await createProduct(10);
    expect((await order(orderBody({ productId, quantity: 1 }), key)).status).toBe(400);
    expect(await getStock(productId)).toBe(10);
  });
});

it("también evita crear dos veces un producto, y no se confunde con un pedido", async () => {
  const create = () =>
    as("admin")
      .post("/products", { name: "ZZ prueba", price: 10, stock: 5, supplierId: null, categoryId: null })
      .set("Idempotency-Key", KEY);
  const first = await create();
  const second = await create();
  expect(first.status).toBe(201);
  expect(second.body).toEqual(first.body);

  const placed = await as("admin")
    .post("/orders", { ...orderBody({ productId: first.body.data.id, quantity: 1 }), employeeId: 2 })
    .set("Idempotency-Key", KEY);
  expect(placed.status).toBe(201);
  expect(placed.headers["idempotency-replayed"]).toBeUndefined();
  expect(await getStock(first.body.data.id)).toBe(4);
});

it("un navegador puede enviar la cabecera desde un origen permitido", async () => {
  const res = await request(app)
    .options("/api/v1/orders")
    .set("Origin", "http://localhost:5173")
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "idempotency-key");
  expect(res.headers["access-control-allow-headers"]).toContain("Idempotency-Key");
});
