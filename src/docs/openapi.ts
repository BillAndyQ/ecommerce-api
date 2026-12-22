import { auth0Config } from "../config/auth0.js";
import { PRODUCT_SORT_FIELDS } from "../products/product.schema.js";

const { domain } = auth0Config;

const json = (schema: object) => ({ content: { "application/json": { schema } } });
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const response = (description: string, schema: object) => ({ description, ...json(schema) });
const error = (description: string) => response(description, ref("Error"));

const productProperties = {
  name: { type: "string", minLength: 2, maxLength: 40 },
  price: { type: "number", minimum: 0 },
  stock: { type: "integer", minimum: 0, maximum: 32767 },
  supplierId: { type: "integer", nullable: true },
  categoryId: { type: "integer", nullable: true },
  quantityPerUnit: { type: "string", maxLength: 20, nullable: true },
  unitsOnOrder: { type: "integer", minimum: 0, maximum: 32767 },
  reorderLevel: { type: "integer", minimum: 0, maximum: 32767 },
  discontinued: { type: "boolean" },
};

const productId = { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } };
const product = { type: "object", properties: { data: ref("Product") } };

const pageParameters = [
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
];
const page = (schema: string) => ({
  type: "object",
  properties: {
    data: { type: "array", items: ref(schema) },
    pagination: {
      type: "object",
      properties: {
        page: { type: "integer" },
        limit: { type: "integer" },
        total: { type: "integer" },
      },
    },
  },
});

