# Requerimientos: API de comercio Northwind

Estados: ✅ hecho · 🟡 parcial · ⬜ pendiente

## 1. Objetivo

API REST para el equipo de ventas de una empresa de comercio: consultar el catálogo, registrar pedidos y controlar el stock.

Es un proyecto de portafolio para un puesto backend. Cada tecnología debe resolver un problema concreto del proyecto y poder explicarse.

**Fuera de alcance:** interfaz web, pagos, facturación electrónica y acceso de clientes (rol `customer`).

## 2. Stack

| Capa | Tecnología | Por qué | Estado |
|---|---|---|---|
| Lenguaje | TypeScript 7 (modo `strict`), Node.js 22.12 o posterior | Detecta errores antes de ejecutar | ✅ |
| Framework | Express 5 | Sencillo y muy usado; propaga solo los errores de funciones `async` | ✅ |
| Base de datos | SQL Server 2022 | Transacciones y claves foráneas | ✅ |
| Acceso a datos | `mssql`, SQL parametrizado, sin ORM | Muestra dominio de SQL y control de transacciones | ✅ |
| Validación | Zod 4 | Valida la entrada y genera los tipos | ✅ |
| Autenticación | Auth0 (JWT RS256) | No se gestionan contraseñas | ✅ |
| Seguridad HTTP | Helmet, CORS, `express-rate-limit` | Protección básica | ✅ |
| Sesiones y caché | Redis | Retirar accesos al instante y aliviar la base | ✅ |
| Pruebas | Vitest y Supertest | Pruebas de reglas y de endpoints reales | ✅ |
| Documentación | OpenAPI con Swagger UI | API explorable desde el navegador, con inicio de sesión | ✅ |
| Entorno | Docker Compose | Todo se levanta con un comando | ✅ |
| Integración continua | GitHub Actions | Tipos y pruebas en cada cambio | ✅ |

**Arquitectura por capas:** ruta → validación → controlador → servicio → repositorio → SQL Server. La capa de servicio se añade con los pedidos, para sus reglas de negocio. Cada módulo vive en su carpeta (`src/products`, `src/users`, `src/orders`).

## 3. Roles

| Acción | Sin sesión | `sales` | `manager` | `admin` |
|---|---|---|---|---|
| Ver catálogo | Sí | Sí | Sí | Sí |
| Crear y editar productos | No | No | Sí | Sí |
| Borrar productos | No | No | No | Sí |
| Crear pedidos | No | A su nombre | A su nombre o de su equipo | A nombre de cualquiera |
| Ver, enviar y cancelar pedidos | No | Los suyos | Suyos y de su equipo | Todos |
| Ver clientes y transportistas | No | Sí | Sí | Sí |
| Ver métricas | No | No | No | Sí |
| Vincular usuarios y revocar accesos | No | No | No | Sí |

El "equipo" son los empleados que dependen de alguien, directa o indirectamente, según `Employees.ReportsTo`.

## 4. Requerimientos funcionales

### Productos

| Id | Requerimiento | Estado |
|---|---|---|
| RF-01 | Listar productos con paginación | ✅ |
| RF-02 | Buscar por nombre | ✅ |
| RF-03 | Consultar un producto por id | ✅ |
| RF-04 | Crear y editar productos, también parcialmente | ✅ |
| RF-05 | Borrar un producto; si tiene ventas, responder 409 | ✅ |
| RF-06 | Filtrar por categoría, proveedor, rango de precio, descatalogado y stock bajo | ✅ |
| RF-07 | Ordenar por nombre, precio o stock | ✅ |
| RF-23 | Editar un producto solo si no ha cambiado desde que se leyó, tampoco por una venta | ✅ |

Stock bajo: `UnitsInStock <= ReorderLevel` en un producto no descatalogado.

### Pedidos

