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
import {
  toCreateDTO,
  toProductResponse,
  toUpdateDTO,
  type ProductResponse,
} from "./product.mapper.js";
import { ProductsRepository, type Product } from "./product.repository.js";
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

// El ETag identifica la versión del producto; el cliente lo devuelve en If-Match al editar
const toETag = ({ data }: { data: ProductResponse }) => `"${data.version}"`;

const sendProduct = (res: Response, status: number, product: Product) => {
  const body = { data: toProductResponse(product) };
  res.status(status).set("ETag", toETag(body)).json(body);
};

// Obligatoria: si fuera opcional, bastaría olvidarla para pisar el cambio de otro
const getExpectedVersion = (req: Request): Buffer => {
  const header = req.header("If-Match");
  if (header === undefined) {
    throw new AppError("Falta la cabecera If-Match con el ETag del producto que leíste", 428);
  }
  const version = /^"([0-9a-f]{16})"$/.exec(header)?.[1];
  if (!version) {
    throw new AppError("If-Match debe ser el ETag del producto, con sus comillas", 400);
  }
  return Buffer.from(version, "hex");
};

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

  await sendCached(
    res,
    `product:${id}`,
    async () => {
      const product = await productsRepository.findById(id);
      if (!product) throw new AppError("Producto no encontrado", 404);
      return { data: toProductResponse(product) };
    },
    toETag
  );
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
  sendProduct(res, 201, product);
};

export const updateProduct = async (
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  const id = getId(req);
  const input = req.body as z.infer<typeof updateProductSchema>;
  const version = getExpectedVersion(req);

  let product;
  try {
    product = await productsRepository.update(id, toUpdateDTO(input), version);
  } catch (err) {
    throw isConstraintError(err) ? invalidReference() : err;
  }

  if (!product) {
    throw (await productsRepository.findById(id))
      ? new AppError("El producto cambió después de que lo leyeras; vuelve a consultarlo", 412)
      : new AppError("Producto no encontrado", 404);
  }

  await invalidateCatalog();
  sendProduct(res, 200, product);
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
