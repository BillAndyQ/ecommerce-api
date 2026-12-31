import { auth0Config } from "../config/auth0.js";
import { ORDER_STATUSES } from "../orders/order.schema.js";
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

const ifMatch = {
  name: "If-Match",
  in: "header",
  required: true,
  description: "El ETag que devolvió la API al leer el producto, con sus comillas. También es `version` en el cuerpo.",
  schema: { type: "string", example: '"00000000000007d1"' },
};
const productId = { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } };
const product = { type: "object", properties: { data: ref("Product") } };
const productResponse = (description: string) => ({
  ...response(description, product),
  headers: { ETag: { description: "Versión del producto, para If-Match al editarlo", schema: { type: "string" } } },
});

const orderId = { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } };
const order = { type: "object", properties: { data: ref("Order") } };
const named = (id: string) => ({
  type: "object",
  nullable: true,
  properties: { id: { type: id }, name: { type: "string" } },
});
const orderSummaryProperties = {
  id: { type: "integer" },
  status: { type: "string", enum: [...ORDER_STATUSES] },
  orderDate: { type: "string", format: "date-time", nullable: true },
  requiredDate: { type: "string", format: "date", nullable: true },
  shippedDate: { type: "string", format: "date-time", nullable: true },
  cancelledAt: { type: "string", format: "date-time", nullable: true },
  customer: named("string"),
  employee: named("integer"),
  shipper: named("integer"),
  total: { type: "number" },
};

