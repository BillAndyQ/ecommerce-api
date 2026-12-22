import { getDbPool } from "../db/sqlserver.js";

export interface Category {
  CategoryID: number;
  CategoryName: string;
  Description: string | null;
}

export interface Supplier {
  SupplierID: number;
  CompanyName: string;
}

export interface Shipper {
  ShipperID: number;
  CompanyName: string;
}

// Listas cortas (la mayor, 29 proveedores): no necesitan paginación
export class CatalogRepository {
  async findCategories(): Promise<Category[]> {
    const pool = await getDbPool();
    const result = await pool.request().query<Category>(`
      SELECT CategoryID, CategoryName, Description
      FROM Categories
      ORDER BY CategoryName
    `);
    return result.recordset;
  }

  // La ruta es pública: no se incluyen los datos de contacto
  async findSuppliers(): Promise<Supplier[]> {
    const pool = await getDbPool();
    const result = await pool.request().query<Supplier>(`
      SELECT SupplierID, CompanyName
      FROM Suppliers
      ORDER BY CompanyName
    `);
    return result.recordset;
  }

  async findShippers(): Promise<Shipper[]> {
    const pool = await getDbPool();
    const result = await pool.request().query<Shipper>(`
      SELECT ShipperID, CompanyName
      FROM Shippers
      ORDER BY CompanyName
    `);
    return result.recordset;
  }
}
