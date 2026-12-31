import sql from "mssql";
import { expect, it, vi } from "vitest";
import type { AuthUser } from "../../src/middlewares/auth.middleware.js";
import type { OrderRow } from "../../src/orders/order.repository.js";
import type { CreateOrderInput } from "../../src/orders/order.schema.js";
import { createOrderService, type OrderServiceDeps } from "../../src/orders/order.service.js";

// Las reglas de los pedidos con dobles, sin SQL Server ni Redis. Lo que depende de la base
// (concurrencia, transacciones, SQL) se prueba en tests/orders-*.test.ts

const user: AuthUser = { sub: "auth0|suyama", role: "sales", permissions: [] };
const tx = {} as sql.Transaction;
const order = { OrderID: 1, Status: "pending" } as OrderRow;

const input = (changes: Partial<CreateOrderInput> = {}): CreateOrderInput => ({
  customerId: "ALFKI",
  freight: 0,
  lines: [{ productId: 1, quantity: 2, discount: 0 }],
  ...changes,
});

// Por defecto todo va bien; cada prueba cambia solo lo que le interesa
const setup = () => {
  const orders = {
    findPage: vi.fn<OrderServiceDeps["orders"]["findPage"]>(async () => ({ rows: [], total: 0 })),
    findById: vi.fn<OrderServiceDeps["orders"]["findById"]>(async () => ({ order, lines: [] })),
    markShipped: vi.fn<OrderServiceDeps["orders"]["markShipped"]>(async () => true),
    markCancelled: vi.fn<OrderServiceDeps["orders"]["markCancelled"]>(async () => true),
    findQuantities: vi.fn<OrderServiceDeps["orders"]["findQuantities"]>(async () => []),
    returnStock: vi.fn<OrderServiceDeps["orders"]["returnStock"]>(async () => {}),
    takeStock: vi.fn<OrderServiceDeps["orders"]["takeStock"]>(async () => 10),
    findStock: vi.fn<OrderServiceDeps["orders"]["findStock"]>(),
    insertOrder: vi.fn<OrderServiceDeps["orders"]["insertOrder"]>(async () => 1),
    insertLine: vi.fn<OrderServiceDeps["orders"]["insertLine"]>(async () => {}),
  };
  const deps = {
    orders,
    getOrderScope: vi.fn<OrderServiceDeps["getOrderScope"]>(async () => ({
      employeeId: 6,
      visibleEmployeeIds: [6],
    })),
    createOnce: vi.fn<OrderServiceDeps["createOnce"]>(async (_request, create) => ({
      id: await create(tx),
      replayed: false,
    })),
    withTransaction: (async (run) => run(tx)) as OrderServiceDeps["withTransaction"],
    invalidateCatalog: vi.fn<OrderServiceDeps["invalidateCatalog"]>(async () => {}),
  };
  return { ...deps, service: createOrderService(deps) };
};

const foreignKeyError = () =>
  Object.assign(new sql.RequestError("FK", "EREQUEST"), { number: 547 });

it("sin employeeId, el pedido queda a nombre del propio empleado", async () => {
  const { service, orders } = setup();
  await service.createOrder(user, input(), null);
  expect(orders.insertOrder).toHaveBeenCalledWith(tx, expect.objectContaining({ employeeId: 6 }));
});

it("no se crean pedidos a nombre de alguien de fuera del equipo", async () => {
  const { service, orders } = setup();
  await expect(service.createOrder(user, input({ employeeId: 1 }), null))
    .rejects.toMatchObject({ statusCode: 403 });
  expect(orders.takeStock).not.toHaveBeenCalled();
});

it("un usuario sin empleado debe indicar a nombre de quién es el pedido", async () => {
  const { service, getOrderScope } = setup();
  getOrderScope.mockResolvedValue({ employeeId: null, visibleEmployeeIds: null });
  await expect(service.createOrder(user, input(), null)).rejects.toMatchObject({ statusCode: 400 });
  await expect(service.createOrder(user, input({ employeeId: 1 }), null)).resolves.toBeDefined();
});

it("descuenta el stock por orden de producto, sea cual sea el de las líneas", async () => {
  const { service, orders } = setup();
  const lines = [3, 1, 2].map((productId) => ({ productId, quantity: 1, discount: 0 }));
  await service.createOrder(user, input({ lines }), null);
  expect(orders.takeStock.mock.calls.map(([, productId]) => productId)).toEqual([1, 2, 3]);
});

it("sin stock suficiente no se crea el pedido y se indica cuánto queda", async () => {
  const { service, orders, invalidateCatalog } = setup();
  orders.takeStock.mockResolvedValue(null);
  orders.findStock.mockResolvedValue({
    ProductName: "Chai", UnitPrice: 18, UnitsInStock: 1, Discontinued: false,
  });
  await expect(service.createOrder(user, input(), null)).rejects.toMatchObject({
    statusCode: 409,
    details: { productId: 1, requested: 2, available: 1 },
  });
  expect(orders.insertOrder).not.toHaveBeenCalled();
  expect(invalidateCatalog).not.toHaveBeenCalled();
});

it("la caché se invalida al crear, pero no al repetir una petición ya atendida", async () => {
  const { service, createOnce, invalidateCatalog } = setup();
  await service.createOrder(user, input(), null);
  expect(invalidateCatalog).toHaveBeenCalledTimes(1);

  createOnce.mockResolvedValue({ id: 1, replayed: true });
  expect(await service.createOrder(user, input(), null)).toMatchObject({ replayed: true });
  expect(invalidateCatalog).toHaveBeenCalledTimes(1);
});

it("un fallo inesperado a mitad del pedido no se disfraza de otro error", async () => {
  const { service, orders, invalidateCatalog } = setup();
  const failure = new Error("conexión perdida");
  orders.insertLine.mockRejectedValue(failure);
  await expect(service.createOrder(user, input(), null)).rejects.toBe(failure);
  expect(invalidateCatalog).not.toHaveBeenCalled();
});

it("enviar con un transportista que no existe responde 400", async () => {
  const { service, orders } = setup();
  orders.markShipped.mockRejectedValue(foreignKeyError());
  await expect(service.shipOrder(user, 1, 99)).rejects.toMatchObject({ statusCode: 400 });
});

it("si otra petición canceló antes, no se devuelve el stock otra vez", async () => {
  const { service, orders, invalidateCatalog } = setup();
  orders.markCancelled.mockResolvedValue(false);
  await expect(service.cancelOrder(user, 1)).rejects.toMatchObject({ statusCode: 409 });
  expect(orders.returnStock).not.toHaveBeenCalled();
  expect(invalidateCatalog).not.toHaveBeenCalled();
});
