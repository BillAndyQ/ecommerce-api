import { createAuth0Api } from "@auth0/auth0-express-api";
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { auth0Config } from "../config/auth0.js";
import { AppError } from "./error.middleware.js";
import { userRateLimiter } from "./rateLimit.middleware.js";
import { RevocationRepository, type SessionToken } from "../users/revocation.repository.js";

export type Permission =
  | "create:products"
  | "update:products"
  | "delete:products"
  | "read:metrics"
  | "manage:users"
  | "read:customers"
  | "read:orders"
  | "create:orders"
  | "update:orders";

export type Role = "admin" | "manager" | "sales";

// El rol se guarda en app_metadata de Auth0 y una Action lo copia al token (ver AUTH0.md)
const ROLE_CLAIM = "https://northwind-api/role";

// Todos los roles trabajan con pedidos; cuáles ve cada uno se decide en src/users/scope.service.ts
const ORDER_PERMISSIONS = [
  "read:customers",
  "read:orders",
  "create:orders",
  "update:orders",
] as const satisfies readonly Permission[];

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: [
    "create:products",
    "update:products",
    "delete:products",
    "read:metrics",
    "manage:users",
    ...ORDER_PERMISSIONS,
  ],
  manager: ["create:products", "update:products", ...ORDER_PERMISSIONS],
  sales: [...ORDER_PERMISSIONS],
};

const isRole = (value: unknown): value is Role =>
  typeof value === "string" && Object.hasOwn(ROLE_PERMISSIONS, value);

export interface AuthUser {
  sub: string;
  role: Role | null;
  permissions: readonly Permission[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      session?: SessionToken;
    }
  }
}

const revocations = new RevocationRepository();

const unauthorized = (res: Response, error: string) => {
  res.status(401).header("WWW-Authenticate", "Bearer").json({ error });
};

const authenticate: RequestHandler = async (req, res, next) => {
  const raw = /^Bearer (\S+)$/i.exec(req.header("Authorization") ?? "")?.[1];
  if (!raw) {
    unauthorized(res, "Token faltante o inválido");
    return;
  }

  let claims: Record<string, unknown>;
  try {
    // Comprueba firma, emisor, audiencia y caducidad
    claims = await req.auth0.client.verifyAccessToken({ accessToken: raw });
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "auth_server_unavailable") {
      throw new AppError("No se puede contactar con Auth0, inténtalo más tarde", 503);
    }
    unauthorized(res, "Token expirado o no válido");
    return;
  }

  const session: SessionToken = {
    raw,
    sub: String(claims["sub"]),
    clientId: typeof claims["azp"] === "string" ? claims["azp"] : null,
    issuedAt: Number(claims["iat"] ?? 0),
    expiresAt: Number(claims["exp"]),
  };

  // Un token auténtico y sin caducar puede haberse anulado antes de tiempo
  if (await revocations.isRevoked(session)) {
    unauthorized(res, "La sesión se ha cerrado; inicia sesión de nuevo");
    return;
  }

  const claim = claims[ROLE_CLAIM];
  const role = isRole(claim) ? claim : null; // Sin rol válido no hay permisos

  req.session = session;
  req.user = {
    sub: session.sub,
    role,
    permissions: role ? ROLE_PERMISSIONS[role] : [],
  };
  next();
};

const auth0NotConfigured: RequestHandler = (_req, res) => {
  res.status(500).json({ error: "AUTH0_DOMAIN o AUTH0_AUDIENCE no configurados" });
};

const { domain, audience } = auth0Config;

// Exige un token de Auth0 válido y no revocado, y limita las peticiones de cada usuario
export const requireAuth: RequestHandler =
  domain && audience
    ? Router().use(createAuth0Api({ domain, audience }), authenticate, userRateLimiter)
    : auth0NotConfigured;

export const requirePermission = (permission: Permission) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: "No autenticado" });
      return;
    }
    if (!req.user.permissions.includes(permission)) {
      res.status(403).json({ error: "Sin permisos para este recurso" });
      return;
    }
    next();
  };
};
