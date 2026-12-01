import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { sendOtp } from "@/server/services/otp.service";
import { forgotPasswordSchema } from "@/validations/schemas.utility";

export const POST = route(async (req) => {
  rateLimit(`forgot:${clientIp(req)}`, 10, 60 * 60_000);
  const { phone } = await body(req, forgotPasswordSchema);
  await sendOtp(phone, "reset");
  // Same response whether or not the number exists (prevents account enumeration).
  return ok({ sent: true }, "If an account exists for this number, a reset code has been sent.");
});
