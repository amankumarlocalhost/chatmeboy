import { ok, pageParams, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { listGroups } from "@/server/services/admin.service";

export const GET = route(async (req) => {
  await requireAdmin(req);
  const { q, page, limit } = pageParams(req, 20, 100);
  return ok(await listGroups({ q, page, limit, includeRemoved: req.nextUrl.searchParams.get("removed") === "1" }));
});
