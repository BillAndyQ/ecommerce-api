import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";
import type { ListCustomersQuery } from "./customer.schema.js";

export interface Customer {
  CustomerID: string;
  CompanyName: string;
  ContactName: string | null;
  Phone: string | null;
  City: string | null;
  Country: string | null;
}

export class CustomersRepository {
  async findPage(query: ListCustomersQuery): Promise<{ rows: Customer[]; total: number }> {
    const pool = await getDbPool();
    const where = query.search
      ? "WHERE CHARINDEX(@search, CompanyName) > 0 OR CustomerID = @search"
      : "";

    const result = await pool.request()
      .input("search", sql.NVarChar(40), query.search ?? null)
      .input("offset", sql.Int, (query.page - 1) * query.limit)
      .input("limit", sql.Int, query.limit)
      .query(`
        SELECT COUNT(*) AS Total FROM Customers ${where};

        SELECT CustomerID, CompanyName, ContactName, Phone, City, Country
        FROM Customers
        ${where}
        ORDER BY CompanyName, CustomerID
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
      `);

    const [totals, rows] = result.recordsets as unknown as [{ Total: number }[], Customer[]];
    return { rows, total: totals[0]?.Total ?? 0 };
  }
}
