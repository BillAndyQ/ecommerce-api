# Plan de trabajo por fases

Qué se construye está en [REQUERIMIENTOS.md](REQUERIMIENTOS.md); aquí, en qué orden.

- **Cada fase es un módulo** y no se empieza la siguiente sin cerrar la anterior.
- **Dentro de cada fase se avanza por cortes verticales:** cada corte deja una función utilizable, de la base de datos a Swagger.
- Estados: ✅ hecho · 🟡 en curso · ⬜ pendiente. Tamaño: S pequeño, M medio, L grande.

## Vista general

| Fase | Módulo | Resultado al terminar | Depende de | Estado |
|---|---|---|---|---|
| 1 | Acceso | Iniciar y cerrar sesión, saber quién eres y retirar accesos | – | ✅ |
| 2 | Catálogo | Productos con búsqueda, filtros y orden eficientes | 1 | ✅ |
| 3 | Pedidos | Ciclo completo: crear, consultar, enviar y cancelar | 1 y 2 | ✅ |
| 4 | Rendimiento | Catálogo en caché y límite de peticiones compartido | 1, 2 y 3 | ✅ |
| 5 | Entrega | Cualquiera lo clona, lo levanta y lo revisa | Todas | ✅ |

## Fase 1: Acceso (`src/users`)

| Corte | Contenido | Requerimientos | Tamaño | Estado |
|---|---|---|---|---|
| 1.1 | Iniciar sesión con Auth0, roles y permisos | RF-14 | L | ✅ |
| 1.2 | Consultar mi usuario y vincularlo con un empleado | RF-15, RF-17 | M | ✅ |
| 1.3 | Cerrar sesión: el token deja de valer | RF-20 | S | ✅ |
| 1.4 | Revocar todos los tokens de un usuario, con Redis | RF-16, RNF-07 | M | ✅ |
| 1.5 | Primer commit del proyecto | RNF-02 | S | ✅ |

**Se demuestra:** OAuth 2.0 con PKCE, validación y revocación de JWT, autorización por permisos, qué hacer cuando un servicio falla.

## Fase 2: Catálogo (`src/products`, `src/catalog`)

| Corte | Contenido | Requerimientos | Tamaño | Estado |
|---|---|---|---|---|
| 2.0 | Consultar, crear, editar y borrar productos | RF-03, RF-04, RF-05 | M | ✅ |
| 2.1 | Prefijo único `/api/v1` y formato de error común | RNF-05 | S | ✅ |
| 2.2 | Paginar y buscar en SQL, no en memoria | RF-01, RF-02 | M | ✅ |
| 2.3 | Filtrar y ordenar, sin abrir la puerta a inyección SQL en el `ORDER BY` | RF-06, RF-07 | M | ✅ |
| 2.4 | Listas de categorías y proveedores, para usarlas en los filtros | RF-19 | S | ✅ |

**Se demuestra:** SQL dinámico seguro, paginación, diseño de una API REST.

## Fase 3: Pedidos (`src/orders`, `src/customers`)

| Corte | Contenido | Requerimientos | Tamaño | Estado |
|---|---|---|---|---|
| 3.1 | Consultar clientes y transportistas | RF-18, RF-19 | S | ✅ |
| 3.2 | Crear un pedido descontando stock, en una transacción | RF-08, RF-09 | L | ✅ |
| 3.3 | Consultar un pedido y listar los que permite cada rol | RF-10, RF-11 | M | ✅ |
| 3.4 | Marcar un pedido como enviado | RF-12 | S | ✅ |
| 3.5 | Cancelar un pedido y devolver el stock | RF-13 | M | ✅ |

**Se demuestra:** transacciones, concurrencia, reglas de negocio, consultas jerárquicas (equipo de cada manager).

## Fase 4: Rendimiento (`src/cache`)

Redis ya está en el proyecto desde la fase 1; aquí se aprovecha para más cosas.

| Corte | Contenido | Requerimientos | Tamaño | Estado |
|---|---|---|---|---|
| 4.1 | Catálogo en caché, invalidado al cambiar un producto o su stock | RNF-07 | M | ✅ |
| 4.2 | Límite de peticiones compartido entre varias copias de la API | RNF-07 | S | ✅ |

**Se demuestra:** invalidación de caché y funcionamiento con varias copias.

## Fase 5: Entrega

| Corte | Contenido | Requerimientos | Tamaño | Estado |
|---|---|---|---|---|
| 5.1 | Usuario de base de datos con permisos mínimos, en lugar de `sa` | RNF-03 | S | ✅ |
| 5.2 | API, SQL Server y Redis con `docker compose up` | RNF-08 | M | ✅ |
| 5.3 | GitHub Actions: tipos y pruebas en cada cambio | RNF-06 | M | ✅ |
| 5.4 | README final: diagrama, decisiones y cómo probarlo | RNF-09 | S | ✅ |
| 5.5 | Idempotencia al crear pedidos y productos | RF-21 | M | ✅ |
| 5.6 | Informe de ventas por mes | RF-22 | S | ✅ |
| 5.7 | Edición de productos con concurrencia optimista | RF-23 | S | ✅ |

**Se demuestra:** seguridad, contenedores, integración continua y comunicación técnica.

## Requisitos que se cumplen en todas las fases

SQL parametrizado (RNF-01), sin secretos en el repositorio (RNF-02), cambios de esquema como migraciones (RNF-04), pruebas de cada regla (RNF-06) y Swagger al día (RNF-09).

## Cómo se trabaja cada corte

1. Repasar el requerimiento y aclarar dudas.
2. Migración, si cambia la base de datos.
3. Repositorio, lógica, validación y ruta.
4. Swagger.
5. Pruebas: caso correcto, errores y permisos. Deben fallar si se quita lo que comprueban.
6. Probarlo a mano en `/docs`.
7. Actualizar el estado y hacer un commit.

**Un corte está terminado** cuando pasa `npm run check` (tipos y pruebas), aparece en Swagger y puedes explicar cómo funciona.

**Una fase está terminada** cuando lo están todos sus cortes.

**Antes de subir el proyecto**, ejecutar siempre `npm run check`. Si algo falla, no se sube.
