import { config } from "../config.utility.js";
import { User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { randomOtp, safeEqual, sha256 } from "../utils/security.utility.js";
import { hit } from "../utils/rate-limit.utility.js";

/**
 * SMS provider abstraction. Add a provider by implementing { name, send(to, body) }.
 * @typedef {{ name: string, send: (to: string, body: string) => Promise<void> }} SmsProvider
 */

/** @type {SmsProvider} */
const twilioProvider = {
  name: "twilio",
  async send(to, body) {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const token = process.env.TWILIO_AUTH_TOKEN;
    const from = process.env.TWILIO_FROM_NUMBER;
    if (!sid || !token || !from) throw ApiError.unavailable("Twilio is not fully configured");
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: "Basic " + Buffer.from(`${sid}:${token}`).toString("base64"),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: from, Body: body }),
    });
    if (!res.ok) {
      console.error("[otp] twilio error", res.status, await res.text().catch(() => ""));
      throw ApiError.unavailable("Could not send SMS right now. Please try again later.");
    }
  },
};

/** Development only: prints codes to the server log. */
const consoleProvider = {
  name: "console",
  async send(to, body) {
    console.log(`\n[otp:console] SMS to ${to}: ${body}\n`);
  },
};

/** @returns {SmsProvider|null} */
export function getSmsProvider() {
  if (config.otpProvider === "twilio") return twilioProvider;
  if (config.otpProvider === "console") {
    if (config.isProd) {
      console.error("[otp] OTP_PROVIDER=console is refused in production");
      return null;
    }
    return consoleProvider;
  }
  return null;
}

export const otpAvailable = () => getSmsProvider() !== null;

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const hashCode = (phone, code) => sha256(`${phone}:${code}`);

/** @param {string} phone @param {"verify"|"reset"} purpose */
export async function sendOtp(phone, purpose) {
  const provider = getSmsProvider();
  if (!provider) {
    throw ApiError.unavailable("Phone verification is not available: no SMS provider is configured on this server.");
  }
  if (!hit(`otp:min:${phone}`, 1, 60_000)) throw ApiError.tooMany("Please wait a minute before requesting another code");
  if (!hit(`otp:hour:${phone}`, 5, 3_600_000)) throw ApiError.tooMany("Too many codes requested. Try again later.");

  const user = await User.findOne({ phone }).select("_id phoneVerified status");
  // Never reveal whether the number is registered.
  if (!user || user.status !== "active") return { sent: true };
  if (purpose === "verify" && user.phoneVerified) throw ApiError.badRequest("This number is already verified");

  const code = randomOtp();
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        otp: { codeHash: hashCode(phone, code), purpose, expiresAt: new Date(Date.now() + OTP_TTL_MS), attempts: 0, sentAt: new Date() },
      },
    }
  );
  const label = purpose === "reset" ? "password reset" : "verification";
  await provider.send(phone, `Your ChatWave ${label} code is ${code}. It expires in 10 minutes.`);
  return { sent: true };
}

/** Verify and consume an OTP. Throws on any failure. */
export async function consumeOtp(phone, code, purpose) {
  const user = await User.findOne({ phone }).select("+otp");
  const otp = user?.otp;
  if (!user || !otp || otp.purpose !== purpose) throw ApiError.badRequest("Invalid or expired code");
  if (otp.expiresAt.getTime() < Date.now()) throw ApiError.badRequest("Code has expired. Request a new one.");
  if (otp.attempts >= MAX_ATTEMPTS) throw ApiError.tooMany("Too many attempts. Request a new code.");
  if (!safeEqual(otp.codeHash, hashCode(phone, code))) {
    await User.updateOne({ _id: user._id }, { $inc: { "otp.attempts": 1 } });
    throw ApiError.badRequest("Incorrect code");
  }
  await User.updateOne({ _id: user._id }, { $unset: { otp: 1 } });
  return user;
}
