import { ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { listAdmins } from "@/server/services/admin.service";

export const GET = route(async (req) => {
  await requireAdmin(req, "admin");
  return ok(await listAdmins());
});
