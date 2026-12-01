import { body, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { forwardMessage } from "@/server/services/message.service";
import { forwardSchema } from "@/validations/schemas.utility";

export const POST = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`forward:${me._id}`, 20, 60_000);
  const { messageId, conversationIds } = await body(req, forwardSchema);
  return ok(await forwardMessage(me, messageId, conversationIds), "Forwarded", 201);
});
