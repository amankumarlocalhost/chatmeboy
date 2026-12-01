import { body, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { reactToMessage } from "@/server/services/message.service";
import { reactionSchema } from "@/validations/schemas.utility";

/** { emoji: "👍" } to react, { emoji: null } to remove your reaction. */
export const POST = route(async (req, { id }) => {
  const me = await requireUser(req);
  rateLimit(`react:${me._id}`, 60, 60_000);
  const { emoji } = await body(req, reactionSchema);
  return ok(await reactToMessage(me._id, id, emoji));
});
