import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { resetAdminPassword } from "@/server/services/admin.service";
import { adminResetPasswordSchema } from "@/validations/schemas.utility";

/** Superadmin resets another admin's password (their sessions are invalidated). */
export const POST = route(async (req, { id }) => {
  const actor = await requireAdmin(req, "admin");
  const { password } = await body(req, adminResetPasswordSchema);
  await resetAdminPassword(actor, id, password, clientIp(req));
  return ok(null, "Password reset. That admin has been signed out everywhere.");
});
