import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { setAdminCookie } from "@/server/utils/cookies.utility";
import { signAdminToken } from "@/server/utils/tokens.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { changeOwnAdminPassword } from "@/server/services/admin.service";
import { adminChangeOwnPasswordSchema } from "@/validations/schemas.utility";

export const POST = route(async (req) => {
  const actor = await requireAdmin(req);
  const { currentPassword, newPassword } = await body(req, adminChangeOwnPasswordSchema);
  const a = await changeOwnAdminPassword(actor, currentPassword, newPassword, clientIp(req));
  const res = ok(null, "Password changed");
  setAdminCookie(res, await signAdminToken({ sub: String(a._id), role: a.role, tv: a.tokenVersion }));
  return res;
});
