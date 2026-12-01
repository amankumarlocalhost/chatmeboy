import { clientIp, ok, route } from "@/server/utils/api.utility";
import { COOKIE, clearAdminCookie } from "@/server/utils/cookies.utility";
import { requireAdminToken } from "@/server/middleware/auth.middleware";
import { logAdminAction } from "@/server/services/admin.service";

export const POST = route(async (req) => {
  const admin = await requireAdminToken(req.cookies.get(COOKIE.admin)?.value).catch(() => null);
  if (admin) await logAdminAction(admin, "admin.logout", { ip: clientIp(req) });
  const res = ok(null, "Signed out");
  clearAdminCookie(res);
  return res;
});
