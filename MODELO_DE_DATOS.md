# Modelo de datos: Northwind

Análisis hecho sobre la base de datos en ejecución (contenedor `sqlserver`), con consultas de solo lectura, el 2026-12-22.

> El análisis describe la base Northwind original. La aplicación añade después `AppUsers` (vínculo entre usuario de Auth0 y empleado), `IdempotencyKeys` (peticiones ya atendidas), `SchemaMigrations` (control de migraciones) y las columnas `Orders.CancelledAt` (pedidos cancelados) y `Products.RowVersion` (versión del producto); ver `db/migrations`.

## 1. Resumen

Northwind es la base de datos de una empresa de comercio: **clientes** hacen **pedidos** de **productos**, que gestionan **empleados** y entregan **transportistas**. Es un modelo transaccional (OLTP) normalizado, con `Orders` y `Order Details` en el centro.

| Dato | Valor |
|---|---|
| Motor | SQL Server 2022 (16.0.4335.5), Developer Edition, en Linux |
| Base de datos / esquema | `Northwind` / `dbo` |
| Intercalación | `SQL_Latin1_General_CP1_CI_AS` (no distingue mayúsculas, sí acentos) |
| Nivel de compatibilidad | 160 |
| Modelo de recuperación | FULL |
| Objetos | 13 tablas, 16 vistas, 7 procedimientos; sin triggers ni funciones |
| Relaciones | 13 claves foráneas |
| Periodo de los pedidos | 1996-07-04 a 1998-05-06 |

## 2. Diagrama entidad-relación

Solo se muestran las claves y los campos principales; el detalle completo está en la sección 5.

```mermaid
erDiagram
    Customers |o--o{ Orders : "realiza"
    Employees |o--o{ Orders : "gestiona"
    Shippers |o--o{ Orders : "transporta"
    Orders ||--o{ Order_Details : "contiene"
    Products ||--o{ Order_Details : "se vende en"
    Categories |o--o{ Products : "clasifica"
    Suppliers |o--o{ Products : "suministra"
    Employees |o--o{ Employees : "supervisa"
    Employees ||--o{ EmployeeTerritories : "cubre"
    Territories ||--o{ EmployeeTerritories : "se asigna en"
    Region ||--o{ Territories : "agrupa"
    Customers ||--o{ CustomerCustomerDemo : "tiene"
    CustomerDemographics ||--o{ CustomerCustomerDemo : "describe"

    Customers {
        nchar CustomerID PK
        nvarchar CompanyName
    }
    Orders {
        int OrderID PK
        nchar CustomerID FK
        int EmployeeID FK
        int ShipVia FK
        datetime OrderDate
        datetime ShippedDate
        money Freight
    }
    Order_Details {
        int OrderID PK, FK
        int ProductID PK, FK
        money UnitPrice
        smallint Quantity
        real Discount
    }
    Products {
        int ProductID PK
        nvarchar ProductName
        int SupplierID FK
        int CategoryID FK
        money UnitPrice
        smallint UnitsInStock
        bit Discontinued
    }
    Categories {
        int CategoryID PK
        nvarchar CategoryName
    }
    Suppliers {
        int SupplierID PK
        nvarchar CompanyName
    }
    Shippers {
        int ShipperID PK
        nvarchar CompanyName
    }
    Employees {
        int EmployeeID PK
        nvarchar LastName
        nvarchar FirstName
        int ReportsTo FK
    }
    EmployeeTerritories {
        int EmployeeID PK, FK
        nvarchar TerritoryID PK, FK
    }
    Territories {
        nvarchar TerritoryID PK
        nchar TerritoryDescription
        int RegionID FK
    }
    Region {
        int RegionID PK
        nchar RegionDescription
    }
    CustomerCustomerDemo {
        nchar CustomerID PK, FK
        nchar CustomerTypeID PK, FK
    }
    CustomerDemographics {
        nchar CustomerTypeID PK
        nvarchar CustomerDesc
    }
```

`Order_Details` es la tabla `[Order Details]`: el nombre real lleva un espacio y en SQL necesita corchetes.

## 3. Tablas por área

