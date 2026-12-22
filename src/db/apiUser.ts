import sql from "mssql";
import { getAdminCredentials, type Credentials } from "./config.js";

// Crea el usuario de la API, o actualiza su contraseña, y le da el rol api_role.
// Necesita una conexión de administrador y las migraciones ya aplicadas.
export const ensureApiUser = async (
  pool: sql.ConnectionPool,
  { user, password }: Credentials
): Promise<void> => {
  if (user.toLowerCase() === getAdminCredentials().user.toLowerCase()) {
    throw new Error("DB_USER no puede ser el administrador: usa un usuario propio para la API");
  }

  // CREATE LOGIN no admite parámetros: se escapan con QUOTENAME y REPLACE
  await pool.request()
    .input("user", sql.NVarChar(128), user)
    .input("password", sql.NVarChar(128), password)
    .query(`
      DECLARE @name nvarchar(258) = QUOTENAME(@user);
      DECLARE @secret nvarchar(300) = N'N''' + REPLACE(@password, '''', '''''') + N'''';
      DECLARE @command nvarchar(max) =
        CASE WHEN SUSER_ID(@user) IS NULL THEN N'CREATE' ELSE N'ALTER' END
        + N' LOGIN ' + @name + N' WITH PASSWORD = ' + @secret;
      EXEC sp_executesql @command;

      -- Si la base se volvió a crear, el usuario se enlaza de nuevo con su login
      SET @command =
        CASE WHEN DATABASE_PRINCIPAL_ID(@user) IS NULL
          THEN N'CREATE USER ' + @name + N' FOR LOGIN ' + @name
          ELSE N'ALTER USER ' + @name + N' WITH LOGIN = ' + @name
        END + N'; ALTER ROLE api_role ADD MEMBER ' + @name;
      EXEC sp_executesql @command;
    `);
};
