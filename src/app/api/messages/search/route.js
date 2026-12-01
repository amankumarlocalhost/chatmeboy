import { ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { searchMessages } from "@/server/services/message.service";

/** GET /api/messages/search?q=&conversationId= */
export const GET = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`msg-search:${me._id}`, 60, 60_000);
  const sp = req.nextUrl.searchParams;
  return ok(await searchMessages(me._id, sp.get("q") || "", sp.get("conversationId") || undefined));
});
