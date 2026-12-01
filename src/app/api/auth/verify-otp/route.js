import { body, clientIp, ok, route, sessionMeta } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { setAuthCookies } from "@/server/utils/cookies.utility";
import { consumeOtp } from "@/server/services/otp.service";
import { createSession } from "@/server/services/auth.service";
import { User } from "@/server/models/index.model";
import { toMeDTO } from "@/server/services/serialize.service";
import { verifyOtpSchema } from "@/validations/schemas.utility";

/** Verifies the phone number and signs the user in. */
export const POST = route(async (req) => {
  rateLimit(`otp-verify:${clientIp(req)}`, 20, 15 * 60_000);
  const { phone, code } = await body(req, verifyOtpSchema);
  const user = await consumeOtp(phone, code, "verify");
  await User.updateOne({ _id: user._id }, { $set: { phoneVerified: true } });
  const fresh = await User.findById(user._id).lean();
  const res = ok({ user: toMeDTO(fresh) }, "Phone number verified");
  if (fresh.status === "active") setAuthCookies(res, await createSession(fresh._id, sessionMeta(req)));
  return res;
});
