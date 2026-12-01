import { ok, route } from "@/server/utils/api.utility";
import { otpAvailable } from "@/server/services/otp.service";
import { cloudinaryReady } from "@/server/services/upload.service";
import { config } from "@/server/config.utility";

/** Public feature flags so the UI can be honest about what's configured. */
export const GET = route(async () =>
  ok({
    otpAvailable: otpAvailable(),
    requirePhoneVerification: config.requirePhoneVerification,
    uploadsAvailable: cloudinaryReady(),
    limits: {
      imageMB: Math.round(config.limits.image / 1048576),
      videoMB: Math.round(config.limits.video / 1048576),
      audioMB: Math.round(config.limits.audio / 1048576),
      documentMB: Math.round(config.limits.document / 1048576),
    },
  })
);
