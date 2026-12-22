import { Router } from "express";
import { sendCached } from "../cache/catalog.cache.js";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { CatalogRepository } from "./catalog.repository.js";

const router = Router();
const catalogRepository = new CatalogRepository();

router.get("/categories", async (_req, res) => {
  await sendCached(res, "categories", async () => {
    const categories = await catalogRepository.findCategories();
    return {
      data: categories.map((row) => ({
        id: row.CategoryID,
        name: row.CategoryName,
        description: row.Description,
      })),
    };
  });
});

router.get("/suppliers", async (_req, res) => {
  await sendCached(res, "suppliers", async () => {
    const suppliers = await catalogRepository.findSuppliers();
    return { data: suppliers.map((row) => ({ id: row.SupplierID, name: row.CompanyName })) };
  });
});

router.get("/shippers", requireAuth, requirePermission("read:orders"), async (_req, res) => {
  const shippers = await catalogRepository.findShippers();
  res.json({ data: shippers.map((row) => ({ id: row.ShipperID, name: row.CompanyName })) });
});

export default router;
