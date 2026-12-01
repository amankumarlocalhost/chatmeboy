import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { getUserProfile } from "@/server/services/user.service";

export const GET = route(async (req, { id }) => {
  const me = await requireUser(req);
  return ok(await getUserProfile(me._id, id));
});
