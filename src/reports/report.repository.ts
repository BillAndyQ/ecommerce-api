import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";
import { LINE_TOTAL } from "../orders/order.repository.js";
import type { SalesReportQuery } from "./report.schema.js";

export interface MonthlySales {
  SalesYear: number;
  SalesMonth: number;
  Orders: number;
  Total: number;
}

export class ReportsRepository {
  // Cada fila es un mes. Cuenta desde que se hace el pedido, sin los cancelados.
  // El total es de productos con su descuento, al precio de la venta y sin transporte.
  async findMonthlySales({ from, to }: SalesReportQuery): Promise<MonthlySales[]> {
    const pool = await getDbPool();
    const result = await pool.request()
      .input("from", sql.Date, from ?? null)
      .input("to", sql.Date, to ?? null)
      .query<MonthlySales>(`
        SELECT
          YEAR(o.OrderDate) AS SalesYear,
          MONTH(o.OrderDate) AS SalesMonth,
          COUNT(DISTINCT o.OrderID) AS Orders, -- El JOIN repite el pedido en cada línea
          SUM(${LINE_TOTAL}) AS Total
        FROM Orders o
        INNER JOIN [Order Details] d ON d.OrderID = o.OrderID
        WHERE o.CancelledAt IS NULL
          AND (@from IS NULL OR o.OrderDate >= @from)
          AND (@to IS NULL OR o.OrderDate < DATEADD(day, 1, @to)) -- Incluye el último día entero
        GROUP BY YEAR(o.OrderDate), MONTH(o.OrderDate)
        ORDER BY SalesYear, SalesMonth
      `);
    return result.recordset;
  }
}
