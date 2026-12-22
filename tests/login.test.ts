import { createToken, otherPrivateKey, tamperRole } from "./helpers/environment.js";
import { resetUsers, startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app.js";

const ORDERS = ["read:customers", "read:orders", "create:orders", "update:orders"];

const me = (token?: string) => {
  const req = request(app).get("/api/v1/me");
  return token ? req.set("Authorization", `Bearer ${token}`) : req;
};

const link = (userId: string, employeeId: unknown, role = "admin") =>
  request(app)
    .put(`/api/v1/admin/users/${encodeURIComponent(userId)}/employee`)
    .set("Authorization", `Bearer ${createToken({ role })}`)
    .send({ employeeId });

beforeAll(startServices);
beforeEach(resetUsers);
afterAll(stopServices);

describe("sesión", () => {
  it("rechaza una petición sin token, con un error en JSON", async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(res.body.error).toBeTypeOf("string");
  });

  it.each([
    ["de otra audiencia", () => createToken({ role: "admin", audience: "https://otra-api" })],
    ["de otro emisor", () => createToken({ role: "admin", issuer: "https://otro.test/" })],
    ["caducado", () => createToken({ role: "admin", expiresIn: -600 })],
    ["firmado con otra clave", () => createToken({ role: "admin", key: otherPrivateKey })],
    ["con el rol alterado", () => tamperRole(createToken({ role: "sales" }), "admin")],
    ["que no es un JWT", () => "abc"],
  ])("rechaza un token %s", async (_name, token) => {
    const res = await me(token());
    expect(res.status).toBe(401);
    // Sin detalles técnicos de la librería
    expect(res.body).toEqual({ error: "Token expirado o no válido" });
  });

  it.each([
    ["admin", ["create:products", "update:products", "delete:products", "read:metrics", "manage:users", ...ORDERS]],
    ["manager", ["create:products", "update:products", ...ORDERS]],
    ["sales", ORDERS],
  ])("traduce el rol %s a sus permisos", async (role, permissions) => {
    const res = await me(createToken({ role }));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ role, permissions });
  });

  it.each([undefined, "root", "Admin", "toString", ["admin"]])(
    "no da permisos con el rol %j",
    async (role) => {
      const res = await me(createToken({ role }));
      expect(res.body.user).toMatchObject({ role: null, permissions: [] });
    }
  );
});

describe("empleado del usuario", () => {
  it("es null si el usuario no está vinculado", async () => {
    expect((await me(createToken({ role: "sales" }))).body.user.employee).toBeNull();
  });

  it("aparece en /api/v1/me después de vincularlo", async () => {
    expect((await link("auth0|ana", 5)).status).toBe(200);
    const res = await me(createToken({ sub: "auth0|ana", role: "manager" }));
    expect(res.body.user.employee).toEqual({ id: 5, name: "Steven Buchanan", title: "Sales Manager" });
  });

  it("se puede cambiar", async () => {
    await link("auth0|ana", 5);
    expect((await link("auth0|ana", 6)).body.data.employee.id).toBe(6);
  });

  it("no puede pertenecer a dos usuarios", async () => {
    await link("auth0|ana", 5);
    expect((await link("auth0|luis", 5)).status).toBe(409);
  });

  it("debe existir", async () => {
    expect((await link("auth0|ana", 9999)).status).toBe(400);
  });

  it.each([
    ["auth0|ana", "5"],
    ["auth0|ana", 0],
    ["sin-proveedor", 5],
  ])("rechaza datos inválidos: %s, %j", async (userId, employeeId) => {
    expect((await link(userId, employeeId)).status).toBe(400);
  });

  it.each(["manager", "sales"])("no lo puede vincular un usuario %s", async (role) => {
    expect((await link("auth0|ana", 5, role)).status).toBe(403);
  });
});

describe("documentación", () => {
  it("permite iniciar sesión en Auth0 desde Swagger", async () => {
    const page = await request(app).get("/docs/");
    expect(page.status).toBe(200);
    expect(page.headers["content-security-policy"]).toContain("connect-src 'self' https://tenant.auth0.test");
    expect(page.headers["cross-origin-opener-policy"]).toBe("unsafe-none");

    const init = await request(app).get("/docs/swagger-ui-init.js");
    expect(init.text).toContain("https://tenant.auth0.test/authorize");
    expect(init.text).toContain("swagger-client");
  });

  it("no relaja la seguridad del resto de la API", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(res.headers["content-security-policy"]).not.toContain("auth0");
  });
});
