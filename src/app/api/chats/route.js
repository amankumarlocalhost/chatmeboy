import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { getOrCreateDirect, listConversations } from "@/server/services/conversation.service";
import { markPendingDelivered } from "@/server/services/message.service";
import { User } from "@/server/models/index.model";
import { createChatSchema } from "@/validations/schemas.utility";

/**
 * Chat list. Also acts as a heartbeat for clients without a WebSocket (e.g. on
 * Vercel): it marks waiting messages as delivered and refreshes "last seen".
 */
export const GET = route(async (req) => {
  const me = await requireUser(req);
  await Promise.all([
    markPendingDelivered(String(me._id)).catch(() => {}),
    User.updateOne({ _id: me._id }, { $set: { lastSeen: new Date() } }),
  ]);
  return ok(await listConversations(me._id));
});

/** Start (or reopen) a direct chat. Never creates duplicates. */
export const POST = route(async (req) => {
  const me = await requireUser(req);
  const { userId } = await body(req, createChatSchema);
  return ok(await getOrCreateDirect(me._id, userId), "Chat ready", 201);
});
