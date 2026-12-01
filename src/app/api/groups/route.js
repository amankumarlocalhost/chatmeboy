import { body, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { createGroup, listMyGroups } from "@/server/services/group.service";
import { groupCreateSchema } from "@/validations/schemas.utility";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listMyGroups(me._id));
});

export const POST = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`group-create:${me._id}`, 10, 60 * 60_000);
  const input = await body(req, groupCreateSchema);
  return ok(await createGroup(me, input), "Group created", 201);
});
