import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { resolveReport } from "@/server/services/admin.service";
import { isId } from "@/server/services/conversation.service";
import { ApiError } from "@/server/utils/errors.utility";
import { adminReportUpdateSchema } from "@/validations/schemas.utility";

export const PATCH = route(async (req, { id }) => {
  const admin = await requireAdmin(req);
  if (!isId(id)) throw ApiError.notFound("Report not found");
  const input = await body(req, adminReportUpdateSchema);
  return ok(await resolveReport(admin, id, input, clientIp(req)), "Report updated");
});
