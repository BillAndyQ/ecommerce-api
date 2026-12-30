import cors, { type CorsOptionsDelegate } from "cors";
import type { Request, RequestHandler } from "express";
import helmet from "helmet";

const allowedOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// La página de /docs la sirve la propia API: su origen es el mismo servidor al que llama
const isSameOrigin = (origin: string, host: string | undefined): boolean =>
  URL.canParse(origin) && new URL(origin).host === host;

const corsOptions: CorsOptionsDelegate<Request> = (req, callback) => {
  const origin = req.headers.origin;

  // Permite clientes sin Origin (curl, healthchecks, apps nativas)
  if (origin && !allowedOrigins.includes(origin) && !isSameOrigin(origin, req.headers.host)) {
    callback(new Error("Origen no permitido por CORS"));
    return;
  }
  callback(null, {
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "If-Match"],
    exposedHeaders: ["ETag", "Idempotency-Replayed"],
  });
};

export const helmetMiddleware: RequestHandler = helmet();
export const corsMiddleware: RequestHandler = cors(corsOptions);