| Id | Requerimiento | Estado |
|---|---|---|
| RF-08 | Crear un pedido con una o varias líneas | ✅ |
| RF-09 | Descontar el stock al crear el pedido, en la misma transacción | ✅ |
| RF-10 | Listar pedidos con paginación y filtros por cliente, estado y fechas | ✅ |
| RF-11 | Consultar un pedido con sus líneas y totales | ✅ |
| RF-12 | Marcar un pedido como enviado, indicando el transportista | ✅ |
| RF-13 | Cancelar un pedido no enviado y devolver su stock | ✅ |
| RF-21 | Repetir una creación (doble clic, reintento) con la misma `Idempotency-Key` no crea otro pedido ni otro producto | ✅ |

### Datos de apoyo

| Id | Requerimiento | Estado |
|---|---|---|
| RF-18 | Consultar y buscar clientes, con un rol asignado | ✅ |
| RF-19 | Listar categorías, proveedores y transportistas | ✅ |

### Informes

| Id | Requerimiento | Estado |
|---|---|---|
| RF-22 | Consultar las ventas por mes, con filtro de fechas | ✅ |

### Usuarios y accesos

| Id | Requerimiento | Estado |
|---|---|---|
| RF-14 | Iniciar sesión, validar el token y obtener rol y permisos | ✅ |
| RF-15 | Vincular un usuario de Auth0 con un empleado | ✅ |
| RF-17 | Consultar el usuario identificado y su empleado | ✅ |
| RF-20 | Cerrar sesión: el token usado deja de valer | ✅ |
| RF-16 | Revocar los tokens de un usuario al instante | ✅ |

## 5. Reglas de negocio de los pedidos

1. Un pedido tiene al menos una línea y un producto no se repite: la clave primaria de `Order Details` es (`OrderID`, `ProductID`).
2. La cantidad es un entero mayor que 0. El descuento va de 0 a 1.
3. **El precio lo pone la API**, copiándolo de `Products` al crear el pedido. Si la petición incluye un precio, se rechaza.
4. No se venden productos descatalogados.
5. **El stock nunca queda negativo**, ni siquiera con dos pedidos simultáneos. Si falta stock en una sola línea, no se guarda nada.
6. El empleado del pedido sale del usuario identificado. Solo `manager` y `admin` pueden indicar otro, dentro de lo que permite su rol.
7. El estado es *pendiente*, *enviado* o *cancelado*. Un pedido enviado o cancelado ya no cambia.
8. Total = suma de `UnitPrice * Quantity * (1 - Discount)`, más `Freight`.

## 6. Requerimientos no funcionales

| Id | Requerimiento | Estado |
|---|---|---|
| RNF-01 | Todas las consultas SQL son parametrizadas | ✅ |
| RNF-02 | Ningún secreto en el repositorio | ✅ |
| RNF-03 | La aplicación usa un usuario de base de datos con permisos mínimos, no `sa` | ✅ |
| RNF-04 | Los cambios de esquema se guardan como scripts SQL numerados | ✅ |
| RNF-05 | Todos los errores usan el mismo formato JSON (`error` y, si procede, `details`) y no exponen detalles internos | ✅ |
| RNF-06 | Pruebas automáticas de cada regla de la sección 5, sobre una base separada | ✅ |
| RNF-07 | Catálogo en caché y límite de peticiones compartido entre copias: 300 por IP, 100 por usuario y 20 pedidos nuevos por usuario cada 15 minutos. Si Redis no responde, la API se bloquea (503), salvo `/health` | ✅ |
| RNF-08 | API, SQL Server y Redis se levantan con `docker compose up` | ✅ |
| RNF-09 | La API está documentada con OpenAPI | ✅ |

## 7. Endpoints

Todas las rutas empiezan por `/api/v1`, salvo `/docs`.

