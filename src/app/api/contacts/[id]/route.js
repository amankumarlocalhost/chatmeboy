import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { removeContact } from "@/server/services/user.service";

export const DELETE = route(async (req, { id }) => {
  const me = await requireUser(req);
  await removeContact(me._id, id);
  return ok(null, "Contact removed");
});
