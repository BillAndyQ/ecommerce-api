import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, createProduct, getStock, orderBody, resetOrders } from "./helpers/orders.js";
import { getAdminPool } from "./helpers/admin.js";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import app from "../src/app.js";

const read = async (id: number) => {
  const res = await request(app).get(`/api/v1/products/${id}`);
  return { etag: res.headers.etag!, version: res.body.data.version, cache: res.headers["x-cache"] };
};

beforeAll(startServices);
beforeEach(resetOrders);
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

it("editar con datos viejos no borra el descuento de un pedido", async () => {
  const id = await createProduct(10);
  const { etag } = await read(id);
  expect((await as("suyama").post("/orders", orderBody({ productId: id, quantity: 3 }))).status).toBe(201);

  expect((await as("fuller").patch(`/products/${id}`, etag, { stock: 15 })).status).toBe(412);
  expect(await getStock(id)).toBe(7);

  // Al volver a leer, ya puede guardar
  const retried = await as("fuller").patch(`/products/${id}`, (await read(id)).etag, { stock: 12 });
  expect(retried.status).toBe(200);
  expect(await getStock(id)).toBe(12);
});

it("de ocho ediciones simultáneas de la misma versión solo se guarda una", async () => {
  const id = await createProduct(10);
  const { etag } = await read(id);
  const results = await Promise.all(
    Array.from({ length: 8 }, (_, i) => as("fuller").patch(`/products/${id}`, etag, { stock: 100 + i }))
  );
  const saved = results.filter((res) => res.status === 200);
  expect(saved).toHaveLength(1);
  expect(results.filter((res) => res.status === 412)).toHaveLength(7);
  expect(await getStock(id)).toBe(saved[0]!.body.data.stock);
});

it("un pedido y una edición a la vez nunca pierden unidades", async () => {
  const id = await createProduct(10);
  const { etag } = await read(id);
  const [order, edit] = await Promise.all([
    as("suyama").post("/orders", orderBody({ productId: id, quantity: 3 })),
    as("fuller").patch(`/products/${id}`, etag, { stock: 15 }),
  ]);
  expect(order.status).toBe(201);
  // Si entra antes la edición, se vende sobre 15; si entra antes el pedido, la edición se rechaza
  expect([edit.status, await getStock(id)]).toEqual(edit.status === 200 ? [200, 12] : [412, 7]);
});

it("el ETag es el mismo con y sin caché, y el de la edición sirve para la siguiente", async () => {
  const id = await createProduct(10);
  const first = await read(id);
  const second = await read(id);
  expect([first.cache, second.cache]).toEqual(["MISS", "HIT"]);
  expect(first.etag).toBe(`"${first.version}"`);
  expect(second.etag).toBe(first.etag);

  const edited = await as("fuller").patch(`/products/${id}`, first.etag, { price: 20 });
  expect(edited.headers.etag).not.toBe(first.etag);
  expect((await as("fuller").patch(`/products/${id}`, edited.headers.etag!, { price: 30 })).status).toBe(200);
});

it("If-Match es obligatoria y debe ser un ETag", async () => {
  const id = await createProduct(10);
  const url = `/api/v1/products/${id}`;
  const auth = (await as("fuller").get("/me")).request.getHeader("Authorization") as string;
  expect((await request(app).patch(url).set("Authorization", auth).send({ price: 20 })).status).toBe(428);
  for (const invalid of ["*", "abc", (await read(id)).version]) {
    expect((await as("fuller").patch(`/products/${id}`, invalid, { price: 20 })).status).toBe(400);
  }
});

it("sin campos que cambiar también comprueba la versión", async () => {
  const id = await createProduct(10);
  const { etag } = await read(id);
  expect((await as("fuller").patch(`/products/${id}`, etag, {})).status).toBe(200);
  expect((await as("fuller").patch(`/products/${id}`, '"0000000000000000"', {})).status).toBe(412);
});

it("editar un producto que no existe responde 404, no 412", async () => {
  expect((await as("fuller").patch("/products/999999", '"0000000000000000"', { price: 20 })).status).toBe(404);
});

it("la vista original de Northwind con Products.* conserva sus columnas", async () => {
  const { recordset } = await (await getAdminPool()).request()
    .query("SELECT CategoryName FROM [Alphabetical list of products] WHERE ProductID = 1");
  expect(recordset[0].CategoryName).toBe("Beverages");
});
