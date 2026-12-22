import type { OrderLineRow, OrderRow } from "./order.repository.js";

const reference = <T>(id: T | null, name: string | null) => (id === null ? null : { id, name });

export const toOrderSummary = (row: OrderRow) => ({
  id: row.OrderID,
  status: row.Status,
  orderDate: row.OrderDate,
  requiredDate: row.RequiredDate?.toISOString().slice(0, 10) ?? null,
  shippedDate: row.ShippedDate,
  cancelledAt: row.CancelledAt,
  customer: reference(row.CustomerID, row.CustomerName),
  employee: reference(row.EmployeeID, row.EmployeeName),
  shipper: reference(row.ShipperID, row.ShipperName),
  total: row.Total,
});

export const toOrderResponse = ({ order, lines }: { order: OrderRow; lines: OrderLineRow[] }) => {
  const { total, ...summary } = toOrderSummary(order);
  return {
    ...summary,
    shipTo: {
      name: order.ShipName,
      address: order.ShipAddress,
      city: order.ShipCity,
      region: order.ShipRegion,
      postalCode: order.ShipPostalCode,
      country: order.ShipCountry,
    },
    lines: lines.map((line) => ({
      productId: line.ProductID,
      name: line.ProductName,
      unitPrice: line.UnitPrice,
      quantity: line.Quantity,
      discount: line.Discount,
      total: line.Total,
    })),
    subtotal: order.Subtotal,
    freight: order.Freight,
    total,
  };
};
