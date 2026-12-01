import mongoose from "mongoose";
import { Admin, User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { COOKIE } from "../utils/cookies.utility.js";
import { verifyAccessToken, verifyAdminToken } from "../utils/tokens.utility.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(v);

/**
 * Authenticate a user by access token. Identity always comes from the verified
 * token, never from client-supplied ids.
 * @param {string|undefined} token
 */
export async function userFromAccessToken(token) {
  if (!token) throw ApiError.unauthorized();
  const claims = await verifyAccessToken(token);
  if (!claims || !isId(claims.sub)) throw ApiError.unauthorized("Session expired");
  const user = await User.findById(claims.sub).lean();
  if (!user) throw ApiError.unauthorized("Account not found");
  if (user.status !== "active") throw new ApiError(403, "Your account is suspended", "SUSPENDED");
  return user;
}

/** @param {import('next/server').NextRequest} req */
export function requireUser(req) {
  return userFromAccessToken(req.cookies.get(COOKIE.access)?.value);
}

const ROLE_RANK = { moderator: 1, admin: 2, superadmin: 3 };

/** Admin auth is independent of user auth: separate cookie, secret and collection. */
export async function requireAdminToken(token, minRole = "moderator") {
  if (!token) throw ApiError.unauthorized("Admin authentication required");
  const claims = await verifyAdminToken(token);
  if (!claims || !isId(claims.sub)) throw ApiError.unauthorized("Admin session expired");
  const admin = await Admin.findById(claims.sub).lean();
  if (!admin || !admin.active || admin.tokenVersion !== claims.tv) {
    throw ApiError.unauthorized("Admin session is no longer valid");
  }
  if (ROLE_RANK[admin.role] < ROLE_RANK[minRole]) throw ApiError.forbidden("Insufficient admin role");
  return admin;
}

/** @param {import('next/server').NextRequest} req */
export function requireAdmin(req, minRole = "moderator") {
  return requireAdminToken(req.cookies.get(COOKIE.admin)?.value, minRole);
}
