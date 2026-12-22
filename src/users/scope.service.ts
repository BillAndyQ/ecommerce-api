import sql from "mssql";
import { getDbPool } from "../db/sqlserver.js";
import type { AuthUser } from "../middlewares/auth.middleware.js";
import { AppError } from "../middlewares/error.middleware.js";
import { UsersRepository } from "./user.repository.js";

// Qué pedidos alcanza un usuario
export interface OrderScope {
  employeeId: number | null; // Su propio empleado
  visibleEmployeeIds: number[] | null; // null: todos
}

const usersRepository = new UsersRepository();

// El empleado y quienes dependen de él, directa o indirectamente
const findTeam = async (employeeId: number): Promise<number[]> => {
  const pool = await getDbPool();
  const result = await pool.request()
    .input("employeeId", sql.Int, employeeId)
    .query<{ EmployeeID: number }>(`
      WITH Team AS (
        SELECT EmployeeID FROM Employees WHERE EmployeeID = @employeeId
        UNION ALL
        SELECT e.EmployeeID
        FROM Employees e
        INNER JOIN Team t ON e.ReportsTo = t.EmployeeID
      )
      SELECT EmployeeID FROM Team
    `);
  return result.recordset.map((row) => row.EmployeeID);
};

export const getOrderScope = async (user: AuthUser): Promise<OrderScope> => {
  const employeeId = (await usersRepository.findEmployee(user.sub))?.EmployeeID ?? null;

  if (user.role === "admin") return { employeeId, visibleEmployeeIds: null };

  if (employeeId === null) {
    throw new AppError("Tu usuario no está vinculado a un empleado; pídeselo a un administrador", 403);
  }

  return {
    employeeId,
    visibleEmployeeIds: user.role === "manager" ? await findTeam(employeeId) : [employeeId],
  };
};