| Área | Tabla | Filas | Qué guarda |
|---|---|---:|---|
| Ventas | `Orders` | 830 | Cabecera del pedido: cliente, empleado, fechas, envío |
| Ventas | `Order Details` | 2155 | Líneas del pedido: producto, precio, cantidad, descuento |
| Ventas | `Customers` | 91 | Empresas cliente |
| Ventas | `Shippers` | 3 | Transportistas |
| Catálogo | `Products` | 77 | Productos, precio actual y stock |
| Catálogo | `Categories` | 8 | Categorías de producto |
| Catálogo | `Suppliers` | 29 | Proveedores |
| Personal | `Employees` | 9 | Empleados y su jerarquía |
| Personal | `EmployeeTerritories` | 49 | Territorios asignados a cada empleado |
| Personal | `Territories` | 53 | Territorios de venta |
| Personal | `Region` | 4 | Regiones |
| Segmentación | `CustomerDemographics` | 0 | Tipos de cliente (sin uso) |
| Segmentación | `CustomerCustomerDemo` | 0 | Tipos asignados a cada cliente (sin uso) |

## 4. Relaciones y reglas

### Claves foráneas

Todas usan `NO ACTION` al borrar y al actualizar: **no se puede borrar un registro que tenga hijos**.

| Tabla hija | Columna | Tabla padre | Obligatoria | Verificada |
|---|---|---|---|---|
| `CustomerCustomerDemo` | `CustomerTypeID` | `CustomerDemographics.CustomerTypeID` | Sí | Sí |
| `CustomerCustomerDemo` | `CustomerID` | `Customers.CustomerID` | Sí | Sí |
| `Employees` | `ReportsTo` | `Employees.EmployeeID` | No | No |
| `EmployeeTerritories` | `EmployeeID` | `Employees.EmployeeID` | Sí | Sí |
| `EmployeeTerritories` | `TerritoryID` | `Territories.TerritoryID` | Sí | Sí |
| `Order Details` | `OrderID` | `Orders.OrderID` | Sí | No |
| `Order Details` | `ProductID` | `Products.ProductID` | Sí | No |
| `Orders` | `CustomerID` | `Customers.CustomerID` | No | No |
| `Orders` | `EmployeeID` | `Employees.EmployeeID` | No | No |
| `Orders` | `ShipVia` | `Shippers.ShipperID` | No | No |
| `Products` | `CategoryID` | `Categories.CategoryID` | No | No |
| `Products` | `SupplierID` | `Suppliers.SupplierID` | No | No |
| `Territories` | `RegionID` | `Region.RegionID` | Sí | Sí |

"Obligatoria: Sí" significa que la clave foránea no admite `NULL`. La columna "Verificada" se explica en la sección 8.

### Cómo leer el modelo

- **Pedido y producto (N:M).** `Order Details` los une, con clave primaria compuesta (`OrderID`, `ProductID`). Un producto solo puede aparecer una vez por pedido.
- **Precio histórico.** `Order Details.UnitPrice` guarda el precio de la venta y `Products.UnitPrice` el actual. Difieren en 658 de las 2155 líneas, así que las ventas se calculan siempre con el precio de `Order Details`.
- **Importe de una línea:** `UnitPrice * Quantity * (1 - Discount)`. `Discount` es una fracción de 0 a 1. El total no se almacena; lo calcula la vista `Order Subtotals`, sin incluir `Freight`.
- **Dirección de envío.** Los campos `Ship*` de `Orders` son propios del pedido y no dependen de la dirección actual del cliente.
- **Jerarquía de empleados.** `ReportsTo` apunta a la misma tabla. Hay un único empleado sin superior.
- **Empleado y territorio (N:M).** El modelo permite varios empleados por territorio, pero hoy ninguno tiene más de uno.
- **Pedido pendiente.** No hay columna de estado; `ShippedDate IS NULL` indica que no se ha enviado (21 pedidos).

### Restricciones CHECK

| Tabla | Restricción | Condición |
|---|---|---|
| `Employees` | `CK_Birthdate` | `([BirthDate]<getdate())` |
| `Order Details` | `CK_Discount` | `([Discount]>=(0) AND [Discount]<=(1))` |
| `Order Details` | `CK_Quantity` | `([Quantity]>(0))` |
| `Order Details` | `CK_UnitPrice` | `([UnitPrice]>=(0))` |
| `Products` | `CK_Products_UnitPrice` | `([UnitPrice]>=(0))` |
| `Products` | `CK_ReorderLevel` | `([ReorderLevel]>=(0))` |
| `Products` | `CK_UnitsInStock` | `([UnitsInStock]>=(0))` |
| `Products` | `CK_UnitsOnOrder` | `([UnitsOnOrder]>=(0))` |

## 5. Diccionario de datos

PK = clave primaria, FK = clave foránea. "Identity" es un valor autonumérico que no se envía al insertar.

