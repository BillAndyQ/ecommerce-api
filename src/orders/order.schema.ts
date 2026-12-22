import { z } from "zod";

const MAX_INT = 2_147_483_647;
const MAX_SMALLINT = 32_767;
const HALF_DAY_MS = 12 * 60 * 60 * 1000;

const idSchema = z.number().int().positive().max(MAX_INT);
const customerIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{5}$/, "El código de cliente tiene 5 caracteres");

export const orderIdParamSchema = z.object({
  id: z.coerce.number("ID de pedido inválido").int().positive().max(MAX_INT),
});

// strictObject: un campo no previsto, como el precio, se rechaza en vez de ignorarse
export const createOrderSchema = z.strictObject({
  customerId: customerIdSchema,
  employeeId: idSchema.optional(),
  requiredDate: z.iso
    .date()
    // Margen de medio día: en otra zona horaria puede ser todavía ayer
    .refine((date) => Date.parse(date) + 2 * HALF_DAY_MS > Date.now() - HALF_DAY_MS, {
      message: "La fecha de entrega no puede estar en el pasado",
    })
    .optional(),
  freight: z.number().nonnegative().max(1_000_000).default(0),
  lines: z
    .array(
      z.strictObject({
        productId: idSchema,
        quantity: z.number().int().positive().max(MAX_SMALLINT),
        discount: z.number().min(0).max(1).default(0),
      })
    )
    .min(1, "Un pedido necesita al menos una línea")
    .max(100)
    .refine((lines) => new Set(lines.map((line) => line.productId)).size === lines.length, {
      message: "Un producto no puede repetirse en el pedido",
    }),
});

export const shipOrderSchema = z.strictObject({ shipperId: idSchema });

export const ORDER_STATUSES = ["pending", "shipped", "cancelled"] as const;

export const listOrdersQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    customerId: customerIdSchema.optional(),
    status: z.enum(ORDER_STATUSES).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ["from"],
    message: "from no puede ser posterior a to",
  });

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ShipOrderInput = z.infer<typeof shipOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
