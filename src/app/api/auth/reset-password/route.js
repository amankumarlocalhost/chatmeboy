import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { clearAuthCookies } from "@/server/utils/cookies.utility";
import { consumeOtp } from "@/server/services/otp.service";
import { resetPasswordWithOtp } from "@/server/services/auth.service";
import { resetPasswordSchema } from "@/validations/schemas.utility";

export const POST = route(async (req) => {
  rateLimit(`reset:${clientIp(req)}`, 10, 15 * 60_000);
  const { phone, code, password } = await body(req, resetPasswordSchema);
  const user = await consumeOtp(phone, code, "reset");
  await resetPasswordWithOtp(user, password);
  const res = ok(null, "Password updated. Please sign in.");
  clearAuthCookies(res);
  return res;
});
