import { ok, route } from "@/server/utils/api.utility";
import { COOKIE, clearAuthCookies } from "@/server/utils/cookies.utility";
import { revokeSession } from "@/server/services/auth.service";

export const POST = route(async (req) => {
  await revokeSession(req.cookies.get(COOKIE.refresh)?.value);
  const res = ok(null, "Logged out");
  clearAuthCookies(res);
  return res;
});
