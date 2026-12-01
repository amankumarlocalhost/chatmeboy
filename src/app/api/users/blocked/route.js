import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listBlocked } from "@/server/services/user.service";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listBlocked(me._id));
});
