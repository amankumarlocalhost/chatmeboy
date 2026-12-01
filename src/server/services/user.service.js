import { BlockedUser, Contact, Conversation, Report, User, Group, Message } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { cleanText, escapeRegex } from "../utils/security.utility.js";
import { emitToUser } from "../socket/emitter.utility.js";
import { USER_PUBLIC_FIELDS, loadRelations, toMeDTO, toUserDTO } from "./serialize.service.js";
import { destroyAsset, ownedUpload } from "./upload.service.js";
import { isId, peersOf } from "./conversation.service.js";

const s = (id) => String(id);

async function toDTOs(users, viewerId) {
  const rel = await loadRelations(viewerId, users.map((u) => u._id));
  return users.map((u) => toUserDTO(u, rel));
}

/**
 * Search by username/name prefix, or exact verified phone number.
 * Suspended users and people who blocked the viewer are excluded.
 */
export async function searchUsers(viewerId, q) {
  const term = q.trim();
  if (term.length < 2) return [];
  const blockedMe = (await BlockedUser.find({ blocked: viewerId }).select("blocker").lean()).map((b) => b.blocker);
  const base = { _id: { $ne: viewerId, $nin: blockedMe }, status: "active" };
  let filter;
  const phone = term.replace(/[\s()-]/g, "");
  if (/^\+[1-9]\d{6,14}$/.test(phone)) filter = { ...base, phone, phoneVerified: true };
  else {
    const rx = escapeRegex(term.replace(/^@/, "").toLowerCase());
    filter = { ...base, $or: [{ username: { $regex: `^${rx}` } }, { fullName: { $regex: rx, $options: "i" } }] };
  }
  const users = await User.find(filter).select(USER_PUBLIC_FIELDS).limit(20).lean();
  return toDTOs(users, viewerId);
}

/**
 * Directory of everyone on this ChatWave server (accounts are admin-created, so
 * all users belong to the same organisation). Excludes the viewer, suspended
 * accounts and people who blocked the viewer. Privacy rules still apply to
 * photo/about/presence via toUserDTO.
 */
