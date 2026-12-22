import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "../src/app.js";

interface Product {
  id: number;
  name: string;
  price: number;
  stock: number;
  supplierId: number;
  categoryId: number;
  reorderLevel: number;
  discontinued: boolean;
}

const list = (query: Record<string, string | number | boolean> = {}) =>
  request(app).get("/api/v1/products").query(query);
const ids = (products: Product[]) => products.map(({ id }) => id);

let all: Product[];

beforeAll(async () => {
  await startServices();
  // Los 77 productos, para calcular aparte qué debe devolver cada filtro
  all = (await list({ limit: 100 })).body.data;
  expect(all).toHaveLength(77);
});
afterAll(stopServices);

describe("paginación", () => {
  it("recorre todo el catálogo sin repetir ni saltarse productos", async () => {
    // Hay stocks iguales: sin desempate, las páginas podrían solaparse
    const seen: number[] = [];
    for (let page = 1; page <= 8; page++) {
      const res = await list({ page, limit: 10, sort: "stock" });
      expect(res.body.pagination).toEqual({ page, limit: 10, total: 77 });
      seen.push(...ids(res.body.data));
    }
    expect(new Set(seen).size).toBe(77);
  });

  it("una página fuera de rango está vacía, pero conserva el total", async () => {
    const res = await list({ page: 999 });
    expect(res.body).toMatchObject({ data: [], pagination: { total: 77 } });
  });
});

describe("búsqueda", () => {
  it("encuentra parte del nombre sin distinguir mayúsculas", async () => {
    const res = await list({ search: "CHA" });
    const expected = all.filter(({ name }) => name.toLowerCase().includes("cha"));
    expect(expected.length).toBeGreaterThan(1);
    expect(ids(res.body.data)).toEqual(ids(expected));
  });

  it.each(["%", "_", "[a-z]"])("trata %s como texto, no como comodín", async (search) => {
    expect((await list({ search })).body.pagination.total).toBe(0);
  });

  it("no permite inyectar SQL", async () => {
    const res = await list({ search: "x' OR 1=1 --" });
    expect(res.status).toBe(200);
    expect(res.body.pagination.total).toBe(0);
  });
});

describe("filtros", () => {
  const isLow = (p: Product) => p.stock <= p.reorderLevel && !p.discontinued;

  it.each<[string, Record<string, string | number | boolean>, (p: Product) => boolean]>([
    ["categoría", { categoryId: 1 }, (p) => p.categoryId === 1],
    ["proveedor", { supplierId: 7 }, (p) => p.supplierId === 7],
    ["precio mínimo", { minPrice: 50 }, (p) => p.price >= 50],
    ["precio máximo", { maxPrice: 10 }, (p) => p.price <= 10],
    ["rango con límites incluidos", { minPrice: 18, maxPrice: 19 }, (p) => p.price >= 18 && p.price <= 19],
    ["descatalogados", { discontinued: true }, (p) => p.discontinued],
    ["activos", { discontinued: false }, (p) => !p.discontinued],
    ["stock bajo", { lowStock: true }, isLow],
    ["varios a la vez", { categoryId: 2, maxPrice: 25, lowStock: true }, (p) => p.categoryId === 2 && p.price <= 25 && isLow(p)],
  ])("%s", async (_name, query, matches) => {
    const expected = all.filter(matches);
    expect(expected.length).toBeGreaterThan(0);
    expect(expected.length).toBeLessThan(77);

    const res = await list({ ...query, limit: 100 });
    expect(ids(res.body.data)).toEqual(ids(expected));
    expect(res.body.pagination.total).toBe(expected.length);
  });
});

describe("orden", () => {
  it.each(["price", "stock", "id"] as const)("por %s, en ambos sentidos", async (sort) => {
    const asc = (await list({ sort, limit: 100 })).body.data.map((p: Product) => p[sort]);
    const desc = (await list({ sort, order: "desc", limit: 100 })).body.data.map((p: Product) => p[sort]);
    const sorted = all.map((p) => p[sort]).sort((a, b) => a - b);
    expect(asc).toEqual(sorted);
    expect(desc).toEqual(sorted.toReversed());
  });

  it("por nombre", async () => {
    const res = await list({ sort: "name", limit: 3 });
    expect(res.body.data.map((p: Product) => p.name)).toEqual(["Alice Mutton", "Aniseed Syrup", "Boston Crab Meat"]);
  });
});

it.each([
  { sort: "UnitPrice; DROP TABLE Products" },
  { order: "abajo" },
  { categoryId: "abc" },
  { minPrice: -1 },
  { minPrice: 20, maxPrice: 10 },
  { discontinued: "quizas" },
  { limit: 101 },
  { page: 0 },
])("rechaza parámetros inválidos: %j", async (query) => {
  expect((await list(query)).status).toBe(400);
});

describe("listas para los filtros", () => {
  it("las categorías cubren todos los productos", async () => {
    const res = await request(app).get("/api/v1/categories");
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(8);
    expect(res.body.data[0]).toEqual({
      id: 1,
      name: "Beverages",
      description: "Soft drinks, coffees, teas, beers, and ales",
    });
    const known = new Set(ids(res.body.data));
    expect(all.every((p) => known.has(p.categoryId))).toBe(true);
  });

  it("los proveedores no exponen datos de contacto", async () => {
    const res = await request(app).get("/api/v1/suppliers");
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(29);
    for (const supplier of res.body.data) expect(Object.keys(supplier)).toEqual(["id", "name"]);
  });
});
