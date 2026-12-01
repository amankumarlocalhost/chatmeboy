/** Centralised, lazily-read environment configuration (server only). */

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable: ${name}`);
  return v;
}

function num(name, fallback) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function secret(name) {
  const s = required(name);
  if (s.length < 32) throw new Error(`${name} must be at least 32 characters`);
  return s;
}

export const config = {
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
  get mongoUri() {
    return required("MONGODB_URI");
  },
  get accessSecret() {
    return secret("JWT_ACCESS_SECRET");
  },
  get adminSecret() {
    return secret("ADMIN_JWT_SECRET");
  },
  get accessTtl() {
    return num("ACCESS_TOKEN_TTL_SECONDS", 900);
  },
  get refreshTtlDays() {
    return num("REFRESH_TOKEN_TTL_DAYS", 30);
  },
  get requirePhoneVerification() {
    return process.env.REQUIRE_PHONE_VERIFICATION === "true";
  },
  /** @returns {"twilio"|"console"|"none"} */
  get otpProvider() {
    return process.env.OTP_PROVIDER || "none";
  },
  get appUrl() {
    return process.env.APP_URL || "http://localhost:3000";
  },
  /** @returns {string[]} */
  get allowedOrigins() {
    const extra = (process.env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    return [new URL(this.appUrl).origin, ...extra];
  },
  limits: {
    get image() {
      return num("MAX_IMAGE_MB", 10) * 1024 * 1024;
    },
    get video() {
      return num("MAX_VIDEO_MB", 64) * 1024 * 1024;
    },
    get audio() {
      return num("MAX_AUDIO_MB", 16) * 1024 * 1024;
    },
    get document() {
      return num("MAX_DOCUMENT_MB", 25) * 1024 * 1024;
    },
  },
};
