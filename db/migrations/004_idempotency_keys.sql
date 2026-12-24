-- Recuerda qué creó cada petición, para no crearlo otra vez si se repite.
-- La clave primaria impide que dos peticiones iguales a la vez creen dos cosas
CREATE TABLE dbo.IdempotencyKeys (
  Auth0UserId varchar(128) NOT NULL,
  Operation varchar(20) NOT NULL,
  RequestKey varchar(64) COLLATE Latin1_General_100_BIN2 NOT NULL,
  BodyHash char(64) NOT NULL,
  ResourceID int NULL, -- Se completa antes de confirmar la transacción
  CreatedAt datetime2(0) NOT NULL CONSTRAINT DF_IdempotencyKeys_CreatedAt DEFAULT SYSUTCDATETIME(),
  CONSTRAINT PK_IdempotencyKeys PRIMARY KEY (Auth0UserId, Operation, RequestKey)
);

GRANT SELECT, INSERT, UPDATE ON dbo.IdempotencyKeys TO api_role;
