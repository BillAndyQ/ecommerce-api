
import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";
import type { ListProductsQuery } from "./product.schema.js";

export interface Product {
  ProductID: number;
  ProductName: string;
  SupplierID: number | null;
  CategoryID: number | null;
  QuantityPerUnit: string | null;
  UnitPrice: number | null;
  UnitsInStock: number | null;
  UnitsOnOrder: number | null;
  ReorderLevel: number | null;
  Discontinued: boolean;
  RowVersion: Buffer; // SQL Server la cambia sola en cada UPDATE de la fila
}

export interface CreateProductDTO {
  ProductName: string;
  SupplierID?: number | null;
  CategoryID?: number | null;
  QuantityPerUnit?: string | null;
  UnitPrice?: number | null;
  UnitsInStock?: number | null;
  UnitsOnOrder?: number | null;
  ReorderLevel?: number | null;
  Discontinued?: boolean;
}

// ORDER BY no admite parámetros: la columna sale de esta lista, nunca de la petición
const SORT_COLUMNS: Record<ListProductsQuery["sort"], string> = {
  id: "ProductID",
  name: "ProductName",
  price: "UnitPrice",
  stock: "UnitsInStock",
};

export class ProductsRepository {

  async findPage(query: ListProductsQuery): Promise<{ rows: Product[]; total: number }> {
    const pool = await getDbPool();
    const request = pool.request();
    const conditions: string[] = [];

    // Los valores van siempre como parámetros; aquí solo se elige qué condiciones usar
    if (query.search) {
      // CHARINDEX busca el texto literal: % y _ no actúan como comodines
      request.input("search", sql.NVarChar(40), query.search);
      conditions.push("CHARINDEX(@search, ProductName) > 0");
    }
    if (query.categoryId !== undefined) {
      request.input("categoryId", sql.Int, query.categoryId);
      conditions.push("CategoryID = @categoryId");
    }
    if (query.supplierId !== undefined) {
      request.input("supplierId", sql.Int, query.supplierId);
      conditions.push("SupplierID = @supplierId");
    }
    if (query.minPrice !== undefined) {
      request.input("minPrice", sql.Money, query.minPrice);
      conditions.push("UnitPrice >= @minPrice");
    }
    if (query.maxPrice !== undefined) {
      request.input("maxPrice", sql.Money, query.maxPrice);
      conditions.push("UnitPrice <= @maxPrice");
    }
    if (query.discontinued !== undefined) {
      request.input("discontinued", sql.Bit, query.discontinued);
      conditions.push("Discontinued = @discontinued");
    }
    if (query.lowStock) {
      conditions.push("UnitsInStock <= ReorderLevel AND Discontinued = 0");
    }

    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const direction = query.order === "desc" ? "DESC" : "ASC";
    // ProductID desempata, para que ningún producto se repita entre páginas
    const orderBy =
      query.sort === "id"
        ? `ProductID ${direction}`
        : `${SORT_COLUMNS[query.sort]} ${direction}, ProductID`;

    const result = await request
      .input("offset", sql.Int, (query.page - 1) * query.limit)
      .input("limit", sql.Int, query.limit)
      .query(`
        SELECT COUNT(*) AS Total FROM Products ${where};

        SELECT *
        FROM Products
        ${where}
        ORDER BY ${orderBy}
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
      `);

    const [totals, rows] = result.recordsets as unknown as [{ Total: number }[], Product[]];
    return { rows, total: totals[0]?.Total ?? 0 };
  }

  async findById(id: number): Promise<Product | null> {
    const pool = await getDbPool();

    const result = await pool.request()
      .input("id", sql.Int, id)
      .query(`
        SELECT *
        FROM Products
        WHERE ProductID = @id
      `);

    return result.recordset[0] ?? null;
  }

  async create(tx: sql.Transaction, data: CreateProductDTO): Promise<number> {
    const result = await new sql.Request(tx)
      .input("ProductName", sql.NVarChar(40), data.ProductName)
      .input("SupplierID", sql.Int, data.SupplierID ?? null)
      .input("CategoryID", sql.Int, data.CategoryID ?? null)
      .input("QuantityPerUnit", sql.NVarChar(20), data.QuantityPerUnit ?? null)
      .input("UnitPrice", sql.Money, data.UnitPrice ?? null)
      .input("UnitsInStock", sql.SmallInt, data.UnitsInStock ?? null)
      .input("UnitsOnOrder", sql.SmallInt, data.UnitsOnOrder ?? null)
      .input("ReorderLevel", sql.SmallInt, data.ReorderLevel ?? null)
      .input("Discontinued", sql.Bit, data.Discontinued ?? false)
      .query(`
        INSERT INTO Products (
          ProductName, SupplierID, CategoryID, QuantityPerUnit,
          UnitPrice, UnitsInStock, UnitsOnOrder, ReorderLevel,
          Discontinued
        )
        OUTPUT INSERTED.ProductID
        VALUES (
          @ProductName, @SupplierID, @CategoryID, @QuantityPerUnit,
          @UnitPrice, @UnitsInStock, @UnitsOnOrder, @ReorderLevel,
          @Discontinued
        )
      `);

    return result.recordset[0].ProductID;
  }

  // Solo guarda si el producto sigue en la versión que leyó el cliente. Comprobar y guardar
  // es una única sentencia: entre ambas cosas no puede colarse un pedido.
  // Devuelve null si el producto cambió o no existe.
  async update(
    id: number,
    data: Partial<CreateProductDTO>,
    version: Buffer
  ): Promise<Product | null> {
    const fields = {
      ProductName: sql.NVarChar(40),
      SupplierID: sql.Int,
      CategoryID: sql.Int,
      QuantityPerUnit: sql.NVarChar(20),
      UnitPrice: sql.Money,
      UnitsInStock: sql.SmallInt,
      UnitsOnOrder: sql.SmallInt,
      ReorderLevel: sql.SmallInt,
      Discontinued: sql.Bit
    };
    const pool = await getDbPool();

    const request = pool.request()
      .input("id", sql.Int, id)
      .input("version", sql.VarBinary(8), version);
    const updates: string[] = [];

    for (const [key, value] of Object.entries(data)) {
      if (key in fields) {
        request.input(key, fields[key as keyof typeof fields], value);
        updates.push(`${key} = @${key}`);
      }
    }

    if (updates.length === 0) {
      const product = await this.findById(id);
      return product?.RowVersion.equals(version) ? product : null;
    }

    const result = await request.query(`
      UPDATE Products
      SET ${updates.join(", ")}
      OUTPUT INSERTED.*
      WHERE ProductID = @id AND RowVersion = @version
    `);

    return result.recordset[0] ?? null;
  }

  async delete(id: number): Promise<boolean> {
    const pool = await getDbPool();

    const result = await pool.request()
      .input("id", sql.Int, id)
      .query(`
      DELETE FROM Products
      WHERE ProductID = @id
    `);

    return (result.rowsAffected[0] ?? 0) > 0;
  }
}
