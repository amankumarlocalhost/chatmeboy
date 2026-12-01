import { ok, pageParams, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { listActivityLogs } from "@/server/services/admin.service";

export const GET = route(async (req) => {
  await requireAdmin(req, "admin");
  const { q, page, limit } = pageParams(req, 30, 100);
  return ok(await listActivityLogs({ q, page, limit }));
});
