import { body, ok, route, sessionMeta } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { setAuthCookies } from "@/server/utils/cookies.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { changePassword, createSession } from "@/server/services/auth.service";
import { changePasswordSchema } from "@/validations/schemas.utility";

/** Changing the password signs out every other session and issues a fresh one here. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(`chpw:${user._id}`, 5, 15 * 60_000);
  const { currentPassword, newPassword } = await body(req, changePasswordSchema);
  await changePassword(user._id, currentPassword, newPassword);
  const res = ok(null, "Password changed. Other devices were signed out.");
  setAuthCookies(res, await createSession(user._id, sessionMeta(req)));
  return res;
});
