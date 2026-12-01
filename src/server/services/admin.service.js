import {
  Admin,
  AdminActivityLog,
  BlockedUser,
  Contact,
  Conversation,
  Group,
  Message,
  Notification,
  RefreshSession,
  Report,
  Status,
  Upload,
  User,
  MEDIA_TYPES,
} from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { cleanText, escapeRegex, hashPassword, verifyPassword } from "../utils/security.utility.js";
import { signAdminToken } from "../utils/tokens.utility.js";
import { hit } from "../utils/rate-limit.utility.js";
import { disconnectUser, emitToUsers } from "../socket/emitter.utility.js";
import { revokeAllSessions } from "./auth.service.js";
import { destroyAsset } from "./upload.service.js";
import { pushConversation } from "./conversation.service.js";

const s = (id) => String(id);
const LOCK_AFTER = 5;
const LOCK_MS = 15 * 60 * 1000;

export async function logAdminAction(admin, action, { targetType, targetId, details, ip } = {}) {
  await AdminActivityLog.create({
    admin: admin?._id,
    adminUsername: admin?.username || "system",
    action,
    targetType,
    targetId: targetId ? s(targetId) : undefined,
    details: details?.slice(0, 2000),
    ip,
  });
}

export function toAdminDTO(a) {
  return {
    id: s(a._id),
    username: a.username,
    email: a.email || null,
    role: a.role,
    active: a.active,
    lastLoginAt: a.lastLoginAt ? new Date(a.lastLoginAt).toISOString() : null,
    createdAt: new Date(a.createdAt).toISOString(),
  };
}

/** Admin login with IP rate limiting and per-account lockout. */
export async function adminLogin(identifier, password, ip) {
  if (!hit(`admin-login:ip:${ip}`, 10, 15 * 60_000)) throw ApiError.tooMany("Too many login attempts. Try again in 15 minutes.");
  const admin = await Admin.findOne({ $or: [{ username: identifier }, { email: identifier }] }).select("+passwordHash");
  const generic = new ApiError(401, "Invalid credentials", "INVALID_CREDENTIALS");
  if (!admin) {
    await verifyPassword(password, "$2b$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv").catch(() => false);
    await logAdminAction(null, "admin.login_failed", { details: `unknown identifier`, ip });
    throw generic;
  }
  if (admin.lockedUntil && admin.lockedUntil.getTime() > Date.now()) {
    throw ApiError.tooMany("Account temporarily locked after failed attempts. Try again later.");
  }
  const valid = await verifyPassword(password, admin.passwordHash);
  if (!valid || !admin.active) {
    admin.failedLogins = (admin.failedLogins || 0) + 1;
    if (admin.failedLogins >= LOCK_AFTER) {
      admin.lockedUntil = new Date(Date.now() + LOCK_MS);
      admin.failedLogins = 0;
    }
    await admin.save();
    await logAdminAction(admin, "admin.login_failed", { ip, details: admin.active ? "bad password" : "inactive account" });
    throw generic;
  }
  admin.failedLogins = 0;
  admin.lockedUntil = undefined;
  admin.lastLoginAt = new Date();
  await admin.save();
  await logAdminAction(admin, "admin.login", { ip });
  const token = await signAdminToken({ sub: s(admin._id), role: admin.role, tv: admin.tokenVersion });
  return { admin: toAdminDTO(admin), token };
}

