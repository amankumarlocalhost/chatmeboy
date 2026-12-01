import { config } from "../config.utility.js";
import { RefreshSession, User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { hashPassword, randomToken, sha256, verifyPassword } from "../utils/security.utility.js";
import { signAccessToken } from "../utils/tokens.utility.js";

/** @typedef {{ ip?: string, userAgent?: string }} SessionMeta */
/** @typedef {{ accessToken: string, refreshToken: string }} Tokens */

// Keeps login timing similar whether or not the phone number exists.
let dummyHash = null;
const getDummyHash = () => (dummyHash ??= hashPassword(randomToken(12)));

/** @returns {Promise<Tokens>} */
export async function createSession(userId, meta = {}, family) {
  const refreshToken = randomToken();
  const fam = family || randomToken(16);
  await RefreshSession.create({
    user: userId,
    tokenHash: sha256(refreshToken),
    family: fam,
    ip: meta.ip?.slice(0, 64),
    userAgent: meta.userAgent?.slice(0, 300),
    expiresAt: new Date(Date.now() + config.refreshTtlDays * 86400_000),
  });
  const accessToken = await signAccessToken({ sub: String(userId), sid: fam });
  return { accessToken, refreshToken };
}

/**
 * Turn a login identifier into a query: "+14155552671" → phone, "alice" / "@alice" → username.
 * @param {string} identifier
 */
export function identifierQuery(identifier) {
  const raw = String(identifier).trim();
  const phone = raw.replace(/[\s()-]/g, "");
  if (/^\+[1-9]\d{6,14}$/.test(phone)) return { phone };
  return { username: raw.replace(/^@/, "").toLowerCase() };
}

export async function loginUser(identifier, password, meta) {
  const user = await User.findOne(identifierQuery(identifier)).select("+passwordHash");
  const valid = await verifyPassword(password, user?.passwordHash || (await getDummyHash()));
  if (!user || !valid) throw new ApiError(401, "Incorrect username/phone or password", "INVALID_CREDENTIALS");
  if (user.status !== "active") throw new ApiError(403, "This account has been suspended. Contact support.", "SUSPENDED");
  if (config.requirePhoneVerification && user.phone && !user.phoneVerified) {
    throw new ApiError(403, "Please verify your phone number first", "NEEDS_VERIFICATION");
  }
  return { user, tokens: await createSession(user._id, meta) };
}

/**
 * Refresh-token rotation with reuse detection: each refresh token works once.
 * Re-using a rotated token (outside a short grace window for concurrent tabs,
 * which share cookies) revokes the whole session family.
 */
export async function rotateSession(refreshToken, meta) {
  const session = await RefreshSession.findOne({ tokenHash: sha256(refreshToken) });
  if (!session) throw ApiError.unauthorized("Session not found");
  if (session.revokedAt) {
    const age = Date.now() - session.revokedAt.getTime();
    if (session.replacedBy && age < 20_000) throw ApiError.unauthorized("Session already refreshed");
    await RefreshSession.updateMany({ family: session.family, revokedAt: null }, { $set: { revokedAt: new Date() } });
    throw ApiError.unauthorized("Session revoked");
  }
  if (session.expiresAt.getTime() < Date.now()) throw ApiError.unauthorized("Session expired");

  const user = await User.findById(session.user).select("status");
  if (!user || user.status !== "active") {
    await RefreshSession.updateMany({ user: session.user }, { $set: { revokedAt: new Date() } });
    throw new ApiError(403, "Account unavailable", "SUSPENDED");
  }

  const next = await createSession(session.user, meta, session.family);
  // Atomic "use once": if two requests race, only one succeeds.
  const res = await RefreshSession.updateOne(
    { _id: session._id, revokedAt: null },
    { $set: { revokedAt: new Date(), replacedBy: sha256(next.refreshToken), lastUsedAt: new Date() } }
  );
  if (res.modifiedCount === 0) {
    await RefreshSession.deleteOne({ tokenHash: sha256(next.refreshToken) });
    throw ApiError.unauthorized("Session already refreshed");
  }
  return { ...next, userId: String(session.user) };
}

export async function revokeSession(refreshToken) {
  if (!refreshToken) return;
  await RefreshSession.updateOne({ tokenHash: sha256(refreshToken) }, { $set: { revokedAt: new Date() } });
}

export async function revokeAllSessions(userId) {
  await RefreshSession.updateMany({ user: userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function changePassword(userId, current, next) {
  const user = await User.findById(userId).select("+passwordHash");
  if (!user) throw ApiError.notFound();
  if (!(await verifyPassword(current, user.passwordHash))) throw ApiError.badRequest("Current password is incorrect");
  user.passwordHash = await hashPassword(next);
  await user.save();
  await revokeAllSessions(userId);
}

export async function resetPasswordWithOtp(user, newPassword) {
  await User.updateOne({ _id: user._id }, { $set: { passwordHash: await hashPassword(newPassword) } });
  await revokeAllSessions(user._id);
}
