import { z } from "zod";

export const auth0UserIdParamSchema = z.object({
  // Formato de Auth0: proveedor|identificador
  id: z.string().max(128).regex(/^[\w-]+\|\S+$/, "ID de usuario de Auth0 inválido"),
});

export const linkEmployeeSchema = z.object({
  employeeId: z.number().int().positive().max(2_147_483_647),
});
