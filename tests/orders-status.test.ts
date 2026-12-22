import "./helpers/environment.js";
import { startServices, stopServices } from "./helpers/services.js";
import { as, createProduct, getStock, orderBody, resetOrders } from "./helpers/orders.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Un pedido de Suyama (empleado 6) con 3 unidades de un producto que tenía 10
const createOrder = async () => {
  const productId = await createProduct(10);
  const res = await as("suyama").post("/orders", orderBody({ productId, quantity: 3 }));
  expect(res.status).toBe(201);
  return { id: res.body.data.id as number, productId };
};

beforeAll(startServices);
beforeEach(resetOrders);
afterAll(async () => {
  await resetOrders();
  await stopServices();
});

describe("enviar", () => {
  it("guarda la fecha y el transportista, sin tocar el stock", async () => {
    const { id, productId } = await createOrder();
    const res = await as("suyama").post(`/orders/${id}/ship`, { shipperId: 1 });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "shipped", shipper: { id: 1, name: "Speedy Express" } });
    expect(Math.abs(Date.now() - Date.parse(res.body.data.shippedDate))).toBeLessThan(60_000);
    expect(await getStock(productId)).toBe(7);
  });

  it("un pedido enviado no se vuelve a enviar", async () => {
    const { id } = await createOrder();
    await as("suyama").post(`/orders/${id}/ship`, { shipperId: 1 });
    expect((await as("suyama").post(`/orders/${id}/ship`, { shipperId: 2 })).status).toBe(409);
    expect((await as("suyama").get(`/orders/${id}`)).body.data.shipper.id).toBe(1);
  });

  it.each([{ shipperId: 999 }, {}, undefined])("rechaza el transportista de %j", async (body) => {
    const { id } = await createOrder();
    expect((await as("suyama").post(`/orders/${id}/ship`, body)).status).toBe(400);
    expect((await as("suyama").get(`/orders/${id}`)).body.data.status).toBe("pending");
  });

  it.each([
    ["davolio", 404], // Otro vendedor
    ["buchanan", 200], // Su manager
    ["admin", 200],
  ] as const)("%s, sobre un pedido de Suyama: %i", async (user, status) => {
    const { id } = await createOrder();
    expect((await as(user).post(`/orders/${id}/ship`, { shipperId: 1 })).status).toBe(status);
    const { data } = (await as("suyama").get(`/orders/${id}`)).body;
    expect(data.status).toBe(status === 200 ? "shipped" : "pending");
  });
});

describe("cancelar", () => {
  it("devuelve el stock y deja constancia de la fecha", async () => {
    const { id, productId } = await createOrder();
    const res = await as("suyama").post(`/orders/${id}/cancel`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "cancelled", shippedDate: null });
    expect(res.body.data.cancelledAt).not.toBeNull();
    expect(await getStock(productId)).toBe(10);
  });

  it("devuelve el stock una sola vez, aunque lleguen 8 peticiones a la vez", async () => {
    const { id, productId } = await createOrder();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => as("suyama").post(`/orders/${id}/cancel`))
    );
    expect(results.map((res) => res.status).sort()).toEqual([200, ...Array(7).fill(409)]);
    expect(await getStock(productId)).toBe(10);
  });

  it("enviar y cancelar a la vez: solo gana una de las dos", async () => {
    const { id, productId } = await createOrder();
    const [ship, cancel] = await Promise.all([
      as("suyama").post(`/orders/${id}/ship`, { shipperId: 1 }),
      as("suyama").post(`/orders/${id}/cancel`),
    ]);
    expect([ship.status, cancel.status].sort()).toEqual([200, 409]);
    expect(await getStock(productId)).toBe(cancel.status === 200 ? 10 : 7);
  });

  it("un pedido enviado no se cancela, ni uno cancelado se envía", async () => {
    const shipped = await createOrder();
    await as("suyama").post(`/orders/${shipped.id}/ship`, { shipperId: 1 });
    expect((await as("suyama").post(`/orders/${shipped.id}/cancel`)).status).toBe(409);
    expect(await getStock(shipped.productId)).toBe(7);

    const cancelled = await createOrder();
    await as("suyama").post(`/orders/${cancelled.id}/cancel`);
    expect((await as("suyama").post(`/orders/${cancelled.id}/ship`, { shipperId: 1 })).status).toBe(409);
  });

  it("un vendedor no cancela los pedidos de otro", async () => {
    const { id, productId } = await createOrder();
    expect((await as("davolio").post(`/orders/${id}/cancel`)).status).toBe(404);
    expect(await getStock(productId)).toBe(7);
  });

  it("se puede filtrar por cancelados", async () => {
    const { id } = await createOrder();
    await as("suyama").post(`/orders/${id}/cancel`);
    const res = await as("suyama").get("/orders?status=cancelled");
    expect(res.body.data.map((order: { id: number }) => order.id)).toEqual([id]);
    const pending = await as("suyama").get("/orders?status=pending&limit=100");
    expect(pending.body.data.some((order: { id: number }) => order.id === id)).toBe(false);
  });
});