export async function dashboardStats() {
  const now = Date.now();
  const [totalUsers, activeUsers, onlineUsers, suspendedUsers, totalConversations, totalMessages, totalGroups, mediaUploads, openReports, reportedUsers, newUsers7d, messages24h] =
    await Promise.all([
      User.estimatedDocumentCount(),
      User.countDocuments({ status: "active", lastSeen: { $gte: new Date(now - 30 * 86400_000) } }),
      User.countDocuments({ isOnline: true }),
      User.countDocuments({ status: "suspended" }),
      Conversation.estimatedDocumentCount(),
      Message.estimatedDocumentCount(),
      Group.countDocuments({ removedByAdmin: false }),
      Upload.estimatedDocumentCount(),
      Report.countDocuments({ status: { $in: ["open", "reviewing"] } }),
      Report.distinct("targetUser", { targetUser: { $ne: null } }).then((r) => r.length),
      User.countDocuments({ createdAt: { $gte: new Date(now - 7 * 86400_000) } }),
      Message.countDocuments({ createdAt: { $gte: new Date(now - 86400_000) } }),
    ]);
  const signups = await User.aggregate([
    { $match: { createdAt: { $gte: new Date(now - 14 * 86400_000) } } },
    { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  return {
    totalUsers,
    activeUsers,
    onlineUsers,
    suspendedUsers,
    totalConversations,
    totalMessages,
    totalGroups,
    mediaUploads,
    openReports,
    reportedUsers,
    newUsers7d,
    messages24h,
    signups: signups.map((x) => ({ date: x._id, count: x.count })),
  };
}

/* ------------------------------- Users -------------------------------- */
function toAdminUserDTO(u, extra = {}) {
  return {
    id: s(u._id),
    fullName: u.fullName,
    username: u.username,
    phone: u.phone,
    phoneVerified: !!u.phoneVerified,
    verifiedBadge: !!u.verifiedBadge,
    avatarUrl: u.avatar?.url || null,
    status: u.status,
    suspendedReason: u.suspendedReason || null,
    isOnline: !!u.isOnline,
    lastSeen: u.lastSeen ? new Date(u.lastSeen).toISOString() : null,
    createdAt: new Date(u.createdAt).toISOString(),
    ...extra,
  };
}

export async function listUsers({ q, status, verified, page, limit }) {
  const filter = {};
  if (status === "active" || status === "suspended") filter.status = status;
  if (status === "online") filter.isOnline = true;
  if (verified === "yes") filter.phoneVerified = true;
  if (verified === "no") filter.phoneVerified = false;
  if (q) {
    const rx = escapeRegex(q);
    filter.$or = [{ username: { $regex: rx, $options: "i" } }, { fullName: { $regex: rx, $options: "i" } }, { phone: { $regex: rx } }];
  }
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return { items: items.map((u) => toAdminUserDTO(u)), total, page, pages: Math.ceil(total / limit) };
}

/** Admin-created user accounts (public sign-up is disabled). */
export async function createUserAccount(admin, input, ip) {
  const [usernameTaken, phoneTaken] = await Promise.all([
    User.exists({ username: input.username }),
    input.phone ? User.exists({ phone: input.phone }) : null,
  ]);
  if (usernameTaken) throw ApiError.conflict("That username is taken");
  if (phoneTaken) throw ApiError.conflict("That phone number is used by another account");
  const u = await User.create({
    fullName: cleanText(input.fullName, 60),
    username: input.username,
    ...(input.phone ? { phone: input.phone } : {}),
    passwordHash: await hashPassword(input.password),
  });
  await logAdminAction(admin, "user.create", { targetType: "User", targetId: u._id, details: u.username, ip });
  return toAdminUserDTO(u.toObject());
}

/** Set a new password for a user; signs them out everywhere. */
export async function resetUserPassword(admin, id, password, ip) {
  const u = await User.findById(id).select("username");
  if (!u) throw ApiError.notFound("User not found");
  await User.updateOne({ _id: u._id }, { $set: { passwordHash: await hashPassword(password) } });
  await revokeAllSessions(u._id);
  disconnectUser(s(u._id));
  await logAdminAction(admin, "user.reset_password", { targetType: "User", targetId: u._id, details: u.username, ip });
}

export async function getUserDetail(id) {
  const u = await User.findById(id).lean();
  if (!u) throw ApiError.notFound("User not found");
  const [messages, conversations, groups, reportsAgainst, reportsFiled, sessions] = await Promise.all([
    Message.countDocuments({ sender: id }),
    Conversation.countDocuments({ participants: id }),
    Conversation.countDocuments({ participants: id, conversationType: "group" }),
    Report.countDocuments({ targetUser: id }),
    Report.countDocuments({ reporter: id }),
    RefreshSession.countDocuments({ user: id, revokedAt: null, expiresAt: { $gt: new Date() } }),
  ]);
  return toAdminUserDTO(u, { about: u.about, stats: { messages, conversations, groups, reportsAgainst, reportsFiled, activeSessions: sessions } });
}

export async function updateUserStatus(admin, id, input, ip) {
  const u = await User.findById(id);
  if (!u) throw ApiError.notFound("User not found");
  const changes = [];
  if (input.status && input.status !== u.status) {
    u.status = input.status;
    u.suspendedReason = input.status === "suspended" ? input.reason || "Violation of terms" : undefined;
    changes.push(input.status === "suspended" ? "suspend" : "reactivate");
  }
  if (input.verifiedBadge !== undefined) {
    u.verifiedBadge = input.verifiedBadge;
    changes.push(`verifiedBadge=${input.verifiedBadge}`);
  }
  if (input.phoneVerified !== undefined) {
    u.phoneVerified = input.phoneVerified;
    changes.push(`phoneVerified=${input.phoneVerified}`);
  }
  await u.save();
  if (u.status === "suspended") {
    await revokeAllSessions(u._id);
    disconnectUser(s(u._id));
    await User.updateOne({ _id: u._id }, { $set: { isOnline: false, lastSeen: new Date() } });
  }
  await logAdminAction(admin, "user.update", { targetType: "User", targetId: u._id, details: `${u.username}: ${changes.join(", ")}${input.reason ? ` (${input.reason})` : ""}`, ip });
  return getUserDetail(id);
}

/** Permanently delete an account and its personal data. Messages already received by others remain, attributed to a deleted account. */
export async function deleteUser(admin, id, ip) {
  const u = await User.findById(id).lean();
  if (!u) throw ApiError.notFound("User not found");
  disconnectUser(s(u._id));
  const uploads = await Upload.find({ owner: u._id }).select("publicId resourceType").lean();
  const directConvs = await Conversation.find({ participants: u._id, conversationType: "direct" }).select("_id participants").lean();
  await Promise.all([
    RefreshSession.deleteMany({ user: u._id }),
    Contact.deleteMany({ $or: [{ owner: u._id }, { contact: u._id }] }),
    BlockedUser.deleteMany({ $or: [{ blocker: u._id }, { blocked: u._id }] }),
    Status.deleteMany({ user: u._id }),
    Notification.deleteMany({ user: u._id }),
    Conversation.updateMany({ _id: { $in: directConvs.map((c) => c._id) } }, { $set: { disabled: true } }),
  ]);
  // Leave all groups.
  const groupConvs = await Conversation.find({ participants: u._id, conversationType: "group" }).select("_id").lean();
  for (const c of groupConvs) {
    await Conversation.updateOne({ _id: c._id }, { $pull: { participants: u._id } });
    await Group.updateOne({ conversation: c._id }, { $pull: { admins: u._id } });
  }
  await User.deleteOne({ _id: u._id });
  for (const up of uploads) destroyAsset(up.publicId, up.resourceType);
  await Upload.deleteMany({ owner: u._id });
  for (const c of directConvs) {
    const others = c.participants.map(s).filter((p) => p !== s(u._id));
    await pushConversation(c._id, others).catch(() => {});
  }
  await logAdminAction(admin, "user.delete", { targetType: "User", targetId: u._id, details: `${u.username} (${u.phone})`, ip });
}

/* ------------------------------- Groups ------------------------------- */
export async function listGroups({ q, page, limit, includeRemoved }) {
  const filter = includeRemoved ? {} : { removedByAdmin: false };
  if (q) filter.name = { $regex: escapeRegex(q), $options: "i" };
  const [items, total] = await Promise.all([
    Group.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("owner", "fullName username").populate("conversation", "participants lastMessageAt").lean(),
    Group.countDocuments(filter),
  ]);
  return {
    items: items.map((g) => ({
      id: s(g._id),
      conversationId: s(g.conversation?._id),
      name: g.name,
      description: g.description,
      avatarUrl: g.avatar?.url || null,
      owner: g.owner ? { id: s(g.owner._id), fullName: g.owner.fullName, username: g.owner.username } : null,
      memberCount: g.conversation?.participants?.length || 0,
      lastActivity: g.conversation?.lastMessageAt ? new Date(g.conversation.lastMessageAt).toISOString() : null,
      removed: !!g.removedByAdmin,
      createdAt: new Date(g.createdAt).toISOString(),
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  };
}

export async function getGroupDetail(id) {
  const g = await Group.findById(id).populate("owner", "fullName username").lean();
  if (!g) throw ApiError.notFound("Group not found");
  const conv = await Conversation.findById(g.conversation).populate("participants", "fullName username avatar status").lean();
  const messages = await Message.countDocuments({ conversation: g.conversation });
  const reports = await Report.countDocuments({ group: g._id });
  return {
    id: s(g._id),
    name: g.name,
    description: g.description,
    avatarUrl: g.avatar?.url || null,
    owner: g.owner ? { id: s(g.owner._id), fullName: g.owner.fullName, username: g.owner.username } : null,
    removed: !!g.removedByAdmin,
    settings: g.settings,
    createdAt: new Date(g.createdAt).toISOString(),
    messages,
    reports,
    members: (conv?.participants || []).map((p) => ({
      id: s(p._id),
      fullName: p.fullName,
      username: p.username,
      avatarUrl: p.avatar?.url || null,
      isAdmin: (g.admins || []).some((a) => s(a) === s(p._id)),
    })),
  };
}

export async function removeGroup(admin, id, ip, reason) {
  const g = await Group.findById(id);
  if (!g) throw ApiError.notFound("Group not found");
  g.removedByAdmin = true;
  await g.save();
  const conv = await Conversation.findByIdAndUpdate(g.conversation, { $set: { disabled: true } }, { new: true }).lean();
  if (conv) {
    await pushConversation(conv._id, conv.participants.map(s));
    emitToUsers(conv.participants.map(s), "notification:new", {
      id: `group-removed-${s(g._id)}`,
      type: "system",
      title: "Group removed",
      body: `"${g.name}" was removed for violating the terms of service`,
      data: { conversationId: s(conv._id) },
      read: false,
      createdAt: new Date().toISOString(),
    });
  }
  await logAdminAction(admin, "group.remove", { targetType: "Group", targetId: g._id, details: `${g.name}${reason ? ` — ${reason}` : ""}`, ip });
}

/* ------------------------------- Reports ------------------------------ */
export async function listReports({ status, page, limit }) {
  const filter = status && status !== "all" ? { status } : {};
  const [items, total] = await Promise.all([
    Report.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("reporter", "fullName username")
      .populate("targetUser", "fullName username status")
      .populate("group", "name removedByAdmin")
      .lean(),
    Report.countDocuments(filter),
  ]);
  return {
    items: items.map((r) => ({
      id: s(r._id),
      reason: r.reason,
      details: r.details || "",
      status: r.status,
      reporter: r.reporter ? { id: s(r.reporter._id), fullName: r.reporter.fullName, username: r.reporter.username } : null,
      targetUser: r.targetUser
        ? { id: s(r.targetUser._id), fullName: r.targetUser.fullName, username: r.targetUser.username, status: r.targetUser.status }
        : null,
      group: r.group ? { id: s(r.group._id), name: r.group.name, removed: !!r.group.removedByAdmin } : null,
      messageId: r.message ? s(r.message) : null,
      messageSnapshot: r.messageSnapshot?.messageType
        ? { ...r.messageSnapshot, sentAt: r.messageSnapshot.sentAt ? new Date(r.messageSnapshot.sentAt).toISOString() : null }
        : null,
      resolution: r.resolution?.action ? { action: r.resolution.action, note: r.resolution.note, at: r.resolution.at } : null,
      createdAt: new Date(r.createdAt).toISOString(),
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  };
}

export async function resolveReport(admin, id, input, ip) {
  const r = await Report.findById(id);
  if (!r) throw ApiError.notFound("Report not found");
  const { action } = input;
  if (action === "suspend_user") {
    if (!r.targetUser) throw ApiError.badRequest("This report has no user to suspend");
    await updateUserStatus(admin, s(r.targetUser), { status: "suspended", reason: `Report: ${r.reason}` }, ip);
  } else if (action === "delete_message") {
    if (!r.message) throw ApiError.badRequest("This report has no message");
    const msg = await Message.findById(r.message);
    if (msg && !msg.deletedForEveryone) {
      const pid = msg.media?.publicId;
      const rt = msg.media?.resourceType;
      msg.deletedForEveryone = true;
      msg.text = "";
      msg.media = undefined;
      msg.reactions = [];
      await msg.save();
      if (pid) destroyAsset(pid, rt);
      const conv = await Conversation.findById(msg.conversation).select("participants").lean();
      if (conv) emitToUsers(conv.participants.map(s), "message:deleted", { conversationId: s(conv._id), messageId: s(msg._id), scope: "everyone" });
    }
  } else if (action === "remove_group") {
    if (!r.group) throw ApiError.badRequest("This report has no group");
    await removeGroup(admin, s(r.group), ip, `Report ${s(r._id)}`);
  }
  r.status = input.status;
  if (action !== "none" || input.status === "resolved" || input.status === "dismissed") {
    r.resolution = { action, note: input.note, by: admin._id, at: new Date() };
  }
  await r.save();
  await logAdminAction(admin, "report.update", { targetType: "Report", targetId: r._id, details: `status=${input.status} action=${action}${input.note ? ` note=${input.note}` : ""}`, ip });
  return { id: s(r._id), status: r.status };
}

/* ------------------------------- Admins ------------------------------- */
export async function listAdmins() {
  const rows = await Admin.find().sort({ createdAt: 1 }).lean();
  return rows.map(toAdminDTO);
}

export async function createAdmin(actor, input, ip) {
  if (actor.role === "moderator") throw ApiError.forbidden("Moderators can't create admin accounts");
  if (actor.role === "admin" && input.role !== "moderator") throw ApiError.forbidden("Admins can only create moderator accounts");
  const or = [{ username: input.username }];
  if (input.email) or.push({ email: input.email });
  const exists = await Admin.exists({ $or: or });
  if (exists) throw ApiError.conflict("An admin with that username or email already exists");
  const a = await Admin.create({
    username: input.username,
    ...(input.email ? { email: input.email } : {}),
    passwordHash: await hashPassword(input.password),
    role: input.role,
    createdBy: actor._id,
  });
  await logAdminAction(actor, "admin.create", { targetType: "Admin", targetId: a._id, details: `${a.username} (${a.role})`, ip });
  return toAdminDTO(a);
}

export async function resetAdminPassword(actor, id, password, ip) {
  const target = await Admin.findById(id);
  if (!target) throw ApiError.notFound("Admin not found");
  const self = s(target._id) === s(actor._id);
  if (!self && actor.role !== "superadmin") throw ApiError.forbidden("Only a superadmin can reset another admin's password");
  target.passwordHash = await hashPassword(password);
  target.tokenVersion += 1; // signs out every existing session of that admin
  target.failedLogins = 0;
  target.lockedUntil = undefined;
  await target.save();
  await logAdminAction(actor, "admin.reset_password", { targetType: "Admin", targetId: target._id, details: target.username, ip });
}

export async function changeOwnAdminPassword(actor, current, next, ip) {
  const a = await Admin.findById(actor._id).select("+passwordHash");
  if (!(await verifyPassword(current, a.passwordHash))) throw ApiError.badRequest("Current password is incorrect");
  a.passwordHash = await hashPassword(next);
  a.tokenVersion += 1;
  await a.save();
  await logAdminAction(actor, "admin.change_password", { targetType: "Admin", targetId: a._id, ip });
  return a;
}

export async function updateAdminAccount(actor, id, input, ip) {
  if (actor.role !== "superadmin") throw ApiError.forbidden("Only a superadmin can manage admin accounts");
  const target = await Admin.findById(id);
  if (!target) throw ApiError.notFound("Admin not found");
  if (s(target._id) === s(actor._id)) throw ApiError.badRequest("You can't change your own role or status");
  if (target.role === "superadmin") throw ApiError.forbidden("Superadmin accounts can't be modified here");
  if (input.active !== undefined) {
    target.active = input.active;
    if (!input.active) target.tokenVersion += 1;
  }
  if (input.role) target.role = input.role;
  await target.save();
  await logAdminAction(actor, "admin.update", { targetType: "Admin", targetId: target._id, details: JSON.stringify(input), ip });
  return toAdminDTO(target);
}

/** Permanently delete another admin account (superadmin only; never yourself or a superadmin). */
export async function deleteAdminAccount(actor, id, ip) {
  if (actor.role !== "superadmin") throw ApiError.forbidden("Only a superadmin can delete admin accounts");
  const target = await Admin.findById(id);
  if (!target) throw ApiError.notFound("Admin not found");
  if (s(target._id) === s(actor._id)) throw ApiError.badRequest("You can't delete your own account");
  if (target.role === "superadmin") throw ApiError.forbidden("Superadmin accounts can't be deleted");
  await target.deleteOne();
  await logAdminAction(actor, "admin.delete", { targetType: "Admin", targetId: target._id, details: `${target.username} (${target.role})`, ip });
}

export async function listActivityLogs({ q, page, limit }) {
  const filter = q ? { $or: [{ action: { $regex: escapeRegex(q), $options: "i" } }, { adminUsername: { $regex: escapeRegex(q), $options: "i" } }] } : {};
  const [items, total] = await Promise.all([
    AdminActivityLog.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AdminActivityLog.countDocuments(filter),
  ]);
  return {
    items: items.map((l) => ({
      id: s(l._id),
      adminUsername: l.adminUsername,
      action: l.action,
      targetType: l.targetType || null,
      targetId: l.targetId || null,
      details: l.details || "",
      ip: l.ip || null,
      createdAt: new Date(l.createdAt).toISOString(),
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
  };
}

export { MEDIA_TYPES };
