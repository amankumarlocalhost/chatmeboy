import { z } from "zod";
import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listNotifications, markNotificationsRead } from "@/server/services/notification.service";
import { objectId } from "@/validations/schemas.utility";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listNotifications(me._id));
});

export const PATCH = route(async (req) => {
  const me = await requireUser(req);
  const { ids } = await body(req, z.object({ ids: z.union([z.literal("all"), z.array(objectId).max(100)]) }));
  await markNotificationsRead(me._id, ids);
  return ok(null, "Marked as read");
});
