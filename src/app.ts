import express from "express";
import morgan from "morgan";
import { requireAuth, requirePermission } from "./middlewares/auth.middleware.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middlewares/error.middleware.js";
import { ipRateLimiter } from "./middlewares/rateLimit.middleware.js";
import {
  corsMiddleware,
  helmetMiddleware,
} from "./middlewares/security.middleware.js";

import catalogRouter from "./catalog/catalog.routes.js";
import customersRouter from "./customers/customer.routes.js";
import docsRouter from "./docs/docs.routes.js";
import ordersRouter from "./orders/order.routes.js";
import productsRouter from "./products/product.routes.js";
import usersRouter from "./users/user.routes.js";

const app = express();

app.disable("x-powered-by");
// Cuántos proxies (Nginx, Cloudflare...) hay delante, para conocer la IP real del cliente.
// Con 0 se ignora X-Forwarded-For: cualquiera podría inventarla y saltarse el límite por IP
app.set("trust proxy", Number(process.env.TRUST_PROXY) || 0);

// 1. Seguridad, CORS, logs y rate limit global
app.use(helmetMiddleware);
app.use(corsMiddleware);
if (process.env.NODE_ENV !== "test") {
  app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
}

// Antes del límite: debe responder aunque Redis esté caído
app.get("/api/v1/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.use(ipRateLimiter);

// 2. Parsers con límite de tamaño
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

// 3. Rutas
const api = express.Router();

api.use("/products", productsRouter);
api.use(catalogRouter);
api.use("/customers", customersRouter);
api.use("/orders", ordersRouter);
api.use(usersRouter);
api.get("/admin/metrics", requireAuth, requirePermission("read:metrics"), (_req, res) => {
  res.json({ metrics: {} });
});

app.use("/api/v1", api);
app.use("/docs", docsRouter); // Documentación e inicio de sesión

// 4. 404 y manejo global de errores (siempre al final)
app.use(notFoundHandler);
app.use(errorHandler);

export default app;