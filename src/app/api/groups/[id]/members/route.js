import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { addMembers } from "@/server/services/group.service";
import { groupMembersSchema } from "@/validations/schemas.utility";

export const POST = route(async (req, { id }) => {
  const me = await requireUser(req);
  const { userIds } = await body(req, groupMembersSchema);
  return ok(await addMembers(me, id, userIds), "Participants added");
});
