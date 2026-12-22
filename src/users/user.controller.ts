import type { Request, Response } from "express";
import sql from "mssql";
import type { z } from "zod";
import { auth0Config } from "../config/auth0.js";
import { AppError } from "../middlewares/error.middleware.js";
import { RevocationRepository } from "./revocation.repository.js";
import { UsersRepository, type UserEmployee } from "./user.repository.js";
import type { auth0UserIdParamSchema, linkEmployeeSchema } from "./user.schema.js";

const usersRepository = new UsersRepository();
const revocationRepository = new RevocationRepository();

const toEmployeeResponse = (row: UserEmployee | null) =>
  row && {
    id: row.EmployeeID,
    name: `${row.FirstName} ${row.LastName}`,
    title: row.Title,
  };

export const getMe = async (req: Request, res: Response) => {
  const user = req.user!;
  const employee = await usersRepository.findEmployee(user.sub);

  res.json({ user: { ...user, employee: toEmployeeResponse(employee) } });
};

export const logout = async (req: Request, res: Response) => {
  await revocationRepository.revokeToken(req.session!);

  // El token ya no vale, pero Auth0 recuerda al usuario en el navegador:
  // el cliente debe abrir esta dirección para cerrar también esa sesión
  const logoutUrl = new URL(`https://${auth0Config.domain}/v2/logout`);
  const clientId = req.auth0.user?.["azp"]; // Aplicación que pidió el token
  if (typeof clientId === "string") logoutUrl.searchParams.set("client_id", clientId);

  res.json({ data: { logoutUrl: logoutUrl.href } });
};

export const revokeUser = async (req: Request, res: Response) => {
  const { id } = req.params as z.infer<typeof auth0UserIdParamSchema>;
  await revocationRepository.revokeUser(id);

  res.status(204).send();
};

export const linkEmployee = async (req: Request, res: Response) => {
  const { id } = req.params as z.infer<typeof auth0UserIdParamSchema>;
  const { employeeId } = req.body as z.infer<typeof linkEmployeeSchema>;

  try {
    await usersRepository.linkEmployee(id, employeeId);
  } catch (err) {
    if (err instanceof sql.RequestError && err.number === 547) {
      throw new AppError("El empleado indicado no existe", 400);
    }
    // 2601 y 2627: valor duplicado
    if (err instanceof sql.RequestError && (err.number === 2601 || err.number === 2627)) {
      throw new AppError("Ese empleado ya está vinculado a otro usuario", 409);
    }
    throw err;
  }

  const employee = await usersRepository.findEmployee(id);
  res.json({ data: { userId: id, employee: toEmployeeResponse(employee) } });
};
