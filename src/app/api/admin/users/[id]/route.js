import { clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { deleteUser, getUserDetail } from "@/server/services/admin.service";
import { isId } from "@/server/services/conversation.service";
import { ApiError } from "@/server/utils/errors.utility";

export const GET = route(async (req, { id }) => {
  await requireAdmin(req);
  if (!isId(id)) throw ApiError.notFound("User not found");
  return ok(await getUserDetail(id));
});

/** Permanent deletion — admin role or above. */
export const DELETE = route(async (req, { id }) => {
  const admin = await requireAdmin(req, "admin");
  if (!isId(id)) throw ApiError.notFound("User not found");
  await deleteUser(admin, id, clientIp(req));
  return ok(null, "Account permanently deleted");
});
