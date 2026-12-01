import { body, clientIp, ok, route, sessionMeta } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { setAuthCookies } from "@/server/utils/cookies.utility";
import { identifierQuery, loginUser } from "@/server/services/auth.service";
import { toMeDTO } from "@/server/services/serialize.service";
import { loginSchema } from "@/validations/schemas.utility";

/** Sign in with username (or phone number) + password. */
export const POST = route(async (req) => {
  const input = await body(req, loginSchema);
  const key = Object.values(identifierQuery(input.identifier))[0];
  rateLimit(`login:ip:${clientIp(req)}`, 20, 15 * 60_000, "Too many login attempts. Try again in a few minutes.");
  rateLimit(`login:id:${key}`, 8, 15 * 60_000, "Too many login attempts for this account. Try again later.");
  const { user, tokens } = await loginUser(input.identifier, input.password, sessionMeta(req));
  const res = ok({ user: toMeDTO(user.toObject()) }, "Logged in");
  setAuthCookies(res, tokens);
  return res;
});
