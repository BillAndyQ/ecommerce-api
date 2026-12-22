import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";

export interface UserEmployee {
  EmployeeID: number;
  FirstName: string;
  LastName: string;
  Title: string | null;
}

export class UsersRepository {
  async findEmployee(auth0UserId: string): Promise<UserEmployee | null> {
    const pool = await getDbPool();
    const result = await pool.request()
      .input("userId", sql.VarChar(128), auth0UserId)
      .query<UserEmployee>(`
        SELECT e.EmployeeID, e.FirstName, e.LastName, e.Title
        FROM AppUsers u
        INNER JOIN Employees e ON e.EmployeeID = u.EmployeeID
        WHERE u.Auth0UserId = @userId
      `);

    return result.recordset[0] ?? null;
  }

  async linkEmployee(auth0UserId: string, employeeId: number): Promise<void> {
    const pool = await getDbPool();
    // HOLDLOCK evita que dos peticiones simultáneas inserten el mismo usuario
    await pool.request()
      .input("userId", sql.VarChar(128), auth0UserId)
      .input("employeeId", sql.Int, employeeId)
      .query(`
        MERGE AppUsers WITH (HOLDLOCK) AS target
        USING (SELECT @userId AS Auth0UserId) AS source
          ON target.Auth0UserId = source.Auth0UserId
        WHEN MATCHED THEN
          UPDATE SET EmployeeID = @employeeId, LinkedAt = SYSUTCDATETIME()
        WHEN NOT MATCHED THEN
          INSERT (Auth0UserId, EmployeeID) VALUES (@userId, @employeeId);
      `);
  }
}
