import { ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { searchUsers } from "@/server/services/user.service";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`user-search:${me._id}`, 60, 60_000);
  return ok(await searchUsers(me._id, req.nextUrl.searchParams.get("q") || ""));
});
