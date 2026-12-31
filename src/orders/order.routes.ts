import { Router } from "express";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { createOrderRateLimiter } from "../middlewares/rateLimit.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { orderController } from "./order.module.js";
import {
  createOrderSchema,
  listOrdersQuerySchema,
  orderIdParamSchema,
  shipOrderSchema,
} from "./order.schema.js";

const router = Router();

router.use(requireAuth);

router.get(
  "/",
  requirePermission("read:orders"),
  validate({ query: listOrdersQuerySchema }),
  orderController.listOrders
);

router.get(
  "/:id",
  requirePermission("read:orders"),
  validate({ params: orderIdParamSchema }),
  orderController.getOrder
);

router.post(
  "/",
  requirePermission("create:orders"),
  createOrderRateLimiter,
  validate({ body: createOrderSchema }),
  orderController.createOrder
);

router.post(
  "/:id/ship",
  requirePermission("update:orders"),
  validate({ params: orderIdParamSchema, body: shipOrderSchema }),
  orderController.shipOrder
);

router.post(
  "/:id/cancel",
  requirePermission("update:orders"),
  validate({ params: orderIdParamSchema }),
  orderController.cancelOrder
);

export default router;
