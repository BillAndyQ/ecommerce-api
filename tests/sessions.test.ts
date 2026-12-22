import { createToken } from "./helpers/environment.js";
import { resetUsers, startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app.js";
import { connectRedis, disconnectRedis, withRedis } from "../src/db/redis.js";

const HOUR = 3600;

const me = (token: string) => request(app).get("/api/v1/me").set("Authorization", `Bearer ${token}`);
const logout = (token: string) =>
  request(app).post("/api/v1/logout").set("Authorization", `Bearer ${token}`);
const revoke = (userId: string, role = "admin") =>
  request(app)
    .post(`/api/v1/admin/users/${encodeURIComponent(userId)}/revoke`)
    .set("Authorization", `Bearer ${createToken({ sub: "auth0|jefa", role })}`);

beforeAll(startServices);
beforeEach(resetUsers);
afterAll(stopServices);

describe("cerrar sesión", () => {
  it("anula el token usado y devuelve la dirección de logout de Auth0", async () => {
    const token = createToken({ role: "manager" });
    expect((await me(token)).status).toBe(200);

    const res = await logout(token);
    expect(res.status).toBe(200);
    expect(res.body.data.logoutUrl).toBe(
      "https://tenant.auth0.test/v2/logout?client_id=swagger-client"
    );

    const after = await me(token);
    expect(after.status).toBe(401);
    expect(after.body.error).toContain("cerrado");
  });

  it("impide usar el token cerrado para modificar datos", async () => {
    const token = createToken({ role: "admin" });
    await logout(token);
    const res = await request(app)
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "ZZ no debe crearse", price: 1 });
    expect(res.status).toBe(401);
  });

  it("no afecta a otras sesiones del mismo usuario", async () => {
    const phone = createToken({ sub: "auth0|ana" });
    const laptop = createToken({ sub: "auth0|ana", expiresIn: 600 });
    await logout(phone);
    expect((await me(laptop)).status).toBe(200);
  });

  it("necesita una sesión", async () => {
    expect((await request(app).post("/api/v1/logout")).status).toBe(401);
  });

  it("no guarda el token y su marca caduca", async () => {
    const token = createToken({ expiresIn: 300 });
    await logout(token);
    const keys = (await withRedis((redis) => redis.keys("*"))) as string[];
    expect(keys.some((name) => name.includes(token))).toBe(false);
    const [key, ...others] = keys.filter((name) => name.startsWith("revoked:"));
    expect(others).toEqual([]);
    expect(key).toMatch(/^revoked:token:[0-9a-f]{64}$/);
    const ttl = await withRedis((redis) => redis.ttl(key!));
    expect(ttl).toBeGreaterThanOrEqual(300);
    expect(ttl).toBeLessThanOrEqual(360);
  });
});

describe("revocar a un usuario", () => {
  it("anula todos sus tokens anteriores", async () => {
    const tokens = [
      createToken({ sub: "auth0|ana", issuedAgo: 60 }),
      createToken({ sub: "auth0|ana", issuedAgo: 30 }),
    ];
    expect((await revoke("auth0|ana")).status).toBe(204);
    for (const token of tokens) expect((await me(token)).status).toBe(401);
  });

  it("acepta un token emitido después", async () => {
    await revoke("auth0|ana");
    // Emitido 2 segundos después de la revocación
    const token = createToken({ sub: "auth0|ana", issuedAgo: -2 });
    expect((await me(token)).status).toBe(200);
  });

  it("no afecta a otros usuarios", async () => {
    await revoke("auth0|ana");
    expect((await me(createToken({ sub: "auth0|luis", issuedAgo: 60 }))).status).toBe(200);
  });

  it("dura más que cualquier token de Auth0", async () => {
    await revoke("auth0|ana");
    const ttl = await withRedis((redis) => redis.ttl("revoked:user:auth0|ana"));
    expect(ttl).toBeGreaterThan(30 * 24 * HOUR);
  });

  it.each(["manager", "sales"])("no lo puede hacer un usuario %s", async (role) => {
    expect((await revoke("auth0|ana", role)).status).toBe(403);
    expect((await me(createToken({ sub: "auth0|ana", issuedAgo: 60 }))).status).toBe(200);
  });

  it("rechaza un id que no es de Auth0", async () => {
    expect((await revoke("ana")).status).toBe(400);
  });
});

describe("si Redis no está disponible", () => {
  // El beforeEach general se ejecuta antes y necesita Redis
  beforeEach(disconnectRedis);
  afterEach(connectRedis);

  it("las rutas privadas responden 503 en lugar de dejar pasar", async () => {
    const res = await me(createToken({ role: "admin" }));
    expect(res.status).toBe(503);
    expect(res.body.error).toBeTypeOf("string");
  });

  it("el catálogo también se bloquea, para no quedarse sin límite de peticiones", async () => {
    const res = await request(app).get("/api/v1/products?limit=1");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Servicio no disponible, inténtalo más tarde" });
  });

  it("/health responde, para distinguir una API caída de un Redis caído", async () => {
    expect((await request(app).get("/api/v1/health")).status).toBe(200);
  });

  it("al volver Redis, la API se recupera sin reiniciarse", async () => {
    expect((await request(app).get("/api/v1/products?limit=1")).status).toBe(503);
    await connectRedis();
    expect((await request(app).get("/api/v1/products?limit=1")).status).toBe(200);
  });
});
