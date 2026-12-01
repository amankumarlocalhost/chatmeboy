import { ok, pageParams, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { listReports } from "@/server/services/admin.service";

export const GET = route(async (req) => {
  await requireAdmin(req);
  const { page, limit } = pageParams(req, 20, 100);
  return ok(await listReports({ status: req.nextUrl.searchParams.get("status") || "open", page, limit }));
});
