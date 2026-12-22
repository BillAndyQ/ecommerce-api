import { createToken } from "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, createProduct, getStock, orderBody, resetOrders } from "./helpers/orders.js";
import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import app from "../src/app.js";
import { withRedis } from "../src/db/redis.js";

beforeAll(startServices);
beforeEach(resetOrders); // También pone los contadores a cero
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

// Una ruta que no existe también cuenta y no necesita SQL Server
const hit = (target: Express) => request(target).get("/api/v1/nada");

const countStatuses = (responses: { status: number }[]) => {
  const counts: Record<number, number> = {};
  for (const { status } of responses) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
};

const setCount = (key: string, hits: number) =>
  withRedis((redis) => redis.set(key, String(hits), { expiration: { type: "EX", value: 900 } }));

it("dos copias de la API comparten la cuenta de cada IP", async () => {
  // Otra copia: módulos y conexión a Redis propios
  vi.resetModules();
  const copy = (await import("../src/app.js")).default;
  const copyRedis = await import("../src/db/redis.js");
  expect(copy).not.toBe(app);
  await copyRedis.connectRedis();

  try {
    await hit(app);
    const [key] = (await withRedis((redis) => redis.keys("rate:ip:*"))) as string[];
    await setCount(key!, 290);

    const responses = await Promise.all(
      Array.from({ length: 30 }, (_, i) => hit(i % 2 ? app : copy))
    );
    expect(countStatuses(responses)).toEqual({ 404: 10, 429: 20 });
    expect((await hit(app)).status).toBe(429);
    expect((await hit(copy)).status).toBe(429);
  } finally {
    copyRedis.disconnectRedis();
  }
});

it("al superar el límite, avisa de cuándo reintentar; /health no cuenta", async () => {
  await hit(app);
  const [key] = (await withRedis((redis) => redis.keys("rate:ip:*"))) as string[];
  await setCount(key!, 300);

  const res = await hit(app);
  expect(res.status).toBe(429);
  expect(res.body).toEqual({ error: "Demasiadas peticiones, intenta más tarde" });
  expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  expect((await request(app).get("/api/v1/health")).status).toBe(200);
});

it("no se puede esquivar inventando la IP en X-Forwarded-For", async () => {
  await hit(app);
  const [key] = (await withRedis((redis) => redis.keys("rate:ip:*"))) as string[];
  await setCount(key!, 300);
  expect((await hit(app).set("X-Forwarded-For", "203.0.113.7")).status).toBe(429);
});

it("el límite caduca, no bloquea para siempre", async () => {
  await hit(app);
  const [key] = (await withRedis((redis) => redis.keys("rate:ip:*"))) as string[];
  const ttl = await withRedis((redis) => redis.ttl(key!));
  expect(ttl).toBeGreaterThan(0);
  expect(ttl).toBeLessThanOrEqual(900);
});

it("cada usuario tiene su propio límite aunque compartan IP", async () => {
  const me = (sub: string) =>
    request(app).get("/api/v1/me").set("Authorization", `Bearer ${createToken({ sub })}`);
  await setCount("rate:user:auth0|ana", 100);
  expect((await me("auth0|ana")).status).toBe(429);
  expect((await me("auth0|luis")).status).toBe(200);
});

it("crear pedidos tiene un límite más bajo, que no afecta a consultarlos", async () => {
  const productId = await createProduct(50);
  const responses = [];
  for (let i = 0; i < 22; i++) {
    responses.push(await as("suyama").post("/orders", orderBody({ productId, quantity: 1 })));
  }
  expect(countStatuses(responses)).toEqual({ 201: 20, 429: 2 });
  expect(await getStock(productId)).toBe(30);
  expect((await as("suyama").get("/orders")).status).toBe(200);
});

it("sigue contando si Redis se reinicia y pierde sus scripts", async () => {
  await hit(app);
  await withRedis((redis) => redis.scriptFlush());
  expect((await hit(app)).status).toBe(404);
});
