import type { NextFunction, Request, Response } from "express";

export class AppError extends Error {
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.originalUrl}` });
};

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message, details: err.details });
    return;
  }

  if (err instanceof Error && err.message.includes("CORS")) {
    res.status(403).json({ error: err.message });
    return;
  }

  // Errores del cliente detectados por Express, como un JSON mal escrito
  const status = err instanceof Error && "status" in err ? Number(err.status) : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({
      error: status === 413 ? "La petición es demasiado grande" : "Petición mal formada",
    });
    return;
  }

  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
};