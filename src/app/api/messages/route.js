import { body, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { sendMessage } from "@/server/services/message.service";
import { sendMessageSchema } from "@/validations/schemas.utility";

/** REST fallback for sending (the app normally sends over Socket.IO). Same idempotent service. */
export const POST = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`sock:${me._id}:message:send`, 30, 10_000);
  const input = await body(req, sendMessageSchema);
  const { message, duplicate } = await sendMessage(me, input);
  return ok(message, duplicate ? "Already sent" : "Message sent", duplicate ? 200 : 201);
});
