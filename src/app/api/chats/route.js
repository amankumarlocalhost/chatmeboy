import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { getOrCreateDirect, listConversations } from "@/server/services/conversation.service";
import { createChatSchema } from "@/validations/schemas.utility";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listConversations(me._id));
});

/** Start (or reopen) a direct chat. Never creates duplicates. */
export const POST = route(async (req) => {
  const me = await requireUser(req);
  const { userId } = await body(req, createChatSchema);
  return ok(await getOrCreateDirect(me._id, userId), "Chat ready", 201);
});
