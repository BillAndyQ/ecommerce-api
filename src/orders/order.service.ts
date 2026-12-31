import sql from "mssql";
import type { invalidateCatalog } from "../cache/catalog.cache.js";
import type { withTransaction } from "../db/transaction.js";
import type { IdempotentRequest } from "../idempotency/idempotency.repository.js";
import type { createOnce } from "../idempotency/idempotency.service.js";
import type { AuthUser } from "../middlewares/auth.middleware.js";
import { AppError } from "../middlewares/error.middleware.js";
import type { getOrderScope, OrderScope } from "../users/scope.service.js";
import type { NewOrderLine, OrdersRepository } from "./order.repository.js";
import type { CreateOrderInput, ListOrdersQuery } from "./order.schema.js";

const isForeignKeyError = (err: unknown) => err instanceof sql.RequestError && err.number === 547;

const resolveEmployee = (scope: OrderScope, requested: number | undefined): number => {
  const employeeId = requested ?? scope.employeeId;
  if (employeeId === null) {
    throw new AppError("Indica employeeId: tu usuario no está vinculado a un empleado", 400);
  }
  if (scope.visibleEmployeeIds && !scope.visibleEmployeeIds.includes(employeeId)) {
    throw new AppError("No puedes crear pedidos a nombre de ese empleado", 403);
  }
  return employeeId;
};

// Lo que el servicio necesita. Lo recibe en vez de crearlo: en order.module.ts se le
// pasan las piezas reales y en las pruebas, dobles
export interface OrderServiceDeps {
  orders: OrdersRepository;
  getOrderScope: typeof getOrderScope;
  createOnce: typeof createOnce;
  withTransaction: typeof withTransaction;
  invalidateCatalog: typeof invalidateCatalog;
}

export const createOrderService = ({
  orders,
  getOrderScope,
  createOnce,
  withTransaction,
  invalidateCatalog,
}: OrderServiceDeps) => {
  const requireOrder = async (id: number, scope: OrderScope) => {
    const found = await orders.findById(id, scope);
    // Igual si no existe que si es de otro equipo: no se revela cuál de las dos
    if (!found) throw new AppError("Pedido no encontrado", 404);
    return found;
  };

  // Explica por qué no se pudo descontar el stock de un producto
  const stockError = async (tx: sql.Transaction, productId: number, quantity: number) => {
    const product = await orders.findStock(tx, productId);
    if (!product) return new AppError(`El producto ${productId} no existe`, 400);
    if (product.Discontinued) return new AppError(`${product.ProductName} está descatalogado`, 409);
    if (product.UnitPrice === null) return new AppError(`${product.ProductName} no tiene precio`, 409);
    return new AppError(`No hay stock suficiente de ${product.ProductName}`, 409, {
      productId,
      requested: quantity,
      available: product.UnitsInStock ?? 0,
    });
  };

  const listOrders = async (user: AuthUser, query: ListOrdersQuery) =>
    orders.findPage(query, await getOrderScope(user));

  const getOrder = async (user: AuthUser, id: number) =>
    requireOrder(id, await getOrderScope(user));

  const createOrder = async (
    user: AuthUser,
    input: CreateOrderInput,
    idempotentRequest: IdempotentRequest | null
  ) => {
    const scope = await getOrderScope(user);
    const employeeId = resolveEmployee(scope, input.employeeId);

    // Siempre en el mismo orden: dos pedidos con los mismos productos no pueden
    // quedarse esperándose el uno al otro (interbloqueo)
    const requested = input.lines.toSorted((a, b) => a.productId - b.productId);

    const created = await createOnce(idempotentRequest, async (tx) => {
      const lines: NewOrderLine[] = [];
      for (const { productId, quantity, discount } of requested) {
        const unitPrice = await orders.takeStock(tx, productId, quantity);
        if (unitPrice === null) throw await stockError(tx, productId, quantity);
        lines.push({ productId, quantity, discount, unitPrice });
      }

      const id = await orders.insertOrder(tx, {
        customerId: input.customerId,
        employeeId,
        requiredDate: input.requiredDate,
        freight: input.freight,
      });
      if (id === null) throw new AppError("El cliente indicado no existe", 400);

      for (const line of lines) await orders.insertLine(tx, id, line);
      return id;
    }).catch((err: unknown) => {
      throw isForeignKeyError(err) ? new AppError("El empleado indicado no existe", 400) : err;
    });

    if (!created.replayed) await invalidateCatalog(); // Ha cambiado el stock
    return { ...created, order: await requireOrder(created.id, scope) };
  };

  const notPending = async (id: number, scope: OrderScope) => {
    const { order } = await requireOrder(id, scope);
    return new AppError(
      order.Status === "cancelled" ? "El pedido está cancelado" : "El pedido ya se ha enviado",
      409
    );
  };

  const shipOrder = async (user: AuthUser, id: number, shipperId: number) => {
    const scope = await getOrderScope(user);
    await requireOrder(id, scope);

    const shipped = await orders.markShipped(id, shipperId).catch((err: unknown) => {
      throw isForeignKeyError(err) ? new AppError("El transportista indicado no existe", 400) : err;
    });
    if (!shipped) throw await notPending(id, scope);

    return requireOrder(id, scope);
  };

  const cancelOrder = async (user: AuthUser, id: number) => {
    const scope = await getOrderScope(user);
    await requireOrder(id, scope);

    const cancelled = await withTransaction(async (tx) => {
      // Primero el estado: si dos peticiones llegan a la vez, solo una lo cambia
      // y solo esa devuelve el stock
      if (!(await orders.markCancelled(tx, id))) return false;

      // Por orden de producto, igual que al crear, para evitar interbloqueos
      for (const line of await orders.findQuantities(tx, id)) {
        await orders.returnStock(tx, line.ProductID, line.Quantity);
      }
      return true;
    });
    if (!cancelled) throw await notPending(id, scope);

    await invalidateCatalog(); // Ha cambiado el stock
    return requireOrder(id, scope);
  };

  return { listOrders, getOrder, createOrder, shipOrder, cancelOrder };
};

export type OrderService = ReturnType<typeof createOrderService>;
