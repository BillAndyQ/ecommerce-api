import type { Request, RequestHandler } from "express";
import { rateLimit, type Options } from "express-rate-limit";
import { RedisStore } from "rate-limit-redis";
import { withTimeout } from "../db/redis.js";
import { AppError } from "./error.middleware.js";

// Los contadores están en Redis: todas las copias de la API comparten la misma cuenta
class SharedStore extends RedisStore {
  constructor(prefix: string) {
    super({
      prefix,
      // Sin convertir el error: el almacén necesita reconocer algunos de Redis
      sendCommand: (...command: string[]) => withTimeout((redis) => redis.sendCommand(command)),
    });
  }

  // Al arrancar puede no haber conexión todavía; lo reintenta en la primera petición
  override async init(options: Options): Promise<void> {
    await super.init(options).catch(() => {});
  }
}

const createLimiter = (
  name: string,
  limit: number,
  message: string,
  keyGenerator?: (req: Request) => string
): RequestHandler => {
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 min
    limit,
    identifier: name,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: message },
    store: new SharedStore(`rate:${name}:`),
    ...(keyGenerator && { keyGenerator }),
  });

  // Si Redis no responde se bloquea: mejor no dar servicio que darlo sin límite
  return (req, res, next) =>
    limiter(req, res, (err?: unknown) => {
      next(err ? new AppError("Servicio no disponible, inténtalo más tarde", 503) : undefined);
    });
};

const byUser = (req: Request) => req.user!.sub;
const TOO_MANY = "Demasiadas peticiones, intenta más tarde";

// Por IP, para todos. Más alto que el de usuario: una oficina puede compartir IP
export const ipRateLimiter = createLimiter("ip", 300, TOO_MANY);

// Por usuario, sea cual sea su IP. Van después de identificarlo
export const userRateLimiter = createLimiter("user", 100, TOO_MANY, byUser);
export const createOrderRateLimiter = createLimiter(
  "orders",
  20,
  "Demasiados pedidos seguidos, intenta más tarde",
  byUser
);
