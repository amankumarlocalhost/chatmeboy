import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { markConversationRead } from "@/server/services/message.service";

/** POST /api/messages/:conversationId/read — mark the conversation read (REST twin of socket message:read). */
export const POST = route(async (req, { id }) => {
  const me = await requireUser(req);
  await markConversationRead(me._id, id);
  return ok(null, "Marked as read");
});