### Categories

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `CategoryID` | `int` | No | Identity | PK |
| `CategoryName` | `nvarchar(15)` | No |  |  |
| `Description` | `nvarchar(max)` | Sí |  |  |
| `Picture` | `image` | Sí |  |  |

### CustomerCustomerDemo

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `CustomerID` | `nchar(5)` | No |  | PK, FK a `Customers` |
| `CustomerTypeID` | `nchar(10)` | No |  | PK, FK a `CustomerDemographics` |

### CustomerDemographics

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `CustomerTypeID` | `nchar(10)` | No |  | PK |
| `CustomerDesc` | `nvarchar(max)` | Sí |  |  |

### Customers

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `CustomerID` | `nchar(5)` | No |  | PK |
| `CompanyName` | `nvarchar(40)` | No |  |  |
| `ContactName` | `nvarchar(30)` | Sí |  |  |
| `ContactTitle` | `nvarchar(30)` | Sí |  |  |
| `Address` | `nvarchar(60)` | Sí |  |  |
| `City` | `nvarchar(15)` | Sí |  |  |
| `Region` | `nvarchar(15)` | Sí |  |  |
| `PostalCode` | `nvarchar(10)` | Sí |  |  |
| `Country` | `nvarchar(15)` | Sí |  |  |
| `Phone` | `nvarchar(24)` | Sí |  |  |
| `Fax` | `nvarchar(24)` | Sí |  |  |

### Employees

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `EmployeeID` | `int` | No | Identity | PK |
| `LastName` | `nvarchar(20)` | No |  |  |
| `FirstName` | `nvarchar(10)` | No |  |  |
| `Title` | `nvarchar(30)` | Sí |  |  |
| `TitleOfCourtesy` | `nvarchar(25)` | Sí |  |  |
| `BirthDate` | `datetime` | Sí |  |  |
| `HireDate` | `datetime` | Sí |  |  |
| `Address` | `nvarchar(60)` | Sí |  |  |
| `City` | `nvarchar(15)` | Sí |  |  |
| `Region` | `nvarchar(15)` | Sí |  |  |
| `PostalCode` | `nvarchar(10)` | Sí |  |  |
| `Country` | `nvarchar(15)` | Sí |  |  |
| `HomePhone` | `nvarchar(24)` | Sí |  |  |
| `Extension` | `nvarchar(4)` | Sí |  |  |
| `Photo` | `image` | Sí |  |  |
| `Notes` | `nvarchar(max)` | Sí |  |  |
| `ReportsTo` | `int` | Sí |  | FK a `Employees` |
| `PhotoPath` | `nvarchar(255)` | Sí |  |  |

### EmployeeTerritories

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `EmployeeID` | `int` | No |  | PK, FK a `Employees` |
| `TerritoryID` | `nvarchar(20)` | No |  | PK, FK a `Territories` |

### Order Details

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `OrderID` | `int` | No |  | PK, FK a `Orders` |
| `ProductID` | `int` | No |  | PK, FK a `Products` |
| `UnitPrice` | `money` | No | `0` |  |
| `Quantity` | `smallint` | No | `1` |  |
| `Discount` | `real` | No | `0` |  |

### Orders

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `OrderID` | `int` | No | Identity | PK |
| `CustomerID` | `nchar(5)` | Sí |  | FK a `Customers` |
| `EmployeeID` | `int` | Sí |  | FK a `Employees` |
| `OrderDate` | `datetime` | Sí |  |  |
| `RequiredDate` | `datetime` | Sí |  |  |
| `ShippedDate` | `datetime` | Sí |  |  |
| `ShipVia` | `int` | Sí |  | FK a `Shippers` |
| `Freight` | `money` | Sí | `0` |  |
| `ShipName` | `nvarchar(40)` | Sí |  |  |
| `ShipAddress` | `nvarchar(60)` | Sí |  |  |
| `ShipCity` | `nvarchar(15)` | Sí |  |  |
| `ShipRegion` | `nvarchar(15)` | Sí |  |  |
| `ShipPostalCode` | `nvarchar(10)` | Sí |  |  |
| `ShipCountry` | `nvarchar(15)` | Sí |  |  |

### Products

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `ProductID` | `int` | No | Identity | PK |
| `ProductName` | `nvarchar(40)` | No |  |  |
| `SupplierID` | `int` | Sí |  | FK a `Suppliers` |
| `CategoryID` | `int` | Sí |  | FK a `Categories` |
| `QuantityPerUnit` | `nvarchar(20)` | Sí |  |  |
| `UnitPrice` | `money` | Sí | `0` |  |
| `UnitsInStock` | `smallint` | Sí | `0` |  |
| `UnitsOnOrder` | `smallint` | Sí | `0` |  |
| `ReorderLevel` | `smallint` | Sí | `0` |  |
| `Discontinued` | `bit` | No | `0` |  |

