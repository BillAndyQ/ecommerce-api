import { createToken } from "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import app from "../src/app.js";
import { getAdminPool } from "./helpers/admin.js";

const NAME = "ZZ producto de prueba";
const as = (role: string) => ["Authorization", `Bearer ${createToken({ role })}`] as const;

beforeAll(startServices);

afterAll(async () => {
  await (await getAdminPool()).request().query(`DELETE FROM Products WHERE ProductName = '${NAME}'`);
  await stopServices();
});

it("el catálogo es público", async () => {
  const res = await request(app).get("/api/v1/products?limit=5&search=cha");
  expect(res.status).toBe(200);
  expect(res.body.data[0].name).toBe("Chai");
});

it("aplica los permisos de cada rol", async () => {
  const body = { name: NAME, price: 10, stock: 7 };
  expect((await request(app).post("/api/v1/products").send(body)).status).toBe(401);
  expect((await request(app).post("/api/v1/products").set(...as("sales")).send(body)).status).toBe(403);

  const created = await request(app).post("/api/v1/products").set(...as("manager")).send(body);
  expect(created.status).toBe(201);
  const url = `/api/v1/products/${created.body.data.id}`;

  const updated = await request(app).patch(url).set(...as("manager"))
    .set("If-Match", created.headers.etag!).send({ price: 20 });
  expect(updated.body.data).toMatchObject({ price: 20, stock: 7 });

  expect((await request(app).delete(url).set(...as("manager"))).status).toBe(403);
  expect((await request(app).delete(url).set(...as("admin"))).status).toBe(204);
});

it("no borra un producto con ventas", async () => {
  expect((await request(app).delete("/api/v1/products/1").set(...as("admin"))).status).toBe(409);
});
