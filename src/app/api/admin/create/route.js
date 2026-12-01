import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { createAdmin } from "@/server/services/admin.service";
import { adminCreateSchema } from "@/validations/schemas.utility";

/** Only an authenticated superadmin/admin can create admin accounts (role rules in the service). */
export const POST = route(async (req) => {
  const actor = await requireAdmin(req, "admin");
  const input = await body(req, adminCreateSchema);
  return ok(await createAdmin(actor, input, clientIp(req)), "Admin account created", 201);
});
