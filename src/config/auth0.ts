// AUTH0_DOMAIN va sin https:// ni rutas, p. ej. dev-abc123.us.auth0.com
const domain = process.env.AUTH0_DOMAIN?.trim();

if (domain && !/^[a-z0-9.-]+$/i.test(domain)) {
  throw new Error(
    `AUTH0_DOMAIN debe ser solo el dominio, sin https:// ni rutas: "${domain}"`
  );
}

export const auth0Config = {
  domain,
  audience: process.env.AUTH0_AUDIENCE?.trim(),
  swaggerClientId: process.env.AUTH0_SWAGGER_CLIENT_ID?.trim(),
};