const secured = [{ auth0: [] }, { token: [] }];
const authErrors = {
  401: error("Sin sesión válida"),
  403: error("Sin permiso para esta acción"),
  503: error("No se puede comprobar la sesión: Redis o Auth0 no responden"),
};

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "API de comercio Northwind",
    version: "1.0.0",
    description:
      "Pulsa **Authorize** para iniciar sesión con Auth0. El catálogo es público; el resto depende del rol.",
  },
  servers: [{ url: "/api/v1" }],
  tags: [{ name: "Sesión" }, { name: "Usuarios" }, { name: "Productos" }, { name: "Clientes" }],
  paths: {
    "/me": {
      get: {
        tags: ["Sesión"],
        summary: "Usuario identificado: rol, permisos y empleado",
        security: secured,
        responses: {
          200: response("Usuario actual", {
            type: "object",
            properties: { user: ref("CurrentUser") },
          }),
          401: authErrors[401],
          503: authErrors[503],
        },
      },
    },
    "/logout": {
      post: {
        tags: ["Sesión"],
        summary: "Cerrar la sesión: el token actual deja de valer",
        description:
          "Abre después `logoutUrl` en el navegador para cerrar también la sesión de Auth0.",
        security: secured,
        responses: {
          200: response("Sesión cerrada", {
            type: "object",
            properties: {
              data: {
                type: "object",
                properties: { logoutUrl: { type: "string", format: "uri" } },
              },
            },
          }),
          401: authErrors[401],
          503: authErrors[503],
        },
      },
    },
    "/admin/users/{id}/revoke": {
      post: {
        tags: ["Usuarios"],
        summary: "Anular todos los tokens de un usuario (admin)",
        description:
          "Corta sus sesiones actuales, pero puede volver a entrar. Para impedirlo, bloquéalo en Auth0.",
        security: secured,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" }, example: "auth0|64f0c1" },
        ],
        responses: {
          204: { description: "Tokens anulados" },
          400: error("ID de usuario inválido"),
          ...authErrors,
        },
      },
    },
    "/admin/users/{id}/employee": {
      put: {
        tags: ["Usuarios"],
        summary: "Vincular un usuario de Auth0 con un empleado (admin)",
        security: secured,
        parameters: [
          { name: "id", in: "path", required: true, schema: { type: "string" }, example: "auth0|64f0c1" },
        ],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["employeeId"],
            properties: { employeeId: { type: "integer", example: 5 } },
          }),
        },
        responses: {
          200: response("Usuario vinculado", {
            type: "object",
            properties: {
              data: {
                type: "object",
                properties: { userId: { type: "string" }, employee: ref("Employee") },
              },
            },
          }),
          400: error("Datos inválidos o empleado inexistente"),
          ...authErrors,
          409: error("El empleado ya está vinculado a otro usuario"),
        },
      },
    },
    "/products": {
      get: {
        tags: ["Productos"],
        summary: "Listar, buscar, filtrar y ordenar productos",
        parameters: [
          ...pageParameters,
          { name: "search", in: "query", description: "Texto contenido en el nombre", schema: { type: "string", maxLength: 40 } },
          { name: "categoryId", in: "query", schema: { type: "integer", minimum: 1 } },
          { name: "supplierId", in: "query", schema: { type: "integer", minimum: 1 } },
          { name: "minPrice", in: "query", schema: { type: "number", minimum: 0 } },
          { name: "maxPrice", in: "query", schema: { type: "number", minimum: 0 } },
          { name: "discontinued", in: "query", description: "Sin valor, devuelve todos", schema: { type: "boolean" } },
          { name: "lowStock", in: "query", description: "Solo productos activos que hay que reponer", schema: { type: "boolean", default: false } },
          { name: "sort", in: "query", schema: { type: "string", enum: [...PRODUCT_SORT_FIELDS], default: "id" } },
          { name: "order", in: "query", schema: { type: "string", enum: ["asc", "desc"], default: "asc" } },
        ],
        responses: {
          200: response("Página de productos", page("Product")),
          400: error("Parámetros inválidos"),
        },
      },
      post: {
        tags: ["Productos"],
        summary: "Crear un producto (manager, admin)",
        security: secured,
        requestBody: { required: true, ...json(ref("CreateProduct")) },
        responses: {
          201: response("Producto creado", product),
          400: error("Datos inválidos"),
          ...authErrors,
        },
      },
    },
    "/categories": {
      get: {
        tags: ["Productos"],
        summary: "Listar categorías",
        responses: {
          200: response("Categorías", {
            type: "object",
            properties: { data: { type: "array", items: ref("Category") } },
          }),
        },
      },
    },
    "/suppliers": {
      get: {
        tags: ["Productos"],
        summary: "Listar proveedores",
        responses: {
          200: response("Proveedores", {
            type: "object",
            properties: { data: { type: "array", items: ref("Supplier") } },
          }),
        },
      },
    },
    "/customers": {
      get: {
        tags: ["Clientes"],
        summary: "Listar y buscar clientes",
        security: secured,
        parameters: [
          ...pageParameters,
          { name: "search", in: "query", description: "Parte del nombre, o el código exacto", schema: { type: "string", maxLength: 40 } },
        ],
        responses: {
          200: response("Página de clientes", page("Customer")),
          400: error("Parámetros inválidos"),
          ...authErrors,
        },
      },
    },
    "/shippers": {
      get: {
        tags: ["Clientes"],
        summary: "Listar transportistas",
        security: secured,
        responses: {
          200: response("Transportistas", {
            type: "object",
            properties: { data: { type: "array", items: ref("Supplier") } },
          }),
          ...authErrors,
        },
      },
    },
    "/products/{id}": {
      get: {
        tags: ["Productos"],
        summary: "Consultar un producto",
        parameters: [productId],
        responses: { 200: response("Producto", product), 404: error("No existe") },
      },
      patch: {
        tags: ["Productos"],
        summary: "Editar un producto (manager, admin)",
        security: secured,
        parameters: [productId],
        requestBody: { required: true, ...json(ref("UpdateProduct")) },
        responses: {
          200: response("Producto actualizado", product),
          400: error("Datos inválidos"),
          ...authErrors,
          404: error("No existe"),
        },
      },
      delete: {
        tags: ["Productos"],
        summary: "Borrar un producto sin ventas (admin)",
        security: secured,
        parameters: [productId],
        responses: {
          204: { description: "Borrado" },
          ...authErrors,
          404: error("No existe"),
          409: error("El producto tiene pedidos asociados"),
        },
      },
    },
  },
  components: {
    securitySchemes: {
      auth0: {
        type: "oauth2",
        description: "Inicio de sesión con Auth0. Deja client_secret vacío.",
        flows: {
          authorizationCode: {
            authorizationUrl: `https://${domain || "AUTH0_DOMAIN"}/authorize`,
            tokenUrl: `https://${domain || "AUTH0_DOMAIN"}/oauth/token`,
            scopes: { openid: "Identificar al usuario" },
          },
        },
      },
      token: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description: "Alternativa: pegar un access token ya emitido.",
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: { error: { type: "string" }, details: {} },
      },
      Employee: {
        type: "object",
        nullable: true,
        properties: {
          id: { type: "integer" },
          name: { type: "string" },
          title: { type: "string", nullable: true },
        },
      },
      CurrentUser: {
        type: "object",
        properties: {
          sub: { type: "string" },
          role: { type: "string", nullable: true, enum: ["admin", "manager", "sales", null] },
          permissions: { type: "array", items: { type: "string" } },
          employee: ref("Employee"),
        },
      },
      Category: {
        type: "object",
        properties: {
          id: { type: "integer" },
          name: { type: "string" },
          description: { type: "string", nullable: true },
        },
      },
      Customer: {
        type: "object",
        properties: {
          id: { type: "string", example: "ALFKI" },
          name: { type: "string" },
          contact: { type: "string", nullable: true },
          phone: { type: "string", nullable: true },
          city: { type: "string", nullable: true },
          country: { type: "string", nullable: true },
        },
      },
      Supplier: {
        type: "object",
        properties: { id: { type: "integer" }, name: { type: "string" } },
      },
      Product: { type: "object", properties: { id: { type: "integer" }, ...productProperties } },
      CreateProduct: { type: "object", required: ["name", "price"], properties: productProperties },
      UpdateProduct: { type: "object", properties: productProperties },
    },
  },
};
