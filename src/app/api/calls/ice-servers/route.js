import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { iceServers } from "@/server/services/call.service";

/** STUN/TURN config — only for signed-in users, so TURN credentials aren't public. */
export const GET = route(async (req) => {
  await requireUser(req);
  return ok(iceServers());
});
