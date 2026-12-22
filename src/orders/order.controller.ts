import type { Request, Response } from "express";
import type { z } from "zod";
import { toOrderResponse, toOrderSummary } from "./order.mapper.js";
import type {
  CreateOrderInput,
  ListOrdersQuery,
  orderIdParamSchema,
  ShipOrderInput,
} from "./order.schema.js";
import * as orderService from "./order.service.js";

const getId = (req: Request) => (req.params as unknown as z.infer<typeof orderIdParamSchema>).id;

export const listOrders = async (req: Request, res: Response) => {
  const query = req.query as unknown as ListOrdersQuery;
  const { rows, total } = await orderService.listOrders(req.user!, query);

  res.json({
    data: rows.map(toOrderSummary),
    pagination: { page: query.page, limit: query.limit, total },
  });
};

export const getOrder = async (req: Request, res: Response) => {
  res.json({ data: toOrderResponse(await orderService.getOrder(req.user!, getId(req))) });
};

export const createOrder = async (req: Request, res: Response) => {
  const order = await orderService.createOrder(req.user!, req.body as CreateOrderInput);
  res.status(201).json({ data: toOrderResponse(order) });
};

export const shipOrder = async (req: Request, res: Response) => {
  const { shipperId } = req.body as ShipOrderInput;
  const order = await orderService.shipOrder(req.user!, getId(req), shipperId);
  res.json({ data: toOrderResponse(order) });
};

export const cancelOrder = async (req: Request, res: Response) => {
  res.json({ data: toOrderResponse(await orderService.cancelOrder(req.user!, getId(req))) });
};
