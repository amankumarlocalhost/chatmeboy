import { ok, pageParams, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listDirectory } from "@/server/services/user.service";

/** GET /api/users/directory?page= — everyone the signed-in user can start a chat with. */
export const GET = route(async (req) => {
  const me = await requireUser(req);
  const { page, limit } = pageParams(req, 50, 100);
  return ok(await listDirectory(me._id, { page, limit }));
});
