import { createAuth0Api, requiresAuth } from "@auth0/auth0-express-api";
import {
  Router,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { auth0Config } from "../config/auth0.js";
import { RevocationRepository, type SessionToken } from "../users/revocation.repository.js";

export type Permission =
  | "create:products"
  | "update:products"
  | "delete:products"
  | "read:metrics"
  | "manage:users";

export type Role = "admin" | "manager" | "sales";

// El rol se guarda en app_metadata de Auth0 y una Action lo copia al token (ver AUTH0.md)
const ROLE_CLAIM = "https://northwind-api/role";

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  admin: [
    "create:products",
    "update:products",
    "delete:products",
    "read:metrics",
    "manage:users",
  ],
  manager: ["create:products", "update:products"],
  sales: [],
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

// Un token auténtico y sin caducar puede haberse anulado antes de tiempo
const rejectRevoked: RequestHandler = async (req, res, next) => {
  const token = req.auth0.user!;
  const session: SessionToken = {
    raw: req.auth0.token!,
    sub: token.sub,
    issuedAt: Number(token["iat"] ?? 0),
    expiresAt: Number(token["exp"]),
  };

  if (await revocations.isRevoked(session)) {
    res
      .status(401)
      .header("WWW-Authenticate", 'Bearer error="invalid_token"')
      .json({ error: "La sesión se ha cerrado; inicia sesión de nuevo" });
    return;
  }

  req.session = session;
  next();
};

const setUser: RequestHandler = (req, _res, next) => {
  const token = req.auth0.user!;
  const claim = token[ROLE_CLAIM];
  const role = isRole(claim) ? claim : null; // Sin rol válido no hay permisos

  req.user = {
    sub: token.sub,
    role,
    permissions: role ? ROLE_PERMISSIONS[role] : [],
  };
  next();
};

// La librería responde sin cuerpo cuando falta el token
const requireBearer: RequestHandler = (req, res, next) => {
  if (!/^Bearer \S+$/i.test(req.header("Authorization") ?? "")) {
    res.status(401).header("WWW-Authenticate", "Bearer").json({ error: "Token faltante o inválido" });
    return;
  }
  next();
};

const auth0NotConfigured: RequestHandler = (_req, res) => {
  res.status(500).json({ error: "AUTH0_DOMAIN o AUTH0_AUDIENCE no configurados" });
};

const { domain, audience } = auth0Config;

// Valida firma, emisor, audiencia y caducidad del access token de Auth0,
// y comprueba en Redis que no se haya revocado
export const requireAuth: RequestHandler =
  domain && audience
    ? Router().use(
        requireBearer,
        createAuth0Api({ domain, audience }),
        requiresAuth(),
        rejectRevoked,
        setUser
      )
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