export async function listDirectory(viewerId, { page = 1, limit = 50 } = {}) {
  const blockedMe = (await BlockedUser.find({ blocked: viewerId }).select("blocker").lean()).map((b) => b.blocker);
  const filter = { _id: { $ne: viewerId, $nin: blockedMe }, status: "active" };
  const [users, total] = await Promise.all([
    User.find(filter).select(USER_PUBLIC_FIELDS).sort({ fullName: 1, username: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  return { items: await toDTOs(users, viewerId), total, page, pages: Math.ceil(total / limit) };
}

export async function getUserProfile(viewerId, userId) {
  if (!isId(s(userId))) throw ApiError.notFound("User not found");
  const u = await User.findOne({ _id: userId, status: "active" }).select(USER_PUBLIC_FIELDS).lean();
  if (!u) throw ApiError.notFound("User not found");
  const [dto] = await toDTOs([u], viewerId);
  // Groups in common
  const common = await Conversation.find({ conversationType: "group", disabled: false, participants: { $all: [viewerId, u._id] } })
    .populate("group", "name avatar")
    .select("group")
    .limit(20)
    .lean();
  return {
    ...dto,
    commonGroups: common.filter((c) => c.group).map((c) => ({ conversationId: s(c._id), name: c.group.name, avatarUrl: c.group.avatar?.url || null })),
  };
}

export async function listUsersByIds(viewerId, ids) {
  const users = await User.find({ _id: { $in: ids.filter((i) => isId(s(i))).slice(0, 100) }, status: "active" })
    .select(USER_PUBLIC_FIELDS)
    .lean();
  return toDTOs(users, viewerId);
}

export async function updateProfile(userId, input) {
  const user = await User.findById(userId);
  if (input.fullName !== undefined) user.fullName = cleanText(input.fullName, 60);
  if (input.about !== undefined) user.about = cleanText(input.about, 140);
  if (input.phone !== undefined && input.phone !== (user.phone || "")) {
    if (input.phone) {
      const taken = await User.exists({ phone: input.phone, _id: { $ne: userId } });
      if (taken) throw ApiError.conflict("That phone number is used by another account");
      user.phone = input.phone;
    } else {
      user.phone = undefined;
    }
    user.phoneVerified = false; // a new number must be verified again
  }
  if (input.avatarUploadId !== undefined) {
    const old = user.avatar?.publicId;
    if (input.avatarUploadId === null) user.avatar = undefined;
    else {
      const up = await ownedUpload(input.avatarUploadId, userId, ["avatar"]);
      user.avatar = { url: up.url, publicId: up.publicId };
    }
    if (old && old !== user.avatar?.publicId) destroyAsset(old, "image");
  }
  await user.save();
  await broadcastProfile(user);
  return toMeDTO(user.toObject());
}

/** Tell peers that a profile changed; each gets a privacy-filtered copy. */
export async function broadcastProfile(user) {
  const peers = await peersOf(user._id);
  if (!peers.length) return;
  const lean = await User.findById(user._id).select(USER_PUBLIC_FIELDS).lean();
  for (const peer of peers) {
    const rel = await loadRelations(peer, [user._id]);
    emitToUser(peer, "user:updated", toUserDTO(lean, rel));
  }
}

export async function updateSettings(userId, input) {
  const set = {};
  for (const section of ["privacy", "notifications", "appearance"]) {
    for (const [k, v] of Object.entries(input[section] || {})) set[`${section}.${k}`] = v;
  }
  const user = await User.findByIdAndUpdate(userId, { $set: set }, { new: true }).lean();
  if (input.privacy) await broadcastProfile(user);
  return toMeDTO(user);
}

/* ------------------------------ Contacts ------------------------------ */
export async function listContacts(userId) {
  const rows = await Contact.find({ owner: userId }).populate("contact", USER_PUBLIC_FIELDS + " status").lean();
  const users = rows.filter((r) => r.contact && r.contact.status === "active").map((r) => r.contact);
  const dtos = await toDTOs(users, userId);
  return dtos.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function addContact(userId, contactId) {
  if (!isId(s(contactId)) || s(contactId) === s(userId)) throw ApiError.badRequest("Invalid contact");
  const u = await User.findOne({ _id: contactId, status: "active" }).select("_id").lean();
  if (!u) throw ApiError.notFound("User not found");
  await Contact.updateOne({ owner: userId, contact: contactId }, { $setOnInsert: { owner: userId, contact: contactId } }, { upsert: true });
  const contact = await User.findById(contactId).select("_id").lean();
  // The added user may now see the owner's "My contacts"-restricted info.
  await broadcastProfile({ _id: userId });
  return getUserProfile(userId, contact._id);
}

export async function removeContact(userId, contactId) {
  await Contact.deleteOne({ owner: userId, contact: contactId });
  await broadcastProfile({ _id: userId });
}

/* ------------------------------- Blocking ------------------------------ */
export async function blockUser(userId, targetId) {
  if (!isId(s(targetId)) || s(targetId) === s(userId)) throw ApiError.badRequest("Invalid user");
  const exists = await User.exists({ _id: targetId });
  if (!exists) throw ApiError.notFound("User not found");
  await BlockedUser.updateOne({ blocker: userId, blocked: targetId }, { $setOnInsert: { blocker: userId, blocked: targetId } }, { upsert: true });
  emitToUser(s(targetId), "user:blocked", { userId: s(userId), blocked: true });
  await broadcastProfile({ _id: userId });
}

export async function unblockUser(userId, targetId) {
  await BlockedUser.deleteOne({ blocker: userId, blocked: targetId });
  emitToUser(s(targetId), "user:blocked", { userId: s(userId), blocked: false });
  await broadcastProfile({ _id: userId });
}

export async function listBlocked(userId) {
  const rows = await BlockedUser.find({ blocker: userId }).populate("blocked", USER_PUBLIC_FIELDS).lean();
  return toDTOs(rows.filter((r) => r.blocked).map((r) => r.blocked), userId);
}

/* -------------------------------- Reports ------------------------------ */
export async function createReport(userId, input) {
  const doc = { reporter: userId, reason: input.reason, details: cleanText(input.details || "", 1000) };
  if (input.messageId) {
    const msg = await Message.findById(input.messageId).lean();
    if (!msg) throw ApiError.notFound("Message not found");
    const member = await Conversation.exists({ _id: msg.conversation, participants: userId });
    if (!member) throw ApiError.forbidden();
    if (s(msg.sender) === s(userId)) throw ApiError.badRequest("You can't report your own message");
    doc.message = msg._id;
    doc.conversation = msg.conversation;
    doc.targetUser = msg.sender;
    doc.messageSnapshot = { text: msg.text, messageType: msg.messageType, mediaUrl: msg.media?.url, sentAt: msg.createdAt };
  }
  if (input.targetUserId) {
    if (s(input.targetUserId) === s(userId)) throw ApiError.badRequest("You can't report yourself");
    if (!(await User.exists({ _id: input.targetUserId }))) throw ApiError.notFound("User not found");
    doc.targetUser = doc.targetUser || input.targetUserId;
  }
  if (input.groupId) {
    const g = await Group.findOne({ $or: [{ _id: input.groupId }, { conversation: input.groupId }] }).lean();
    if (!g) throw ApiError.notFound("Group not found");
    doc.group = g._id;
    doc.conversation = doc.conversation || g.conversation;
  }
  const r = await Report.create(doc);
  return { id: s(r._id) };
}
