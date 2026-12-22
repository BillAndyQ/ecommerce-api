import { createToken } from "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import app from "../src/app.js";

const get = (path: string, role?: string) =>
  request(app).get(`/api/v1${path}`).set("Authorization", `Bearer ${createToken({ role })}`);

beforeAll(startServices);
afterAll(stopServices);

it.each(["/customers", "/shippers"])("%s exige sesión y un rol", async (path) => {
  expect((await request(app).get(`/api/v1${path}`)).status).toBe(401);
  // Cualquiera puede registrarse en Auth0: sin rol no debe ver clientes
  expect((await get(path)).status).toBe(403);
  expect((await get(path, "sales")).status).toBe(200);
});

it("lista los clientes por páginas", async () => {
  const res = await get("/customers?limit=2", "sales");
  expect(res.body.data).toHaveLength(2);
  expect(res.body.pagination).toEqual({ page: 1, limit: 2, total: 91 });
});

it.each(["alfreds", "ALFKI"])("busca clientes por nombre o código: %s", async (search) => {
  const res = await get(`/customers?search=${search}`, "sales");
  expect(res.body.data).toEqual([
    {
      id: "ALFKI",
      name: "Alfreds Futterkiste",
      contact: "Maria Anders",
      phone: "030-0074321",
      city: "Berlin",
      country: "Germany",
    },
  ]);
});

it("lista los transportistas", async () => {
  const res = await get("/shippers", "sales");
  expect(res.body.data.map((s: { name: string }) => s.name)).toEqual([
    "Federal Shipping",
    "Speedy Express",
    "United Package",
  ]);
});
