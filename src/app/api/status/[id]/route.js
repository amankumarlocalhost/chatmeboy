import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { deleteStatus, getStatus } from "@/server/services/status.service";

export const GET = route(async (req, { id }) => {
  const me = await requireUser(req);
  return ok(await getStatus(id, me._id));
});

export const DELETE = route(async (req, { id }) => {
  const me = await requireUser(req);
  await deleteStatus(id, me._id);
  return ok(null, "Status deleted");
});
