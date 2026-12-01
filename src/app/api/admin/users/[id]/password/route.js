import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { resetUserPassword } from "@/server/services/admin.service";
import { isId } from "@/server/services/conversation.service";
import { ApiError } from "@/server/utils/errors.utility";
import { adminUserPasswordSchema } from "@/validations/schemas.utility";

/** Admin sets a new password for a user (the user is signed out everywhere). */
export const POST = route(async (req, { id }) => {
  const admin = await requireAdmin(req);
  if (!isId(id)) throw ApiError.notFound("User not found");
  const { password } = await body(req, adminUserPasswordSchema);
  await resetUserPassword(admin, id, password, clientIp(req));
  return ok(null, "Password updated. The user was signed out of all devices.");
});
