import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { markStatusViewed } from "@/server/services/status.service";

export const POST = route(async (req, { id }) => {
  const me = await requireUser(req);
  await markStatusViewed(id, me._id);
  return ok(null);
});
