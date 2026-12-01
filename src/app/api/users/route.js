import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listUsersByIds } from "@/server/services/user.service";

/** GET /api/users?ids=a,b,c — privacy-filtered profiles of specific users. */
export const GET = route(async (req) => {
  const me = await requireUser(req);
  const ids = (req.nextUrl.searchParams.get("ids") || "").split(",").filter(Boolean);
  return ok(await listUsersByIds(me._id, ids));
});
