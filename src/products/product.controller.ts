import type { NextFunction, Request, Response } from "express";
import sql from "mssql";
import { z } from "zod";
import { invalidateCatalog, sendCached } from "../cache/catalog.cache.js";
import {
  createOnce,
  getIdempotentRequest,
  markReplayed,
} from "../idempotency/idempotency.service.js";
import { AppError } from "../middlewares/error.middleware.js";
import { toCreateDTO, toProductResponse, toUpdateDTO } from "./product.mapper.js";
import { ProductsRepository } from "./product.repository.js";
import type {
  createProductSchema,
  ListProductsQuery,
  productIdParamSchema,
  updateProductSchema,
} from "./product.schema.js";

const productsRepository = new ProductsRepository();

const getId = (req: Request) =>
  (req.params as unknown as z.infer<typeof productIdParamSchema>).id;

// 547: SQL Server rechazó la operación por una restricción (FK o CHECK)
const isConstraintError = (err: unknown) =>
  err instanceof sql.RequestError && err.number === 547;

const invalidReference = () =>
  new AppError("El proveedor o la categoría indicados no existen", 400);

export const listProducts = async (
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const query = req.query as unknown as ListProductsQuery;

  // La consulta ya validada: incluye los valores por defecto y siempre en el mismo orden
  await sendCached(res, `products:${JSON.stringify(query)}`, async () => {
    const { rows, total } = await productsRepository.findPage(query);
    return {
      data: rows.map(toProductResponse),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
      },
    };
  });
};

export const getProductById = async (
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const id = getId(req);

  await sendCached(res, `product:${id}`, async () => {
    const product = await productsRepository.findById(id);
    if (!product) throw new AppError("Producto no encontrado", 404);
    return { data: toProductResponse(product) };
  });
};

export const createProduct = async (
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const input = req.body as z.infer<typeof createProductSchema>;

  const created = await createOnce(getIdempotentRequest(req, "create-product"), (tx) =>
    productsRepository.create(tx, toCreateDTO(input))
  ).catch((err: unknown) => {
    throw isConstraintError(err) ? invalidReference() : err;
  });
  if (!created.replayed) await invalidateCatalog();

  const product = await productsRepository.findById(created.id);
  if (!product) throw new AppError("El producto ya no existe", 404);

  markReplayed(res, created);
  res.status(201).json({ data: toProductResponse(product) });
};

export const updateProduct = async (
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const input = req.body as z.infer<typeof updateProductSchema>;

  let product;
  try {
    product = await productsRepository.update(getId(req), toUpdateDTO(input));
  } catch (err) {
    throw isConstraintError(err) ? invalidReference() : err;
  }

  if (!product) {
    throw new AppError("Producto no encontrado", 404);
  }

  await invalidateCatalog();
  res.json({ data: toProductResponse(product) });
};

export const deleteProduct = async (
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  let deleted;
  try {
    deleted = await productsRepository.delete(getId(req));
  } catch (err) {
    throw isConstraintError(err)
      ? new AppError(
          "El producto tiene pedidos asociados y no se puede eliminar; márcalo como descatalogado (discontinued: true)",
          409
        )
      : err;
  }

  if (!deleted) {
    throw new AppError("Producto no encontrado", 404);
  }

  await invalidateCatalog();
  res.status(204).send();
};