const idempotencyKey = {
  name: "Idempotency-Key",
  in: "header",
  description:
    "Opcional. Un identificador único por cada creación. Si la petición se repite con la misma clave, devuelve lo ya creado en lugar de crearlo otra vez.",
  schema: { type: "string", minLength: 8, maxLength: 64 },
};
const keyReused = error("Esa Idempotency-Key ya se usó con otros datos");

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
  429: error("Demasiadas peticiones; Retry-After indica cuándo reintentar"),
  503: error("Redis o Auth0 no responden"),
};
const publicErrors = { 429: authErrors[429], 503: authErrors[503] };

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "API de comercio Northwind",
    version: "1.0.0",
    description:
      "Pulsa **Authorize** para iniciar sesión con Auth0. El catálogo es público; el resto depende del rol. Límites cada 15 minutos: 300 peticiones por IP, 100 por usuario y 20 pedidos nuevos por usuario.",
  },
  servers: [{ url: "/api/v1" }],
  tags: [{ name: "Sesión" }, { name: "Usuarios" }, { name: "Productos" }, { name: "Clientes" }, { name: "Pedidos" }, { name: "Informes" }],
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
          ...publicErrors,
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
          ...publicErrors,
        },
      },
    },
    "/admin/metrics": {
      get: {
        tags: ["Informes"],
        summary: "Ventas por mes (admin)",
        description:
          "Cuenta desde la fecha del pedido, en UTC, y no incluye los cancelados ni el transporte. Un mes sin ventas no aparece.",
        security: secured,
        parameters: [
          { name: "from", in: "query", description: "Desde, incluido", schema: { type: "string", format: "date" } },
          { name: "to", in: "query", description: "Hasta, incluido", schema: { type: "string", format: "date" } },
        ],
        responses: {
          200: response("Una fila por mes", {
            type: "object",
            properties: {
              data: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    month: { type: "string", example: "1998-01" },
                    orders: { type: "integer" },
                    total: { type: "number" },
                  },
                },
              },
            },
          }),
          400: error("Fechas inválidas"),
          ...authErrors,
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
          ...publicErrors,
          200: response("Página de productos", page("Product")),
          400: error("Parámetros inválidos"),
        },
      },
      post: {
        tags: ["Productos"],
        summary: "Crear un producto (manager, admin)",
        security: secured,
        parameters: [idempotencyKey],
        requestBody: { required: true, ...json(ref("CreateProduct")) },
        responses: {
          201: productResponse("Producto creado"),
          400: error("Datos inválidos"),
          ...authErrors,
          422: keyReused,
        },
      },
    },
    "/categories": {
      get: {
        tags: ["Productos"],
        summary: "Listar categorías",
        responses: {
          ...publicErrors,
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
          ...publicErrors,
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
    "/orders": {
      get: {
        tags: ["Pedidos"],
        summary: "Listar los pedidos que permite tu rol",
        description: "sales ve los suyos; manager, los suyos y los de su equipo; admin, todos.",
        security: secured,
        parameters: [
          ...pageParameters,
          { name: "customerId", in: "query", schema: { type: "string", example: "ALFKI" } },
          { name: "status", in: "query", schema: { type: "string", enum: [...ORDER_STATUSES] } },
          { name: "from", in: "query", description: "Fecha del pedido, desde", schema: { type: "string", format: "date" } },
          { name: "to", in: "query", description: "Fecha del pedido, hasta (incluida)", schema: { type: "string", format: "date" } },
        ],
        responses: {
          200: response("Página de pedidos", page("OrderSummary")),
          400: error("Parámetros inválidos"),
          ...authErrors,
        },
      },
      post: {
        tags: ["Pedidos"],
        summary: "Crear un pedido y descontar el stock",
        description: "El precio lo pone la API. Si falta stock en una línea, no se guarda nada.",
        security: secured,
        parameters: [idempotencyKey],
        requestBody: { required: true, ...json(ref("NewOrder")) },
        responses: {
          201: response("Pedido creado", order),
          400: error("Datos inválidos, o el cliente, el empleado o un producto no existen"),
          ...authErrors,
          409: error("Sin stock suficiente o producto descatalogado"),
          422: keyReused,
        },
      },
    },
    "/orders/{id}": {
      get: {
        tags: ["Pedidos"],
        summary: "Consultar un pedido con sus líneas y totales",
        security: secured,
        parameters: [orderId],
        responses: {
          200: response("Pedido", order),
          ...authErrors,
          404: error("No existe, o tu rol no permite verlo"),
        },
      },
    },
    "/orders/{id}/ship": {
      post: {
        tags: ["Pedidos"],
        summary: "Marcar un pedido pendiente como enviado",
        security: secured,
        parameters: [orderId],
        requestBody: {
          required: true,
          ...json({
            type: "object",
            required: ["shipperId"],
            properties: { shipperId: { type: "integer", example: 1 } },
          }),
        },
        responses: {
          200: response("Pedido enviado", order),
          400: error("Datos inválidos o transportista inexistente"),
          ...authErrors,
          404: error("No existe, o tu rol no permite verlo"),
          409: error("El pedido ya se ha enviado o está cancelado"),
        },
      },
    },
    "/orders/{id}/cancel": {
      post: {
        tags: ["Pedidos"],
        summary: "Cancelar un pedido pendiente y devolver su stock",
        security: secured,
        parameters: [orderId],
        responses: {
          200: response("Pedido cancelado", order),
          ...authErrors,
          404: error("No existe, o tu rol no permite verlo"),
          409: error("El pedido ya se ha enviado o ya estaba cancelado"),
        },
      },
    },
    "/products/{id}": {
      get: {
        tags: ["Productos"],
        summary: "Consultar un producto",
        parameters: [productId],
        responses: { ...publicErrors, 200: productResponse("Producto"), 404: error("No existe") },
      },
      patch: {
        tags: ["Productos"],
        summary: "Editar un producto (manager, admin)",
        description: "Solo guarda si nadie lo cambió, ni lo vendió, desde que lo leíste.",
        security: secured,
        parameters: [productId, ifMatch],
        requestBody: { required: true, ...json(ref("UpdateProduct")) },
        responses: {
          200: productResponse("Producto actualizado"),
          400: error("Datos o If-Match inválidos"),
          ...authErrors,
          404: error("No existe"),
          412: error("El producto cambió después de leerlo: vuelve a consultarlo"),
          428: error("Falta If-Match"),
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
      NewOrder: {
        type: "object",
        required: ["customerId", "lines"],
        properties: {
          customerId: { type: "string", example: "ALFKI" },
          employeeId: { type: "integer", description: "Por defecto, tu propio empleado", example: 2 },
          requiredDate: { type: "string", format: "date", example: "2030-12-31" },
          freight: { type: "number", minimum: 0, default: 0 },
          lines: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              required: ["productId", "quantity"],
              properties: {
                productId: { type: "integer", example: 1 },
                quantity: { type: "integer", minimum: 1, example: 2 },
                discount: { type: "number", minimum: 0, maximum: 1, default: 0, example: 0.1 },
              },
            },
          },
        },
      },
      OrderSummary: { type: "object", properties: orderSummaryProperties },
      Order: {
        type: "object",
        properties: {
          ...orderSummaryProperties,
          shipTo: {
            type: "object",
            properties: Object.fromEntries(
              ["name", "address", "city", "region", "postalCode", "country"].map((field) => [
                field,
                { type: "string", nullable: true },
              ])
            ),
          },
          lines: {
            type: "array",
            items: {
              type: "object",
              properties: {
                productId: { type: "integer" },
                name: { type: "string" },
                unitPrice: { type: "number" },
                quantity: { type: "integer" },
                discount: { type: "number" },
                total: { type: "number" },
              },
            },
          },
          subtotal: { type: "number" },
          freight: { type: "number" },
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
      Product: {
        type: "object",
        properties: { id: { type: "integer" }, ...productProperties, version: { type: "string", example: "00000000000007d1" } },
      },
      CreateProduct: { type: "object", required: ["name", "price"], properties: productProperties },
      UpdateProduct: { type: "object", properties: productProperties },
    },
  },
};
