import { Router } from "express";
import { requireAuth, requirePermission } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { getMe, linkEmployee, logout, revokeUser } from "./user.controller.js";
import { auth0UserIdParamSchema, linkEmployeeSchema } from "./user.schema.js";

const router = Router();

router.get("/me", requireAuth, getMe);
router.post("/logout", requireAuth, logout);

router.post(
  "/admin/users/:id/revoke",
  requireAuth,
  requirePermission("manage:users"),
  validate({ params: auth0UserIdParamSchema }),
  revokeUser
);

router.put(
  "/admin/users/:id/employee",
  requireAuth,
  requirePermission("manage:users"),
  validate({ params: auth0UserIdParamSchema, body: linkEmployeeSchema }),
  linkEmployee
);

export default router;
