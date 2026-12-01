import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { listMedia, listPinned } from "@/server/services/message.service";

/** GET /api/chats/:id/media?kind=media|docs|audio|pinned&before=<messageId> */
export const GET = route(async (req, { id }) => {
  const me = await requireUser(req);
  const sp = req.nextUrl.searchParams;
  const kind = sp.get("kind") || "media";
  if (kind === "pinned") return ok(await listPinned(me._id, id));
  return ok(await listMedia(me._id, id, kind, sp.get("before") || undefined));
});