| Método | Ruta | Acceso | Estado |
|---|---|---|---|
| GET | `/health` | Público | ✅ |
| GET | `/docs` | Público | ✅ |
| GET | `/products`, `/products/:id` | Público | ✅ |
| POST | `/products` | `create:products` | ✅ |
| PATCH | `/products/:id` | `update:products` | ✅ |
| DELETE | `/products/:id` | `delete:products` | ✅ |
| GET | `/me` | Con sesión | ✅ |
| POST | `/logout` | Con sesión | ✅ |
| GET | `/admin/metrics` | `read:metrics` | ✅ |
| GET | `/categories`, `/suppliers` | Público | ✅ |
| GET | `/customers` | `read:customers` | ✅ |
| GET | `/shippers` | `read:orders` | ✅ |
| POST | `/orders` | `create:orders` | ✅ |
| GET | `/orders`, `/orders/:id` | `read:orders` | ✅ |
| POST | `/orders/:id/ship` | `update:orders` | ✅ |
| POST | `/orders/:id/cancel` | `update:orders` | ✅ |
| PUT | `/admin/users/:id/employee` | `manage:users` | ✅ |
| POST | `/admin/users/:id/revoke` | `manage:users` | ✅ |

Códigos: 400 datos inválidos · 401 sin sesión válida · 403 sin permiso · 404 no existe o no es visible para el usuario · 409 conflicto (sin stock, ya enviado, con ventas) · 412 el producto cambió después de leerlo · 422 `Idempotency-Key` ya usada con otros datos · 428 falta `If-Match` · 429 demasiadas peticiones · 503 servicio no disponible.

## 8. Criterios de aceptación de los pedidos

- **Pedido correcto:** con 10 unidades en stock, un pedido de 3 responde 201 y deja 7.
- **Todo o nada:** si la segunda línea no tiene stock, responde 409 y no cambia ni el stock de la primera ni la tabla `Orders`.
- **Concurrencia:** con 1 unidad, dos pedidos simultáneos terminan en un 201 y un 409, con stock 0.
- **Precio histórico:** cambiar el precio de un producto no altera los pedidos anteriores.
- **Visibilidad:** un usuario `sales` recibe 404 al pedir un pedido de otro empleado.
- **Cancelación:** cancelar devuelve el stock una sola vez, aunque se repita la petición.
- **Idempotencia:** ocho envíos iguales y simultáneos con la misma `Idempotency-Key` crean un solo pedido y descuentan el stock una vez.
- **Edición simultánea:** si entra un pedido entre la lectura y la edición de un producto, la edición responde 412 y el descuento de stock se conserva.
- **Revocación:** un token revocado recibe 401 en la siguiente petición.

## 9. Cambios en la base de datos

Los scripts están en `db/migrations` y se aplican con `npm run db:setup`.

| Cambio | Motivo | Estado |
|---|---|---|
| Tabla `AppUsers` (`Auth0UserId` PK, `EmployeeID` FK único) | Saber qué empleado es cada usuario | ✅ |
| Columna `Orders.CancelledAt datetime2 NULL` | Northwind no tiene forma de indicar una cancelación | ✅ |
| Tabla `IdempotencyKeys` (usuario, operación y clave) | Reconocer una petición repetida | ✅ |
| Columna `Products.RowVersion rowversion` | Detectar que un producto cambió desde que se leyó | ✅ |
| Usuario de base de datos propio para la aplicación | Dejar de usar `sa` | ✅ |

Las vistas y procedimientos de ventas originales no conocen `CancelledAt`: contarían también los pedidos cancelados si se usaran para informes.

## 10. Plan

El orden de trabajo, por fases y módulos, está en [PLAN.md](PLAN.md).

## 11. Decisiones

| Decisión | Respuesta |
|---|---|
| ¿Se pueden cancelar pedidos? | **Confirmado.** Sí, si no se han enviado, con la columna `CancelledAt` |
| ¿Cuándo se descuenta el stock? | **Confirmado.** Al crear el pedido, no al enviarlo: evita vender lo que no hay |
| ¿Qué pasa con el límite de peticiones si Redis no responde? | **Confirmado.** Se bloquea: la API responde 503 en lugar de dejar pasar peticiones sin límite |
| ¿Qué hacemos con `/admin/metrics`? | **Confirmado.** Es el informe de ventas por mes: según la fecha del pedido, sin cancelados ni transporte |
