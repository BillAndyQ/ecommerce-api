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
