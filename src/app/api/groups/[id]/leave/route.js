import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { leaveGroup } from "@/server/services/group.service";

export const POST = route(async (req, { id }) => {
  const me = await requireUser(req);
  return ok(await leaveGroup(me, id), "You left the group");
});
