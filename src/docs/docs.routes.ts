import { Router } from "express";
import helmet from "helmet";
import swaggerUi from "swagger-ui-express";
import { auth0Config } from "../config/auth0.js";
import { openApiDocument } from "./openapi.js";

const { domain, audience, swaggerClientId } = auth0Config;

const router = Router();

// Swagger necesita excepciones que el resto de la API no tiene:
// llamar a Auth0 para obtener el token y hablar con la ventana de inicio de sesión
router.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "connect-src": ["'self'", ...(domain ? [`https://${domain}`] : [])],
        "upgrade-insecure-requests": null,
      },
    },
    crossOriginOpenerPolicy: { policy: "unsafe-none" },
  })
);

router.get("/openapi.json", (_req, res) => {
  res.json(openApiDocument);
});

router.use(
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    customSiteTitle: "API Northwind",
    swaggerOptions: {
      oauth: {
        clientId: swaggerClientId ?? "",
        scopes: "openid",
        usePkceWithAuthorizationCodeGrant: true,
        // Sin audience, Auth0 no emite un JWT para esta API
        additionalQueryStringParams: { audience: audience ?? "" },
      },
    },
  })
);

export default router;
