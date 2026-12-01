import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { getGroupDetails, updateGroup } from "@/server/services/group.service";
import { groupUpdateSchema } from "@/validations/schemas.utility";

/** :id may be the group id or its conversation id. */
export const GET = route(async (req, { id }) => {
  const me = await requireUser(req);
  return ok(await getGroupDetails(id, me._id));
});

export const PATCH = route(async (req, { id }) => {
  const me = await requireUser(req);
  const input = await body(req, groupUpdateSchema);
  return ok(await updateGroup(me, id, input), "Group updated");
});
