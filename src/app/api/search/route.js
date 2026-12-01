import { ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { searchUsers } from "@/server/services/user.service";
import { searchMessages } from "@/server/services/message.service";

/**
 * Global search: people (new users by username/verified phone) and messages.
 * Conversations, contacts and groups the user already has are filtered client-side
 * from the already-loaded chat list, so only these two need the server.
 */
export const GET = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`global-search:${me._id}`, 60, 60_000);
  const q = (req.nextUrl.searchParams.get("q") || "").trim();
  if (q.length < 2) return ok({ users: [], messages: [] });
  const [users, messages] = await Promise.all([searchUsers(me._id, q), searchMessages(me._id, q)]);
  return ok({ users, messages });
});
