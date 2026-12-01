import mongoose from "mongoose";
import { BlockedUser, Conversation, Group, User, directKeyOf } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { USER_PUBLIC_FIELDS, loadRelations, toConversationDTO } from "./serialize.service.js";
import { convRoom, emitToUser, joinUserSocketsTo } from "../socket/emitter.utility.js";

const s = (id) => String(id);
export const isId = (v) => typeof v === "string" && mongoose.Types.ObjectId.isValid(v) && /^[a-f0-9]{24}$/i.test(v);

export const CONVERSATION_POPULATE = [
  { path: "participants", select: USER_PUBLIC_FIELDS },
  { path: "group" },
  { path: "lastMessage" },
];

/** Load a conversation only if the user is a participant (authorization check). */
export async function getMemberConversation(conversationId, userId) {
  if (!isId(String(conversationId))) throw ApiError.notFound("Conversation not found");
  const c = await Conversation.findOne({ _id: conversationId, participants: userId }).lean();
  if (!c) throw ApiError.notFound("Conversation not found");
  return c;
}

export async function isBlockedBetween(a, b) {
  return !!(await BlockedUser.exists({ $or: [{ blocker: a, blocked: b }, { blocker: b, blocked: a }] }));
}

/** Serialise populated conversations for one viewer. */
export async function serializeConversations(convs, viewerId) {
  const v = s(viewerId);
  const others = new Set();
  for (const c of convs) for (const p of c.participants) others.add(s(p._id));
  const rel = await loadRelations(v, [...others]);
  return convs.map((c) => {
    const me = c.participants.find((p) => s(p._id) === v);
    return toConversationDTO(c, rel, me?.privacy);
  });
}

export async function listConversations(viewerId) {
  const convs = await Conversation.find({ participants: viewerId, hiddenFor: { $ne: viewerId } })
    .sort({ lastMessageAt: -1 })
    .limit(1000)
    .populate(CONVERSATION_POPULATE)
    .lean();
  return serializeConversations(convs, viewerId);
}

export async function getConversationDTO(conversationId, viewerId) {
  const c = await Conversation.findOne({ _id: conversationId, participants: viewerId })
    .populate(CONVERSATION_POPULATE)
    .lean();
  if (!c) throw ApiError.notFound("Conversation not found");
  return (await serializeConversations([c], viewerId))[0];
}

/** Push a fresh, per-viewer conversation snapshot to each user's sockets. */
export async function pushConversation(conversationId, userIds, event = "conversation:upsert") {
  const c = await Conversation.findById(conversationId).populate(CONVERSATION_POPULATE).lean();
  if (!c) return;
  await Promise.all(
    userIds.map(async (uid) => {
      if (!c.participants.some((p) => s(p._id) === s(uid))) return;
      const [dto] = await serializeConversations([c], uid);
      joinUserSocketsTo(uid, convRoom(s(c._id)));
      emitToUser(uid, event, dto);
    })
  );
}

/** Race-safe get-or-create of the single direct conversation between two users. */
export async function getOrCreateDirect(viewerId, otherId) {
  if (s(viewerId) === s(otherId)) throw ApiError.badRequest("You can't start a chat with yourself");
  const other = await User.findById(otherId).select("status").lean();
  if (!other || other.status !== "active") throw ApiError.notFound("User not found");
  const key = directKeyOf(viewerId, otherId);
  let conv;
  try {
    conv = await Conversation.findOneAndUpdate(
      { directKey: key },
      {
        $setOnInsert: {
          conversationType: "direct",
          directKey: key,
          participants: [viewerId, otherId],
          createdBy: viewerId,
          lastMessageAt: new Date(),
        },
        $pull: { hiddenFor: viewerId },
      },
      { upsert: true, new: true }
    );
  } catch (err) {
    if (err?.code !== 11000) throw err;
    conv = await Conversation.findOneAndUpdate({ directKey: key }, { $pull: { hiddenFor: viewerId } }, { new: true });
  }
  // Both users' live sockets join the room so typing indicators work immediately.
  joinUserSocketsTo(s(viewerId), convRoom(s(conv._id)));
  joinUserSocketsTo(s(otherId), convRoom(s(conv._id)));
  return getConversationDTO(conv._id, viewerId);
}

const MUTE_DURATIONS = { "8h": 8 * 3600_000, "1w": 7 * 86400_000 };

/** Per-user chat preferences: archive, pin, mute, clear. */
export async function updateChatPrefs(conversationId, userId, input) {
  const conv = await getMemberConversation(conversationId, userId);
  const update = {};
  const add = {};
  const pull = {};
  if (input.archived === true) add.archivedBy = userId;
  if (input.archived === false) pull.archivedBy = userId;
  if (input.pinned === true) {
    const pinnedCount = await Conversation.countDocuments({ participants: userId, pinnedBy: userId });
    if (pinnedCount >= 3 && !(conv.pinnedBy || []).some((u) => s(u) === s(userId))) {
      throw ApiError.badRequest("You can only pin up to 3 chats");
    }
    add.pinnedBy = userId;
  }
  if (input.pinned === false) pull.pinnedBy = userId;
  if (input.clear) {
    update.$set = { ...(update.$set || {}), [`clearedAt.${s(userId)}`]: new Date(), [`unreadCounts.${s(userId)}`]: 0 };
  }
  if (Object.keys(add).length) update.$addToSet = add;
  if (Object.keys(pull).length) update.$pull = pull;
  if (Object.keys(update).length) await Conversation.updateOne({ _id: conv._id }, update);

  if (input.muted !== undefined) {
    await Conversation.updateOne({ _id: conv._id }, { $pull: { mutedBy: { user: userId } } });
    if (input.muted) {
      const until = input.muted === "always" ? null : new Date(Date.now() + MUTE_DURATIONS[input.muted]);
      await Conversation.updateOne({ _id: conv._id }, { $push: { mutedBy: { user: userId, until } } });
    }
  }
  const dto = await getConversationDTO(conv._id, userId);
  emitToUser(s(userId), "conversation:upsert", dto); // sync user's other tabs
  return dto;
}

/** "Delete chat" for a direct conversation: clear history and hide it for this user only. */
export async function deleteChatForMe(conversationId, userId) {
  const conv = await getMemberConversation(conversationId, userId);
  if (conv.conversationType === "group") throw ApiError.badRequest("Exit the group before deleting it");
  await Conversation.updateOne(
    { _id: conv._id },
    {
      $addToSet: { hiddenFor: userId },
      $pull: { pinnedBy: userId, archivedBy: userId },
      $set: { [`clearedAt.${s(userId)}`]: new Date(), [`unreadCounts.${s(userId)}`]: 0 },
    }
  );
  emitToUser(s(userId), "conversation:removed", { conversationId: s(conv._id) });
}

/** Ids of every conversation the user belongs to (for socket room joins & search scoping). */
export async function conversationIdsFor(userId) {
  const rows = await Conversation.find({ participants: userId }).select("_id").lean();
  return rows.map((r) => s(r._id));
}

/** Users who share at least one conversation with userId (presence fan-out). */
export async function peersOf(userId) {
  const rows = await Conversation.find({ participants: userId, disabled: false }).select("participants").limit(2000).lean();
  const out = new Set();
  for (const r of rows) for (const p of r.participants) if (s(p) !== s(userId)) out.add(s(p));
  return [...out];
}

export async function getGroupForConversation(conv) {
  if (conv.conversationType !== "group") return null;
  return Group.findOne({ conversation: conv._id }).lean();
}
