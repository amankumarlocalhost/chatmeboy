import { body, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { createStatus, statusFeed } from "@/server/services/status.service";
import { statusCreateSchema } from "@/validations/schemas.utility";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await statusFeed(me._id));
});

export const POST = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`status:${me._id}`, 30, 60 * 60_000);
  const input = await body(req, statusCreateSchema);
  return ok(await createStatus(me, input), "Status posted", 201);
});
