# API de e-commerce (Northwind)

[![CI](https://github.com/BillAndyQ/ecommerce-api/actions/workflows/ci.yml/badge.svg)](https://github.com/BillAndyQ/ecommerce-api/actions/workflows/ci.yml)

API REST para el equipo de ventas de una empresa: consultar el catálogo, registrar pedidos y controlar el stock. Node.js, TypeScript y Express sobre SQL Server, con Auth0 para el acceso y Redis para sesiones, caché y límites.

## Qué resuelve

- **Pedidos sin vender de más.** El stock se descuenta en la misma transacción que crea el pedido, también con pedidos simultáneos.
- **Un doble clic no crea dos pedidos.** Con la cabecera `Idempotency-Key`, repetir la petición devuelve el pedido ya creado.
- **Nadie pisa el cambio de otro.** Editar un producto exige la versión que se leyó (`ETag` e `If-Match`): si mientras tanto se vendió o lo cambió otra persona, la API responde 412.
- **Cada uno ve lo suyo.** Un vendedor ve sus pedidos; un manager, también los de su equipo; un administrador, todos.
- **Accesos que se retiran al instante.** Cerrar sesión o revocar a un usuario anula sus tokens aunque no hayan caducado.
- **Ventas por mes.** Un informe para el administrador, sin contar los pedidos cancelados.
- **Catálogo rápido.** Búsqueda, filtros, orden y paginación en SQL, con caché que se actualiza al cambiar un producto o su stock.

## Puesta en marcha

Solo hace falta Docker.

1. Copia `.env.example` como `.env` y elige dos contraseñas: `DB_PASSWORD` (usuario de la API) y `DB_ADMIN_PASSWORD` (administrador de SQL Server).
2. Arranca todo:

       docker compose up -d

La primera vez tarda algo más: crea la base, carga los datos de Northwind y aplica las migraciones. Si la base ya existe, conserva sus datos.

3. Abre <http://localhost:3000/docs>, la documentación interactiva.

El catálogo funciona sin más. Para iniciar sesión y usar los pedidos hay que configurar Auth0, que es gratis: ver [AUTH0.md](AUTH0.md).

Ejemplo, bebidas de hasta 20, de más cara a más barata:

    curl "http://localhost:3000/api/v1/products?categoryId=1&maxPrice=20&sort=price&order=desc"

## Arquitectura

```mermaid
flowchart LR
    Cliente -->|inicia sesión| Auth0
    Cliente -->|token JWT| API["API (Express)"]
    API -->|claves públicas| Auth0
    API -->|"sesiones revocadas, caché, límites"| Redis
    API -->|usuario con permisos mínimos| SQL[("SQL Server")]
    Setup[db-setup] -->|"datos y migraciones, al arrancar"| SQL
```

Cada petición pasa por: límite de peticiones → token y sesión → permiso → validación → controlador → servicio → repositorio. La capa de servicio solo existe donde hay reglas de negocio, en los pedidos; recibe sus dependencias (`order.module.ts` las conecta), así que sus reglas también se prueban sin base de datos.

| Carpeta | Contenido |
|---|---|
| `src/orders`, `src/products`, `src/customers`, `src/catalog`, `src/users`, `src/reports` | Un módulo por área |
| `src/middlewares` | Autenticación, permisos, validación, límites y errores |
| `src/cache`, `src/db` | Caché, conexiones, transacciones y preparación de la base |
| `db/migrations` | Cambios de esquema, numerados |
| `tests` | Pruebas de la API completa contra SQL Server y Redis reales; en `tests/unit`, reglas de los pedidos con dobles |

## Decisiones

| Decisión | Por qué | Qué cuesta |
|---|---|---|
| Comprobar y restar stock en un solo `UPDATE ... WHERE UnitsInStock >= @quantity` | Entre comprobar y restar no puede colarse otro pedido | La regla vive en el SQL |
| Descontar los productos siempre en el mismo orden | Dos pedidos no pueden quedarse esperándose el uno al otro | Ordenar las líneas |
| Concurrencia optimista al editar productos, con `rowversion` | Un manager puede tardar minutos en editar; bloquear el producto impediría venderlo | El cliente debe enviar `If-Match` y volver a leer si recibe un 412 |
| La clave de idempotencia se guarda en la transacción del pedido, no en Redis | O se guardan los dos o ninguno; si el pedido falla, se puede reintentar con la misma clave | Una fila más por pedido |
| SQL parametrizado, sin ORM | Control de las consultas y las transacciones | Más código en los repositorios |
| Auth0 con RS256 | La API verifica tokens sin guardar contraseñas ni claves secretas | Depende de un servicio externo |
| Permisos en el código, a partir del rol del token | Se revisan y prueban como el resto del código | Cambiarlos exige desplegar |
| Caché con número de versión | Invalidar es subir un número; una lectura lenta no deja datos viejos | Las claves antiguas ocupan hasta 60 s |
| Si Redis cae, la API responde 503 | Sin Redis no se sabe qué sesiones están revocadas ni se pueden limitar las peticiones | Menos disponibilidad; en producción, Redis replicado |
| Pedido ajeno: 404, no 403 | No revela que el pedido existe | Menos detalle para depurar |
| La API usa un usuario propio, no `sa` | Un fallo en la API no permite borrar pedidos ni cambiar tablas | Un permiso nuevo exige una migración |

## Desarrollo y pruebas

Requiere Node.js 22.12 o posterior.

    npm install
    npm run services     # solo SQL Server y Redis
    npm run db:setup     # crea la base si falta y aplica migraciones
    npm run dev          # API en http://localhost:3000

Si arrancaste todo con Docker, para antes su API con `docker compose stop api`: usan el mismo puerto.

Antes de subir cambios:

    npm run check

Comprueba los tipos y ejecuta todas las pruebas, incluidas las de concurrencia, permisos y caída de Redis. Usan una base aparte, `Northwind_Test`, y simulan los tokens de Auth0: no tocan los datos reales ni necesitan configurarlo. GitHub Actions hace lo mismo en cada cambio y además arranca el proyecto completo.

Para probar solo las reglas de los pedidos, en un segundo y sin SQL Server ni Redis: `npm run test:unit`.

## Más información

- [REQUERIMIENTOS.md](REQUERIMIENTOS.md): alcance, reglas de negocio y endpoints
- [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md): esquema de la base
- [PLAN.md](PLAN.md): cómo se construyó, por fases
