
import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";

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

export class ProductsRepository {

  async findAll(): Promise<Product[]> {
    const pool = await getDbPool();
    const result = await pool.request().query(`
      SELECT *
      FROM Products
      ORDER BY ProductID
    `);

    return result.recordset;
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

  async create(data: CreateProductDTO): Promise<Product> {
    const pool = await getDbPool();

    const result = await pool.request()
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
        OUTPUT INSERTED.*
        VALUES (
          @ProductName, @SupplierID, @CategoryID, @QuantityPerUnit,
          @UnitPrice, @UnitsInStock, @UnitsOnOrder, @ReorderLevel,
          @Discontinued
        )
      `);

    return result.recordset[0];
  }

  async update(id: number, data: Partial<CreateProductDTO>): Promise<Product | null> {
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

    const request = pool.request().input("id", sql.Int, id);
    const updates: string[] = [];

    for (const [key, value] of Object.entries(data)) {
      if (key in fields) {
        request.input(key, fields[key as keyof typeof fields], value);
        updates.push(`${key} = @${key}`);
      }
    }

    if (updates.length === 0) {
      return this.findById(id);
    }

    const result = await request.query(`
      UPDATE Products
      SET ${updates.join(", ")}
      OUTPUT INSERTED.*
      WHERE ProductID = @id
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

  async searchByName(name: string): Promise<Product[]>{
    const pool = await getDbPool();
    const result = await pool.request()
    .input("nameProduct", sql.NVarChar(40), name)
    .query(`
      select * from Products p where p.ProductName = @nameProduct;
    `);

    return result.recordset;
  }
}