### Region

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `RegionID` | `int` | No |  | PK |
| `RegionDescription` | `nchar(50)` | No |  |  |

### Shippers

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `ShipperID` | `int` | No | Identity | PK |
| `CompanyName` | `nvarchar(40)` | No |  |  |
| `Phone` | `nvarchar(24)` | Sí |  |  |

### Suppliers

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `SupplierID` | `int` | No | Identity | PK |
| `CompanyName` | `nvarchar(40)` | No |  |  |
| `ContactName` | `nvarchar(30)` | Sí |  |  |
| `ContactTitle` | `nvarchar(30)` | Sí |  |  |
| `Address` | `nvarchar(60)` | Sí |  |  |
| `City` | `nvarchar(15)` | Sí |  |  |
| `Region` | `nvarchar(15)` | Sí |  |  |
| `PostalCode` | `nvarchar(10)` | Sí |  |  |
| `Country` | `nvarchar(15)` | Sí |  |  |
| `Phone` | `nvarchar(24)` | Sí |  |  |
| `Fax` | `nvarchar(24)` | Sí |  |  |
| `HomePage` | `nvarchar(max)` | Sí |  |  |

### Territories

| Columna | Tipo | Nulo | Por defecto | Clave |
|---|---|---|---|---|
| `TerritoryID` | `nvarchar(20)` | No |  | PK |
| `TerritoryDescription` | `nchar(50)` | No |  |  |
| `RegionID` | `int` | No |  | FK a `Region` |

## 6. Índices

Además de las claves primarias, existen estos índices no agrupados (ninguno es `UNIQUE`):

| Tabla | Columna | Índices | Duplicado |
|---|---|---|---|
| `Categories` | `CategoryName` | `CategoryName` |  |
| `Customers` | `City` | `City` |  |
| `Customers` | `CompanyName` | `CompanyName` |  |
| `Customers` | `PostalCode` | `PostalCode` |  |
| `Customers` | `Region` | `Region` |  |
| `Employees` | `LastName` | `LastName` |  |
| `Employees` | `PostalCode` | `PostalCode` |  |
| `Order Details` | `OrderID` | `OrderID`, `OrdersOrder_Details` | Sí |
| `Order Details` | `ProductID` | `ProductID`, `ProductsOrder_Details` | Sí |
| `Orders` | `CustomerID` | `CustomerID`, `CustomersOrders` | Sí |
| `Orders` | `EmployeeID` | `EmployeeID`, `EmployeesOrders` | Sí |
| `Orders` | `OrderDate` | `OrderDate` |  |
| `Orders` | `ShippedDate` | `ShippedDate` |  |
| `Orders` | `ShipVia` | `ShippersOrders` |  |
| `Orders` | `ShipPostalCode` | `ShipPostalCode` |  |
| `Products` | `CategoryID` | `CategoriesProducts`, `CategoryID` | Sí |
| `Products` | `ProductName` | `ProductName` |  |
| `Products` | `SupplierID` | `SupplierID`, `SuppliersProducts` | Sí |
| `Suppliers` | `CompanyName` | `CompanyName` |  |
| `Suppliers` | `PostalCode` | `PostalCode` |  |

## 7. Vistas y procedimientos

### Vistas

| Vista | Qué devuelve |
|---|---|
| `Alphabetical list of products` | Productos activos con su categoría (no garantiza orden) |
| `Current Product List` | Id y nombre de los productos activos |
| `Products by Category` | Productos activos con categoría y stock |
| `Products Above Average Price` | Productos con precio superior a la media |
| `Customer and Suppliers by City` | Clientes y proveedores unidos, con su ciudad |
| `Orders Qry` | Pedidos con los datos del cliente |
| `Order Details Extended` | Líneas de pedido con producto e importe |
| `Order Subtotals` | Subtotal por pedido |
| `Invoices` | Factura desnormalizada, una fila por línea |
| `Product Sales for 1997` | Ventas de 1997 por producto, según `ShippedDate` |
| `Category Sales for 1997` | Suma de la anterior por categoría |
| `Sales by Category` | Ventas de 1997 por categoría y producto, según `OrderDate` |
| `Sales Totals by Amount` | Pedidos enviados en 1997 con subtotal mayor de 2500 |
| `Quarterly Orders` | Clientes con pedidos en 1997 (pese al nombre, no agrupa por trimestre) |
| `Summary of Sales by Quarter` | Pedidos enviados con su subtotal (no agrupa) |
| `Summary of Sales by Year` | Misma consulta que la anterior |

