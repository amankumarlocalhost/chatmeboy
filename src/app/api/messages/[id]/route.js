import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { deleteMessage, editMessage, listMessages } from "@/server/services/message.service";
import { deleteMessageSchema, editMessageSchema } from "@/validations/schemas.utility";

/**
 * GET    /api/messages/:conversationId?before=&after=&around=&limit=  — paginated history
 * PATCH  /api/messages/:messageId { text }                            — edit
 * DELETE /api/messages/:messageId?scope=me|everyone                   — delete
 */
export const GET = route(async (req, { id }) => {
  const me = await requireUser(req);
  const sp = req.nextUrl.searchParams;
  return ok(
    await listMessages(id, me._id, {
      before: sp.get("before") || undefined,
      after: sp.get("after") || undefined,
      around: sp.get("around") || undefined,
      limit: sp.get("limit") || undefined,
    })
  );
});

export const PATCH = route(async (req, { id }) => {
  const me = await requireUser(req);
  const { text } = await body(req, editMessageSchema);
  return ok(await editMessage(me._id, id, text), "Message edited");
});

export const DELETE = route(async (req, { id }) => {
  const me = await requireUser(req);
  const { scope } = deleteMessageSchema.parse({ scope: req.nextUrl.searchParams.get("scope") || "me" });
  await deleteMessage(me._id, id, scope);
  return ok(null, "Message deleted");
});
