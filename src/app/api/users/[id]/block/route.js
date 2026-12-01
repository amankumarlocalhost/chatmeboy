import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { blockUser, unblockUser } from "@/server/services/user.service";

export const POST = route(async (req, { id }) => {
  const me = await requireUser(req);
  await blockUser(me._id, id);
  return ok({ blocked: true }, "User blocked");
});

export const DELETE = route(async (req, { id }) => {
  const me = await requireUser(req);
  await unblockUser(me._id, id);
  return ok({ blocked: false }, "User unblocked");
});
