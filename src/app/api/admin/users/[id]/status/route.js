import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { updateUserStatus } from "@/server/services/admin.service";
import { isId } from "@/server/services/conversation.service";
import { ApiError } from "@/server/utils/errors.utility";
import { adminUserStatusSchema } from "@/validations/schemas.utility";

/** Suspend / reactivate / verify. Suspension revokes sessions and disconnects sockets immediately. */
export const PATCH = route(async (req, { id }) => {
  const admin = await requireAdmin(req);
  if (!isId(id)) throw ApiError.notFound("User not found");
  const input = await body(req, adminUserStatusSchema);
  return ok(await updateUserStatus(admin, id, input, clientIp(req)), "User updated");
});
