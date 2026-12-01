import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { deleteAdminAccount, updateAdminAccount } from "@/server/services/admin.service";
import { isId } from "@/server/services/conversation.service";
import { ApiError } from "@/server/utils/errors.utility";
import { adminAccountUpdateSchema } from "@/validations/schemas.utility";

export const PATCH = route(async (req, { id }) => {
  const actor = await requireAdmin(req, "superadmin");
  const input = await body(req, adminAccountUpdateSchema);
  return ok(await updateAdminAccount(actor, id, input, clientIp(req)), "Admin updated");
});

/** Permanently delete an admin account (superadmin only). */
export const DELETE = route(async (req, { id }) => {
  const actor = await requireAdmin(req, "superadmin");
  if (!isId(id)) throw ApiError.notFound("Admin not found");
  await deleteAdminAccount(actor, id, clientIp(req));
  return ok(null, "Admin account deleted");
});
