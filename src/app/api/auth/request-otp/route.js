import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { sendOtp } from "@/server/services/otp.service";
import { requestOtpSchema } from "@/validations/schemas.utility";

export const POST = route(async (req) => {
  rateLimit(`otp-req:${clientIp(req)}`, 10, 60 * 60_000);
  const { phone, purpose } = await body(req, requestOtpSchema);
  await sendOtp(phone, purpose);
  return ok({ sent: true }, "If the number is registered, a code has been sent.");
});
