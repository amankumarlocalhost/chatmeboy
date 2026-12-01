import { clientIp, ok, route, sessionMeta, toErrorResponse } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { COOKIE, clearAuthCookies, setAuthCookies } from "@/server/utils/cookies.utility";
import { rotateSession } from "@/server/services/auth.service";
import { ApiError } from "@/server/utils/errors.utility";

export const POST = route(async (req) => {
  rateLimit(`refresh:${clientIp(req)}`, 60, 60_000);
  const token = req.cookies.get(COOKIE.refresh)?.value;
  try {
    if (!token) throw ApiError.unauthorized("No session");
    const tokens = await rotateSession(token, sessionMeta(req));
    const res = ok({ refreshed: true }, "Session refreshed");
    setAuthCookies(res, tokens);
    return res;
  } catch (err) {
    const res = toErrorResponse(err);
    // A concurrent tab already rotated: keep cookies (they are the new ones).
    if (!(err instanceof ApiError && err.message === "Session already refreshed")) clearAuthCookies(res);
    return res;
  }
});
