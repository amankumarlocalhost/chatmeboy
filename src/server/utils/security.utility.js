import bcrypt from "bcryptjs";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "crypto";

const ROUNDS = 12;

/** @param {string} plain */
export const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);
/** @param {string} plain @param {string} hash */
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

export const randomToken = (bytes = 48) => randomBytes(bytes).toString("base64url");
/** @param {string} v */
export const sha256 = (v) => createHash("sha256").update(v).digest("hex");
export const randomOtp = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Constant-time string comparison. */
export function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

const cp = (n) => String.fromCharCode(n);
// Bidi override/isolate characters (U+202A–U+202E, U+2066–U+2069) can visually spoof text.
const BIDI_CONTROLS = new RegExp(`[${cp(0x202a)}-${cp(0x202e)}${cp(0x2066)}-${cp(0x2069)}]`, "g");

/**
 * React escapes text on render, so user text is stored verbatim except for
 * control characters and bidi overrides, which can break layouts or spoof text.
 */
export function cleanText(input, max = 4096) {
  return String(input ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(BIDI_CONTROLS, "")
    .trim()
    .slice(0, max);
}

/** Escape user input for safe use inside a RegExp. */
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
