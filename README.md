Backend de una empresa de comercio

### **Puesta en marcha**

Requisitos: Node.js 22.12 o posterior, Docker, Python 3 y el "ODBC Driver 18 for SQL Server".

1. Copiar `.env.example` como `.env` y elegir dos contraseñas: `DB_PASSWORD` (usuario de la API) y `DB_ADMIN_PASSWORD` (administrador).
2. Iniciar SQL Server y Redis: `docker compose up -d`
3. Cargar los datos de Northwind (una sola vez): `pip install -r requirements.txt` y `python load_sql_db.py`. **Atención:** el script borra la base `Northwind` si ya existe y la crea de nuevo.
4. Instalar dependencias y crear las tablas propias y el usuario de la API: `npm install` y `npm run db:migrate`
5. Iniciar la API: `npm run dev`

La API queda en `http://localhost:3000`; por ejemplo, `GET /api/v1/products`. La documentación y el inicio de sesión están en `http://localhost:3000/docs`. Para iniciar sesión hay que configurar Auth0: ver [AUTH0.md](AUTH0.md). El esquema de la base está en [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md). El alcance y el stack, en [REQUERIMIENTOS.md](REQUERIMIENTOS.md), y el avance, en [PLAN.md](PLAN.md).

### **Pruebas**

Antes de subir cambios, con Docker en marcha (`docker compose up -d`):

    npm run check

Comprueba los tipos y ejecuta todas las pruebas; si termina sin errores, todo funciona. También por separado: `npm run typecheck` y `npm test`.

Las pruebas usan una base aparte, `Northwind_Test`, que se crea sola la primera vez, y no tocan los datos reales. No necesitan Auth0 ni conexión a internet: simulan sus tokens.

### **Funcionalidades**

- **Acceso:** iniciar y cerrar sesión con Auth0, permisos por rol y revocación de accesos.
- **Catálogo:** consultar, crear, editar y borrar productos; buscar por nombre; filtrar por categoría, proveedor, precio, descatalogados y stock bajo; ordenar y paginar.
- **Pedidos:** crear descontando el stock en una transacción, consultar según el rol, enviar y cancelar devolviendo el stock.
- **Clientes y transportistas:** consulta y búsqueda.
- **Caché:** el catálogo se guarda en Redis y se actualiza al cambiar un producto o su stock. La cabecera `X-Cache` indica `HIT` o `MISS`.
- **Límite de peticiones:** compartido en Redis, por IP y por usuario. Si Redis no responde, la API devuelve 503, salvo `/api/v1/health`.

Ejemplo, bebidas de hasta 20, de más cara a más barata:

    GET /api/v1/products?categoryId=1&maxPrice=20&sort=price&order=desc

Lo pendiente está en [PLAN.md](PLAN.md).
