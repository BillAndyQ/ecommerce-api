import { createToken } from "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import app from "../src/app.js";

beforeAll(startServices);
afterAll(stopServices);

// Lo que envía un navegador: el origen de la página y el servidor al que llama.
// Un usuario por caso: cerrar sesión anula su token
const post = (origin: string) =>
  request(app)
    .post("/api/v1/logout")
    .set("Host", "localhost:3000")
    .set("Origin", origin)
    .set("Authorization", `Bearer ${createToken({ sub: `auth0|${origin}` })}`);

it("Swagger, servido por la propia API, puede enviar peticiones POST", async () => {
  expect((await post("http://localhost:3000")).status).toBe(200);
});

it("un origen permitido en CORS_ORIGINS puede llamar a la API", async () => {
  const res = await post("http://localhost:5173");
  expect(res.status).toBe(200);
  expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:5173");
});

it.each([
  "https://otra-web.example",
  "http://localhost:4000", // Otro puerto es otro origen
  "http://localhost:3000.otra-web.example",
  "null",
])("rechaza el origen %s", async (origin) => {
  const res = await post(origin);
  expect(res.status).toBe(403);
  expect(res.headers["access-control-allow-origin"]).toBeUndefined();
});
