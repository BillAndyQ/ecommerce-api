import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, createProduct, orderBody, resetOrders } from "./helpers/orders.js";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { connectRedis, disconnectRedis, withRedis } from "../src/db/redis.js";
import { getAdminPool } from "./helpers/admin.js";
import { ProductsRepository } from "../src/products/product.repository.js";
import productsRouter from "../src/products/product.routes.js";

const get = (path: string) => request(app).get(`/api/v1${path}`);

beforeAll(startServices);
beforeEach(resetOrders);
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

describe("catálogo en caché", () => {
  it.each(["/products?limit=5", "/products/1", "/categories", "/suppliers"])(
    "%s: la segunda petición sale de la caché, idéntica",
    async (path) => {
      const first = await get(path);
      const second = await get(path);
      expect([first.headers["x-cache"], second.headers["x-cache"]]).toEqual(["MISS", "HIT"]);
      expect(second.status).toBe(200);
      expect(second.headers["content-type"]).toBe(first.headers["content-type"]);
      expect(second.body).toEqual(first.body);
    }
  );

  it("la segunda petición no consulta SQL Server", async () => {
    const query = vi.spyOn(ProductsRepository.prototype, "findPage");
    await get("/products");
    await get("/products");
    expect(query).toHaveBeenCalledTimes(1);
    query.mockRestore();
  });

  it("no mezcla filtros distintos, pero reconoce los equivalentes", async () => {
    await get("/products?categoryId=1&limit=5");
    expect((await get("/products?categoryId=2&limit=5")).headers["x-cache"]).toBe("MISS");
    expect((await get("/products?limit=5&categoryId=1&page=1")).headers["x-cache"]).toBe("HIT");
  });

  it("no guarda un 404", async () => {
    expect((await get("/products/999999")).status).toBe(404);
    expect((await get("/products/999999")).status).toBe(404);
  });

  it("todo lo guardado caduca", async () => {
    await get("/products");
    const keys = (await withRedis((redis) => redis.keys("catalog:*:*"))) as string[];
    expect(keys).toHaveLength(1);
    const ttl = await withRedis((redis) => redis.ttl(keys[0]!));
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });
});

describe("se actualiza al momento", () => {
  const stock = async (id: number) => (await get(`/products/${id}`)).body.data.stock;

  it("al crear, editar y borrar un producto", async () => {
    const total = async () => (await get("/products?limit=1")).body.pagination.total;
    expect(await total()).toBe(77);

    const created = await as("admin").post("/products", {
      name: "ZZ prueba", price: 10, stock: 1, supplierId: null, categoryId: null,
    });
    expect(created.status).toBe(201);
    expect(await total()).toBe(78);

    const path = `/api/v1/products/${created.body.data.id}`;
    const auth = created.request.getHeader("Authorization") as string;
    expect(await stock(created.body.data.id)).toBe(1);
    await request(app).patch(path).set("Authorization", auth)
      .set("If-Match", created.headers.etag!).send({ stock: 8 });
    expect(await stock(created.body.data.id)).toBe(8);

    expect((await request(app).delete(path).set("Authorization", auth)).status).toBe(204);
    expect(await total()).toBe(77);
    expect((await request(app).get(path)).status).toBe(404);
  });

  it("al crear y cancelar un pedido, porque cambia el stock", async () => {
    const productId = await createProduct(10);
    expect(await stock(productId)).toBe(10);

    const order = await as("suyama").post("/orders", orderBody({ productId, quantity: 3 }));
    expect(await stock(productId)).toBe(7);

    await as("suyama").post(`/orders/${order.body.data.id}/cancel`);
    expect(await stock(productId)).toBe(10);
  });

  it("una lectura lenta no deja guardado un dato viejo", async () => {
    const productId = await createProduct(10);
    const original = ProductsRepository.prototype.findById;
    const slow = vi.spyOn(ProductsRepository.prototype, "findById").mockImplementationOnce(
      async function (this: ProductsRepository, id) {
        const old = await original.call(this, id);
        // El pedido entra después de leer el producto y antes de guardarlo en caché
        await as("suyama").post("/orders", orderBody({ productId, quantity: 3 }));
        return old;
      }
    );
    await get(`/products/${productId}`);
    slow.mockRestore();
    expect(await stock(productId)).toBe(7);
  });
});

it("vende según el stock real, no según la caché", async () => {
  const productId = await createProduct(5);
  await get(`/products/${productId}`);
  await (await getAdminPool()).request().query(`UPDATE Products SET UnitsInStock = 0 WHERE ProductID = ${productId}`);
  expect((await as("suyama").post("/orders", orderBody({ productId, quantity: 1 }))).status).toBe(409);
});

it("si Redis falla, la caché se ignora y el catálogo sale de SQL Server", async () => {
  // Sin el límite de peticiones, que respondería antes con un 503
  const onlyProducts = express().use("/products", productsRouter);
  disconnectRedis();
  const res = await request(onlyProducts).get("/products?limit=1");
  await connectRedis();
  expect(res.status).toBe(200);
  expect(res.headers["x-cache"]).toBe("MISS");
});
