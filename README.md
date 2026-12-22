Backend de una empresa de comercio

### **Puesta en marcha**

Requisitos: Node.js 22.12 o posterior, Docker, Python 3 y el "ODBC Driver 18 for SQL Server".

1. Copiar `.env.example` como `.env` y elegir una contraseña en `DB_PASSWORD`.
2. Iniciar SQL Server y Redis: `docker compose up -d`
3. Cargar los datos de Northwind (una sola vez): `pip install -r requirements.txt` y `python load_sql_db.py`. **Atención:** el script borra la base `Northwind` si ya existe y la crea de nuevo.
4. Instalar dependencias y crear las tablas propias: `npm install` y `npm run db:migrate`
5. Iniciar la API: `npm run dev`

La API queda en `http://localhost:3000`; por ejemplo, `GET /api/v1/products`. La documentación y el inicio de sesión están en `http://localhost:3000/docs`. Para iniciar sesión hay que configurar Auth0: ver [AUTH0.md](AUTH0.md). El esquema de la base está en [MODELO_DE_DATOS.md](MODELO_DE_DATOS.md). El alcance y el stack, en [REQUERIMIENTOS.md](REQUERIMIENTOS.md), y el avance, en [PLAN.md](PLAN.md).

### **Pruebas**

Antes de subir cambios, con Docker en marcha (`docker compose up -d`):

    npm run check

Comprueba los tipos y ejecuta todas las pruebas; si termina sin errores, todo funciona. También por separado: `npm run typecheck` y `npm test`.

Las pruebas usan una base aparte, `Northwind_Test`, que se crea sola la primera vez, y no tocan los datos reales. No necesitan Auth0 ni conexión a internet: simulan sus tokens.

### **Funcionalidades lógicas implementadas en Productos**

1. **Listar productos:** obtener todos los productos registrados.
2. **Consultar producto:** buscar un producto por su identificador (`ProductID`).
3. **Registrar producto:** insertar un nuevo producto.
4. **Actualizar producto:** modificar los datos de un producto existente.
5. **Eliminar producto:** eliminar un producto por su identificador.
6. **Actualizar parcialmente:** permitir modificar solo los campos enviados sin modificar los demás.
7. **Verificar existencia:** comprobar si un producto existe antes de devolverlo o actualizarlo.
8. **Verificar eliminación:** determinar si se eliminó algún registro.

### **Funcionalidades pendientes**

- Buscar productos por nombre.
- Filtrar productos por categoría.
- Filtrar productos por proveedor.
- Filtrar productos por rango de precios.
- Consultar productos discontinuados.
- Consultar productos con bajo stock.
- Consultar productos por disponibilidad.
- Ordenar productos por precio, nombre o stock.
- Paginar resultados.