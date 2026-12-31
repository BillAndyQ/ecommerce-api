import type { z } from "zod";
import type { CreateProductDTO, Product } from "./product.repository.js";
import type { createProductSchema, updateProductSchema } from "./product.schema.js";

// Traduce entre los nombres de la API y las columnas de la tabla Products

export const toProductResponse = (row: Product) => ({
  id: row.ProductID,
  name: row.ProductName,
  price: row.UnitPrice,
  stock: row.UnitsInStock,
  supplierId: row.SupplierID,
  categoryId: row.CategoryID,
  quantityPerUnit: row.QuantityPerUnit,
  unitsOnOrder: row.UnitsOnOrder,
  reorderLevel: row.ReorderLevel,
  discontinued: row.Discontinued,
  version: row.RowVersion.toString("hex"),
});

export type ProductResponse = ReturnType<typeof toProductResponse>;

export const toCreateDTO = (
  input: z.infer<typeof createProductSchema>
): CreateProductDTO => ({
  ProductName: input.name,
  UnitPrice: input.price,
  UnitsInStock: input.stock,
  SupplierID: input.supplierId,
  CategoryID: input.categoryId,
  QuantityPerUnit: input.quantityPerUnit,
  UnitsOnOrder: input.unitsOnOrder,
  ReorderLevel: input.reorderLevel,
  Discontinued: input.discontinued,
});

export const toUpdateDTO = (
  input: z.infer<typeof updateProductSchema>
): Partial<CreateProductDTO> => ({
  ...(input.name !== undefined && { ProductName: input.name }),
  ...(input.price !== undefined && { UnitPrice: input.price }),
  ...(input.stock !== undefined && { UnitsInStock: input.stock }),
  ...(input.supplierId !== undefined && { SupplierID: input.supplierId }),
  ...(input.categoryId !== undefined && { CategoryID: input.categoryId }),
  ...(input.quantityPerUnit !== undefined && { QuantityPerUnit: input.quantityPerUnit }),
  ...(input.unitsOnOrder !== undefined && { UnitsOnOrder: input.unitsOnOrder }),
  ...(input.reorderLevel !== undefined && { ReorderLevel: input.reorderLevel }),
  ...(input.discontinued !== undefined && { Discontinued: input.discontinued }),
});
