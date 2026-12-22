import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";

export const validate =
  (schemas: { body?: ZodTypeAny; query?: ZodTypeAny; params?: ZodTypeAny }) =>
  (req: Request, res: Response, next: NextFunction) => {
    if (schemas.params) {
      const parsed = schemas.params.safeParse(req.params);
      if (!parsed.success) {
        res.status(400).json({ error: "Parámetros inválidos", details: parsed.error.flatten() });
        return;
      }
      req.params = parsed.data as Request["params"];
    }

    if (schemas.query) {
      const parsed = schemas.query.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({ error: "Query inválida", details: parsed.error.flatten() });
        return;
      }
      // En Express 5 req.query es un getter: no admite asignación directa
      Object.defineProperty(req, "query", { value: parsed.data, configurable: true, enumerable: true, writable: true });
    }

    if (schemas.body) {
      const parsed = schemas.body.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "Cuerpo inválido", details: parsed.error.flatten() });
        return;
      }
      req.body = parsed.data;
    }

    next();
  };