import { body, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { createReport } from "@/server/services/user.service";
import { reportSchema } from "@/validations/schemas.utility";

export const POST = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`report:${me._id}`, 10, 60 * 60_000);
  const input = await body(req, reportSchema);
  return ok(await createReport(me._id, input), "Report submitted. Our moderators will review it.", 201);
});
