import express from "express";
import morgan from "morgan";
import { requireAuth, requirePermission } from "./middlewares/auth.middleware.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/error.middleware.js";
import {
  globalRateLimiter,
} from "./middlewares/rateLimit.middleware.js";
import {
  corsMiddleware,
  helmetMiddleware,
} from "./middlewares/security.middleware.js";

import docsRouter from "./docs/docs.routes.js";
import productsRouter from "./products/product.routes.js";
import usersRouter from "./users/user.routes.js";

const app = express();

app.disable("x-powered-by");
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1); // Necesario detrás de Nginx/Cloudflare para rate limit por IP real
}

// 1. Seguridad, CORS, logs y rate limit global
app.use(helmetMiddleware);
app.use(corsMiddleware);
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}
app.use(globalRateLimiter);

// 2. Parsers con límite de tamaño
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

// 3. Rutas públicas
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/products", productsRouter);
app.use("/docs", docsRouter); // Documentación e inicio de sesión


// 4. Rutas privadas (autenticadas)
app.use("/api", usersRouter);

// 5. Rutas privadas con permiso
app.get("/api/admin/metrics", requireAuth, requirePermission("read:metrics"), (_req, res) => {
  res.json({ metrics: {} });
});

// 6. 404 y manejo global de errores (siempre al final)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;