import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listCalls } from "@/server/services/call.service";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listCalls(me._id));
});
