import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";
import type { OrderScope } from "../users/scope.service.js";
import type { ListOrdersQuery } from "./order.schema.js";

export interface OrderRow {
  OrderID: number;
  Status: ListOrdersQuery["status"];
  OrderDate: Date | null;
  RequiredDate: Date | null;
  ShippedDate: Date | null;
  CancelledAt: Date | null;
  CustomerID: string | null;
  CustomerName: string | null;
  EmployeeID: number | null;
  EmployeeName: string | null;
  ShipperID: number | null;
  ShipperName: string | null;
  ShipName: string | null;
  ShipAddress: string | null;
  ShipCity: string | null;
  ShipRegion: string | null;
  ShipPostalCode: string | null;
  ShipCountry: string | null;
  Subtotal: number;
  Freight: number;
  Total: number;
}

export interface OrderLineRow {
  ProductID: number;
  ProductName: string;
  UnitPrice: number;
  Quantity: number;
  Discount: number;
  Total: number;
}

export interface NewOrder {
  customerId: string;
  employeeId: number;
  requiredDate: string | undefined;
  freight: number;
}

export interface NewOrderLine {
  productId: number;
  quantity: number;
  unitPrice: number;
  discount: number;
}

// Importe de una línea ("d"). Se calcula en decimal y no en coma flotante
export const LINE_TOTAL = `CAST(ROUND(
  CAST(d.UnitPrice AS decimal(19, 4)) * d.Quantity * (1 - CAST(d.Discount AS decimal(9, 4))), 2
) AS decimal(19, 2))`;

const ORDER_SELECT = `
  SELECT o.OrderID,
    CASE
      WHEN o.CancelledAt IS NOT NULL THEN 'cancelled'
      WHEN o.ShippedDate IS NOT NULL THEN 'shipped'
      ELSE 'pending'
    END AS Status,
    o.OrderDate, o.RequiredDate, o.ShippedDate, o.CancelledAt,
    o.CustomerID, c.CompanyName AS CustomerName,
    o.EmployeeID, e.FirstName + ' ' + e.LastName AS EmployeeName,
    o.ShipVia AS ShipperID, s.CompanyName AS ShipperName,
    o.ShipName, o.ShipAddress, o.ShipCity, o.ShipRegion, o.ShipPostalCode, o.ShipCountry,
    ISNULL(t.Subtotal, 0) AS Subtotal,
    ISNULL(o.Freight, 0) AS Freight,
    ISNULL(t.Subtotal, 0) + ISNULL(o.Freight, 0) AS Total
  FROM Orders o
  LEFT JOIN Customers c ON c.CustomerID = o.CustomerID
  LEFT JOIN Employees e ON e.EmployeeID = o.EmployeeID
  LEFT JOIN Shippers s ON s.ShipperID = o.ShipVia
  OUTER APPLY (
    SELECT SUM(${LINE_TOTAL}) AS Subtotal
    FROM [Order Details] d
    WHERE d.OrderID = o.OrderID
  ) t`;

// Limita la consulta a los pedidos que el usuario puede ver
const applyScope = (request: sql.Request, scope: OrderScope): string => {
  if (scope.visibleEmployeeIds === null) return "1 = 1";
  request.input("visibleIds", sql.NVarChar(sql.MAX), JSON.stringify(scope.visibleEmployeeIds));
  return "o.EmployeeID IN (SELECT CAST(value AS int) FROM OPENJSON(@visibleIds))";
};

export class OrdersRepository {
  async findPage(
    query: ListOrdersQuery,
    scope: OrderScope
  ): Promise<{ rows: OrderRow[]; total: number }> {
    const pool = await getDbPool();
    const request = pool.request();
    const conditions = [applyScope(request, scope)];

    if (query.customerId) {
      request.input("customerId", sql.NChar(5), query.customerId);
      conditions.push("o.CustomerID = @customerId");
    }
    if (query.status === "pending") conditions.push("o.ShippedDate IS NULL AND o.CancelledAt IS NULL");
    if (query.status === "shipped") conditions.push("o.ShippedDate IS NOT NULL");
    if (query.status === "cancelled") conditions.push("o.CancelledAt IS NOT NULL");
    if (query.from) {
      request.input("from", sql.Date, query.from);
      conditions.push("o.OrderDate >= @from");
    }
    if (query.to) {
      // Incluye el día completo
      request.input("to", sql.Date, query.to);
      conditions.push("o.OrderDate < DATEADD(day, 1, @to)");
    }

    const where = `WHERE ${conditions.join(" AND ")}`;
    const result = await request
      .input("offset", sql.Int, (query.page - 1) * query.limit)
      .input("limit", sql.Int, query.limit)
      .query(`
        SELECT COUNT(*) AS Total FROM Orders o ${where};

        ${ORDER_SELECT}
        ${where}
        ORDER BY o.OrderID DESC
        OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY;
      `);

    const [totals, rows] = result.recordsets as unknown as [{ Total: number }[], OrderRow[]];
    return { rows, total: totals[0]?.Total ?? 0 };
  }

