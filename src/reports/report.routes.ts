import { Router } from "express";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { getMonthlySales } from "./report.controller.js";
import { salesReportQuerySchema } from "./report.schema.js";

const router = Router();

router.get(
  "/admin/metrics",
  requireAuth,
  requirePermission("read:metrics"),
  validate({ query: salesReportQuerySchema }),
  getMonthlySales
);

export default router;
