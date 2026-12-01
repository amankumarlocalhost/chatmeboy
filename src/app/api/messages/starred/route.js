import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listStarred } from "@/server/services/message.service";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listStarred(me._id));
});
