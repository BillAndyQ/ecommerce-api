import { Router } from "express";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { CatalogRepository } from "./catalog.repository.js";

const router = Router();
const catalogRepository = new CatalogRepository();

router.get("/categories", async (_req, res) => {
  const categories = await catalogRepository.findCategories();
  res.json({
    data: categories.map((row) => ({
      id: row.CategoryID,
      name: row.CategoryName,
      description: row.Description,
    })),
  });
});

router.get("/suppliers", async (_req, res) => {
  const suppliers = await catalogRepository.findSuppliers();
  res.json({ data: suppliers.map((row) => ({ id: row.SupplierID, name: row.CompanyName })) });
});

router.get("/shippers", requireAuth, requirePermission("read:orders"), async (_req, res) => {
  const shippers = await catalogRepository.findShippers();
  res.json({ data: shippers.map((row) => ({ id: row.ShipperID, name: row.CompanyName })) });
});

export default router;
