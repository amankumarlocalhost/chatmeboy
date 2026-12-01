import { z } from "zod";
import { clientIp, ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { getGroupDetail, removeGroup } from "@/server/services/admin.service";
import { isId } from "@/server/services/conversation.service";
import { ApiError } from "@/server/utils/errors.utility";

export const GET = route(async (req, { id }) => {
  await requireAdmin(req);
  if (!isId(id)) throw ApiError.notFound("Group not found");
  return ok(await getGroupDetail(id));
});

/** Remove an inappropriate group (members lose access, history retained for audit). */
export const DELETE = route(async (req, { id }) => {
  const admin = await requireAdmin(req);
  if (!isId(id)) throw ApiError.notFound("Group not found");
  const reason = z.string().max(300).optional().parse(req.nextUrl.searchParams.get("reason") || undefined);
  await removeGroup(admin, id, clientIp(req), reason);
  return ok(null, "Group removed");
});
