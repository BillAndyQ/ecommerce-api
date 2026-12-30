import { invalidateCatalog } from "../cache/catalog.cache.js";
import { withTransaction } from "../db/transaction.js";
import { createOnce } from "../idempotency/idempotency.service.js";
import { getOrderScope } from "../users/scope.service.js";
import { createOrderController } from "./order.controller.js";
import { OrdersRepository } from "./order.repository.js";
import { createOrderService } from "./order.service.js";

// Único sitio donde se conectan las piezas reales de los pedidos
const orderService = createOrderService({
  orders: new OrdersRepository(),
  getOrderScope,
  createOnce,
  withTransaction,
  invalidateCatalog,
});

export const orderController = createOrderController(orderService);
