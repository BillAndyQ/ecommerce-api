import cors, { type CorsOptions } from "cors";
import type { RequestHandler } from "express";
import helmet from "helmet";

const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions: CorsOptions = {
  origin(origin, callback) {
    // Permite clientes sin Origin (curl, healthchecks, apps nativas)
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origen no permitido por CORS"));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

export const helmetMiddleware: RequestHandler = helmet();
export const corsMiddleware: RequestHandler = cors(corsOptions);