  async findById(
    id: number,
    scope: OrderScope
  ): Promise<{ order: OrderRow; lines: OrderLineRow[] } | null> {
    const pool = await getDbPool();
    const request = pool.request().input("id", sql.Int, id);
    const visible = applyScope(request, scope);

    const result = await request.query(`
      ${ORDER_SELECT}
      WHERE o.OrderID = @id AND ${visible};

      SELECT d.ProductID, p.ProductName, d.UnitPrice, d.Quantity,
        CAST(d.Discount AS decimal(9, 4)) AS Discount,
        ${LINE_TOTAL} AS Total
      FROM [Order Details] d
      INNER JOIN Products p ON p.ProductID = d.ProductID
      WHERE d.OrderID = @id
      ORDER BY d.ProductID;
    `);

    const [orders, lines] = result.recordsets as unknown as [OrderRow[], OrderLineRow[]];
    return orders[0] ? { order: orders[0], lines } : null;
  }

  // Solo cambia un pedido pendiente. Devuelve false si ya no lo estaba.
  async markShipped(id: number, shipperId: number): Promise<boolean> {
    const pool = await getDbPool();
    const result = await pool.request()
      .input("id", sql.Int, id)
      .input("shipperId", sql.Int, shipperId)
      .query(`
        UPDATE Orders
        SET ShippedDate = GETUTCDATE(), ShipVia = @shipperId
        WHERE OrderID = @id AND ShippedDate IS NULL AND CancelledAt IS NULL
      `);
    return result.rowsAffected[0] === 1;
  }

  // Solo cancela un pedido pendiente. Devuelve false si ya no lo estaba.
  async markCancelled(tx: sql.Transaction, id: number): Promise<boolean> {
    const result = await new sql.Request(tx)
      .input("id", sql.Int, id)
      .query(`
        UPDATE Orders
        SET CancelledAt = GETUTCDATE()
        WHERE OrderID = @id AND ShippedDate IS NULL AND CancelledAt IS NULL
      `);
    return result.rowsAffected[0] === 1;
  }

  async findQuantities(
    tx: sql.Transaction,
    orderId: number
  ): Promise<{ ProductID: number; Quantity: number }[]> {
    const result = await new sql.Request(tx)
      .input("orderId", sql.Int, orderId)
      .query<{ ProductID: number; Quantity: number }>(`
        SELECT ProductID, Quantity
        FROM [Order Details]
        WHERE OrderID = @orderId
        ORDER BY ProductID
      `);
    return result.recordset;
  }

  async returnStock(tx: sql.Transaction, productId: number, quantity: number): Promise<void> {
    await new sql.Request(tx)
      .input("productId", sql.Int, productId)
      .input("quantity", sql.Int, quantity)
      .query(`
        UPDATE Products
        SET UnitsInStock = ISNULL(UnitsInStock, 0) + @quantity
        WHERE ProductID = @productId
      `);
  }

  // Resta el stock solo si alcanza. Comprobar y restar es una única sentencia: entre
  // ambas cosas no puede colarse otro pedido. Devuelve el precio, o null si no se pudo.
  async takeStock(tx: sql.Transaction, productId: number, quantity: number): Promise<number | null> {
    const result = await new sql.Request(tx)
      .input("productId", sql.Int, productId)
      .input("quantity", sql.Int, quantity)
      .query<{ UnitPrice: number }>(`
        UPDATE Products
        SET UnitsInStock = UnitsInStock - @quantity
        OUTPUT INSERTED.UnitPrice
        WHERE ProductID = @productId
          AND Discontinued = 0
          AND UnitPrice IS NOT NULL
          AND UnitsInStock >= @quantity
      `);
    return result.recordset[0]?.UnitPrice ?? null;
  }

  async findStock(tx: sql.Transaction, productId: number) {
    const result = await new sql.Request(tx)
      .input("productId", sql.Int, productId)
      .query<{ ProductName: string; UnitPrice: number | null; Discontinued: boolean; UnitsInStock: number | null }>(`
        SELECT ProductName, UnitPrice, Discontinued, UnitsInStock
        FROM Products
        WHERE ProductID = @productId
      `);
    return result.recordset[0] ?? null;
  }

  // Copia la dirección del cliente. Devuelve null si el cliente no existe.
  async insertOrder(tx: sql.Transaction, order: NewOrder): Promise<number | null> {
    const result = await new sql.Request(tx)
      .input("customerId", sql.NChar(5), order.customerId)
      .input("employeeId", sql.Int, order.employeeId)
      .input("requiredDate", sql.Date, order.requiredDate ?? null)
      .input("freight", sql.Money, order.freight)
      .query<{ OrderID: number }>(`
        INSERT INTO Orders (
          CustomerID, EmployeeID, OrderDate, RequiredDate, Freight,
          ShipName, ShipAddress, ShipCity, ShipRegion, ShipPostalCode, ShipCountry
        )
        OUTPUT INSERTED.OrderID
        SELECT CustomerID, @employeeId, GETUTCDATE(), @requiredDate, @freight,
          CompanyName, Address, City, Region, PostalCode, Country
        FROM Customers
        WHERE CustomerID = @customerId
      `);
    return result.recordset[0]?.OrderID ?? null;
  }

  async insertLine(tx: sql.Transaction, orderId: number, line: NewOrderLine): Promise<void> {
    await new sql.Request(tx)
      .input("orderId", sql.Int, orderId)
      .input("productId", sql.Int, line.productId)
      .input("unitPrice", sql.Money, line.unitPrice)
      .input("quantity", sql.SmallInt, line.quantity)
      .input("discount", sql.Real, line.discount)
      .query(`
        INSERT INTO [Order Details] (OrderID, ProductID, UnitPrice, Quantity, Discount)
        VALUES (@orderId, @productId, @unitPrice, @quantity, @discount)
      `);
  }
}
