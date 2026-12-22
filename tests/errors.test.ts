import { createToken } from "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import app from "../src/app.js";

beforeAll(startServices);
afterAll(stopServices);

it("una ruta que no existe responde 404", async () => {
  const res = await request(app).get("/api/v1/nada");
  expect(res.status).toBe(404);
  expect(Object.keys(res.body)).toEqual(["error"]);
});

it("las rutas antiguas, sin /api/v1, ya no existen", async () => {
  expect((await request(app).get("/products")).status).toBe(404);
  expect((await request(app).get("/api/me")).status).toBe(404);
});

it("un JSON mal escrito responde 400, no 500", async () => {
  const res = await request(app)
    .post("/api/v1/products")
    .set("Content-Type", "application/json")
    .send('{"name": ');
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ error: "Petición mal formada" });
});

it("si Auth0 no responde, avisa con un 503 en lugar de culpar al token", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("sin conexión"));
  const res = await request(app)
    .get("/api/v1/me")
    .set("Authorization", `Bearer ${createToken()}`);
  fetchSpy.mockRestore();

  expect(res.status).toBe(503);
  expect(res.body.error).toContain("Auth0");
});
