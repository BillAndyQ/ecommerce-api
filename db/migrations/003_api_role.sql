-- Lo único que puede hacer la API. No puede borrar pedidos, tocar clientes ni empleados,
-- cambiar tablas ni ver otras bases. El usuario se crea en src/db/apiUser.ts
CREATE ROLE api_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON dbo.Products TO api_role;
GRANT SELECT, INSERT, UPDATE ON dbo.Orders TO api_role;
GRANT SELECT, INSERT ON dbo.[Order Details] TO api_role;
GRANT SELECT, INSERT, UPDATE ON dbo.AppUsers TO api_role;

GRANT SELECT ON dbo.Categories TO api_role;
GRANT SELECT ON dbo.Suppliers TO api_role;
GRANT SELECT ON dbo.Customers TO api_role;
GRANT SELECT ON dbo.Shippers TO api_role;
GRANT SELECT ON dbo.Employees TO api_role;
