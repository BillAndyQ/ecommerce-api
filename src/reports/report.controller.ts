import type { Request, Response } from "express";
import { ReportsRepository } from "./report.repository.js";
import type { SalesReportQuery } from "./report.schema.js";

const reportsRepository = new ReportsRepository();

export const getMonthlySales = async (req: Request, res: Response) => {
  const rows = await reportsRepository.findMonthlySales(req.query as SalesReportQuery);

  res.json({
    data: rows.map((row) => ({
      month: `${row.SalesYear}-${String(row.SalesMonth).padStart(2, "0")}`,
      orders: row.Orders,
      total: row.Total,
    })),
  });
};
