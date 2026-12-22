import { z } from "zod";

// Límites de los tipos de SQL Server
const MAX_INT = 2_147_483_647;
const MAX_SMALLINT = 32_767;
const MAX_MONEY = 922_337_203_685_477;

const idSchema = z.number().int().positive().max(MAX_INT);
const unitsSchema = z.number().int().nonnegative().max(MAX_SMALLINT);

export const productIdParamSchema = z.object({
  id: z.coerce.number("ID de producto inválido").int().positive().max(MAX_INT),
});

export const productNameParamSchema = z.object({
  name: z.string().trim().min(2).max(40),
});

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().optional(),
});

const productSchema = z.object({
  name: z.string().trim().min(2).max(40),
  price: z.number().nonnegative().max(MAX_MONEY),
  stock: unitsSchema,
  supplierId: idSchema.nullable(),
  categoryId: idSchema.nullable(),
  quantityPerUnit: z.string().trim().max(20).nullable(),
  unitsOnOrder: unitsSchema,
  reorderLevel: unitsSchema,
  discontinued: z.boolean(),
});

export const createProductSchema = productSchema.extend({
  stock: unitsSchema.default(0),
  supplierId: idSchema.nullable().default(null),
  categoryId: idSchema.nullable().default(null),
  quantityPerUnit: z.string().trim().max(20).nullable().default(null),
  unitsOnOrder: unitsSchema.default(0),
  reorderLevel: unitsSchema.default(0),
  discontinued: z.boolean().default(false),
});

// Sin valores por defecto: un PATCH solo debe tocar los campos enviados
export const updateProductSchema = productSchema.partial();
