import { Router } from "express";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
    createProduct,
    deleteProduct,
    getProductById,
    listProducts,
    updateProduct,
} from "./product.controller.js";
import {
    createProductSchema,
    listProductsQuerySchema,
    productIdParamSchema,
    updateProductSchema,
} from "./product.schema.js";

const router = Router();

// Públicas (catálogo)
router.get(
  "/",
  validate({ query: listProductsQuerySchema }),
  listProducts
);

router.get(
  "/:id",
  validate({ params: productIdParamSchema }),
  getProductById
);

// Privadas (gestión de inventario)
router.post(
  "/",
  requireAuth,
  requirePermission("create:products"),
  validate({ body: createProductSchema }),
  createProduct
);

router.patch(
  "/:id",
  requireAuth,
  requirePermission("update:products"),
  validate({ params: productIdParamSchema, body: updateProductSchema }),
  updateProduct
);

router.delete(
  "/:id",
  requireAuth,
  requirePermission("delete:products"),
  validate({ params: productIdParamSchema }),
  deleteProduct
);

export default router;