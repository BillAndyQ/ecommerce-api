import { Router } from "express";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { CustomersRepository } from "./customer.repository.js";
import { listCustomersQuerySchema, type ListCustomersQuery } from "./customer.schema.js";

const router = Router();
const customersRepository = new CustomersRepository();

router.get(
  "/",
  requireAuth,
  requirePermission("read:customers"),
  validate({ query: listCustomersQuerySchema }),
  async (req, res) => {
    const query = req.query as unknown as ListCustomersQuery;
    const { rows, total } = await customersRepository.findPage(query);

    res.json({
      data: rows.map((row) => ({
        id: row.CustomerID,
        name: row.CompanyName,
        contact: row.ContactName,
        phone: row.Phone,
        city: row.City,
        country: row.Country,
      })),
      pagination: { page: query.page, limit: query.limit, total },
    });
  }
);

export default router;