### Procedimientos almacenados

| Procedimiento | Parámetros | Qué devuelve |
|---|---|---|
| `CustOrderHist` | `@CustomerID nchar(5)` | Unidades compradas por producto |
| `CustOrdersDetail` | `@OrderID int` | Líneas de un pedido con importes |
| `CustOrdersOrders` | `@CustomerID nchar(5)` | Pedidos de un cliente |
| `Employee Sales by Country` | `@Beginning_Date`, `@Ending_Date` (`datetime`) | Ventas por empleado y país |
| `Sales by Year` | `@Beginning_Date`, `@Ending_Date` (`datetime`) | Pedidos enviados en el rango, con subtotal |
| `SalesByCategory` | `@CategoryName nvarchar(15)`, `@OrdYear nvarchar(4) = '1998'` | Ventas por producto; solo acepta 1996-1998, otro año se cambia a 1998 |
| `Ten Most Expensive Products` | ninguno | Los 10 productos más caros |

## 8. Observaciones

### Calidad de los datos

Los datos están limpios: no hay registros huérfanos en las claves foráneas sin verificar, ni filas que incumplan los `CHECK`, ni pedidos sin líneas. Otros datos útiles:

- 2 clientes no tienen pedidos, así que un `INNER JOIN` con `Orders` los omite.
- 8 de los 77 productos están descatalogados.
- 4 territorios no tienen empleado asignado, y "New York" aparece dos veces con distinto `TerritoryID`.

### Mejoras posibles en el esquema

| Hallazgo | Consecuencia | Sugerencia |
|---|---|---|
| 8 de las 13 FK y los 8 `CHECK` están activos pero sin verificar (`is_not_trusted = 1`) | Se aplican a los datos nuevos, pero el optimizador no puede aprovecharlos | `ALTER TABLE ... WITH CHECK CHECK CONSTRAINT ALL`; los datos actuales ya cumplen |
| 6 pares de índices duplicados (misma columna, distinto nombre) | Más coste de escritura y espacio, sin beneficio | Conservar uno de cada par |
| `Order Details` tiene además un índice en `OrderID`, primera columna de su PK | Suele ser redundante | Valorar eliminar los dos de `OrderID` |
| `Categories.Picture` y `Employees.Photo` usan `image` | Tipo obsoleto | Migrar a `varbinary(max)` |
| `Discount` es `real` | Imprecisión de coma flotante en importes | Usar `decimal(5,4)` |
| 5 tablas no tienen índice agrupado (`Region`, `Territories`, `EmployeeTerritories` y las dos de segmentación) | Irrelevante con su tamaño actual | Tenerlo en cuenta si crecen |
| Nombres con espacios (`Order Details` y varias vistas) | Obligan a usar corchetes | Evitarlos en objetos nuevos |

### Correspondencia con la API de productos

La API (`/api/v1/products`) lee y escribe en la tabla `Products`. La traducción de nombres está en `src/products/product.mapper.ts`.

| Campo de la API | Columna | Límite al escribir |
|---|---|---|
| `id` | `ProductID` | Lo genera la base |
| `name` | `ProductName` | 2 a 40 caracteres |
| `price` | `UnitPrice` | 0 o más |
| `stock` | `UnitsInStock` | 0 a 32 767 |
| `supplierId` | `SupplierID` | Debe existir, o `null` |
| `categoryId` | `CategoryID` | Debe existir, o `null` |
| `quantityPerUnit` | `QuantityPerUnit` | Hasta 20 caracteres, o `null` |
| `unitsOnOrder` | `UnitsOnOrder` | 0 a 32 767 |
| `reorderLevel` | `ReorderLevel` | 0 a 32 767 |
| `discontinued` | `Discontinued` | `true` o `false` |
| `version` | `RowVersion` | La genera la base; se envía en `If-Match` |

Borrar un producto con ventas devuelve 409, porque la clave foránea lo impide. Hoy es el caso de los 77 productos; para retirarlos, usar `discontinued: true`.

### Seguridad

- La aplicación se conecta como `sa`, el administrador del servidor. Conviene un usuario propio con permisos solo sobre `Northwind`.
- La contraseña se lee del `.env`, que está excluido de Git.
