-- Northwind no tiene forma de indicar que un pedido se canceló
ALTER TABLE dbo.Orders ADD
  CancelledAt datetime2(0) NULL,
  CONSTRAINT CK_Orders_ShippedOrCancelled CHECK (ShippedDate IS NULL OR CancelledAt IS NULL);
