import type { Request, Response } from "express";
import type { z } from "zod";
import { getIdempotentRequest, markReplayed } from "../idempotency/idempotency.service.js";
import { toOrderResponse, toOrderSummary } from "./order.mapper.js";
import type {
  CreateOrderInput,
  ListOrdersQuery,
  orderIdParamSchema,
  ShipOrderInput,
} from "./order.schema.js";
import type { OrderService } from "./order.service.js";

const getId = (req: Request) => (req.params as unknown as z.infer<typeof orderIdParamSchema>).id;

export const createOrderController = (orderService: OrderService) => {
  const listOrders = async (req: Request, res: Response) => {
    const query = req.query as unknown as ListOrdersQuery;
    const { rows, total } = await orderService.listOrders(req.user!, query);

    res.json({
      data: rows.map(toOrderSummary),
      pagination: { page: query.page, limit: query.limit, total },
    });
  };

  const getOrder = async (req: Request, res: Response) => {
    res.json({ data: toOrderResponse(await orderService.getOrder(req.user!, getId(req))) });
  };

  const createOrder = async (req: Request, res: Response) => {
    const created = await orderService.createOrder(
      req.user!,
      req.body as CreateOrderInput,
      getIdempotentRequest(req, "create-order")
    );
    markReplayed(res, created);
    res.status(201).json({ data: toOrderResponse(created.order) });
  };

  const shipOrder = async (req: Request, res: Response) => {
    const { shipperId } = req.body as ShipOrderInput;
    const order = await orderService.shipOrder(req.user!, getId(req), shipperId);
    res.json({ data: toOrderResponse(order) });
  };

  const cancelOrder = async (req: Request, res: Response) => {
    res.json({ data: toOrderResponse(await orderService.cancelOrder(req.user!, getId(req))) });
  };

  return { listOrders, getOrder, createOrder, shipOrder, cancelOrder };
};
