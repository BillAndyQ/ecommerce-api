// Debe importarse antes que la app: prepara la base de pruebas y un Auth0 simulado
import "dotenv/config";
import { generateKeyPairSync, type KeyObject } from "node:crypto";
import jwt from "jsonwebtoken";

const DOMAIN = "tenant.auth0.test";
const AUDIENCE = "https://northwind-api";
const ISSUER = `https://${DOMAIN}/`;
const ROLE_CLAIM = "https://northwind-api/role";

process.env.DB_DATABASE = "Northwind_Test";
process.env.CORS_ORIGINS = "http://localhost:5173";
// Con los mismos permisos que la API real; lo crea globalSetup con una contraseña al azar
process.env.DB_USER = "northwind_test_api";
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD;
const redisUrl = new URL(process.env.REDIS_URL || "redis://localhost:6379");
redisUrl.pathname = "/15"; // Separada de la base 0, que usa la aplicación
process.env.REDIS_URL = redisUrl.href;
process.env.AUTH0_DOMAIN = DOMAIN;
process.env.AUTH0_AUDIENCE = AUDIENCE;
process.env.AUTH0_SWAGGER_CLIENT_ID = "swagger-client";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
export const otherPrivateKey = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  if (!url.startsWith(ISSUER)) return realFetch(input, init);

  if (url.endsWith("/.well-known/openid-configuration")) {
    return Response.json({
      issuer: ISSUER,
      jwks_uri: `${ISSUER}.well-known/jwks.json`,
      authorization_endpoint: `${ISSUER}authorize`,
      token_endpoint: `${ISSUER}oauth/token`,
    });
  }
  return Response.json({
    keys: [{ ...publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" }],
  });
};

interface TokenOptions {
  sub?: string;
  role?: unknown;
  audience?: string;
  issuer?: string;
  expiresIn?: number;
  issuedAgo?: number; // Segundos desde que se emitió
  key?: KeyObject;
}

export const createToken = ({
  sub = "auth0|test",
  role,
  audience = AUDIENCE,
  issuer = ISSUER,
  expiresIn = 300,
  issuedAgo = 0,
  key = privateKey,
}: TokenOptions = {}) =>
  jwt.sign(
    {
      sub,
      azp: "swagger-client",
      iat: Math.floor(Date.now() / 1000) - issuedAgo,
      ...(role !== undefined && { [ROLE_CLAIM]: role }),
    },
    key.export({ type: "pkcs8", format: "pem" }),
    { algorithm: "RS256", keyid: "test", audience, issuer, expiresIn }
  );

// El rol modificado sin volver a firmar
export const tamperRole = (token: string, role: string) => {
  const [header, payload, signature] = token.split(".");
  const claims = JSON.parse(Buffer.from(payload!, "base64url").toString());
  const changed = Buffer.from(JSON.stringify({ ...claims, [ROLE_CLAIM]: role })).toString("base64url");
  return `${header}.${changed}.${signature}`;
};
