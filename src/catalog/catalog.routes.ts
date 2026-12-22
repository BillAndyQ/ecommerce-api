import { Router } from "express";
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

export default router;
