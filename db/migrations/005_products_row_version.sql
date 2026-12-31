-- Cambia sola cada vez que se modifica el producto, también al vender. Permite detectar
-- que alguien intenta guardar una edición hecha sobre datos que ya no son los actuales
ALTER TABLE dbo.Products ADD RowVersion rowversion NOT NULL;

-- Esta vista usa Products.* y recuerda las columnas de cuando se creó: sin refrescarla,
-- mostraría la columna nueva con el nombre CategoryName
EXEC sp_refreshview N'dbo.[Alphabetical list of products]';
