import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { deleteChatForMe, getConversationDTO, getMemberConversation, updateChatPrefs } from "@/server/services/conversation.service";
import { chatUpdateSchema } from "@/validations/schemas.utility";

export const GET = route(async (req, { id }) => {
  const me = await requireUser(req);
  await getMemberConversation(id, me._id);
  return ok(await getConversationDTO(id, me._id));
});

/** Archive / pin / mute / clear for the current user only. */
export const PATCH = route(async (req, { id }) => {
  const me = await requireUser(req);
  const input = await body(req, chatUpdateSchema);
  return ok(await updateChatPrefs(id, me._id, input), "Chat updated");
});

/** Delete a direct chat for me (history cleared, chat hidden until a new message arrives). */
export const DELETE = route(async (req, { id }) => {
  const me = await requireUser(req);
  await deleteChatForMe(id, me._id);
  return ok(null, "Chat deleted");
});
