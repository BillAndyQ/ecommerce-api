import { createHash } from "node:crypto";
import { withRedis } from "../db/redis.js";

export interface SessionToken {
  raw: string;
  sub: string;
  clientId: string | null; // Aplicación que pidió el token
  issuedAt: number;
  expiresAt: number;
}

// Duración máxima que Auth0 permite para un access token de una API propia (30 días).
// Pasado ese tiempo ya no quedan tokens antiguos y la marca puede desaparecer.
const MAX_TOKEN_LIFETIME = 30 * 24 * 60 * 60;
const CLOCK_MARGIN = 60;

const now = () => Math.floor(Date.now() / 1000);

// Se guarda la huella del token, nunca el token
const tokenKey = (raw: string) =>
  `revoked:token:${createHash("sha256").update(raw).digest("hex")}`;
const userKey = (sub: string) => `revoked:user:${sub}`;

export class RevocationRepository {
  // Cierra una sesión: solo deja de valer este token
  async revokeToken({ raw, expiresAt }: SessionToken): Promise<void> {
    const ttl = Math.max(expiresAt - now(), 0) + CLOCK_MARGIN;
    await withRedis((redis) => redis.set(tokenKey(raw), "1", { expiration: { type: "EX", value: ttl } }));
  }

  // Dejan de valer todos los tokens del usuario emitidos hasta ahora
  async revokeUser(sub: string): Promise<void> {
    await withRedis((redis) =>
      redis.set(userKey(sub), String(now()), {
        expiration: { type: "EX", value: MAX_TOKEN_LIFETIME + CLOCK_MARGIN },
      })
    );
  }

  async isRevoked({ raw, sub, issuedAt }: SessionToken): Promise<boolean> {
    const [token, userRevokedAt] = await withRedis((redis) =>
      redis.mGet([tokenKey(raw), userKey(sub)])
    );
    return token != null || (userRevokedAt != null && issuedAt <= Number(userRevokedAt));
  }
}
