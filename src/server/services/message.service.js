import { Conversation, Message, Upload, User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { cleanText, escapeRegex } from "../utils/security.utility.js";
import { emitToUser, emitToUsers } from "../socket/emitter.utility.js";
import { toMessageDTO } from "./serialize.service.js";
import {
  conversationIdsFor,
  getGroupForConversation,
  getMemberConversation,
  isBlockedBetween,
  isId,
  pushConversation,
} from "./conversation.service.js";
import { createNotification } from "./notification.service.js";
import { destroyAsset } from "./upload.service.js";

const s = (id) => String(id);
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_EVERYONE_WINDOW_MS = 48 * 60 * 60 * 1000;
const MAX_PINNED = 3;
const REPLY_POPULATE = { path: "replyTo", select: "sender messageType text deletedForEveryone media" };

const others = (conv, userId) => conv.participants.map(s).filter((p) => p !== s(userId));

/** Throws if the user may not post in this conversation. */
export async function assertCanSend(conv, userId) {
  if (conv.disabled) throw ApiError.forbidden("This conversation is no longer available");
  if (conv.conversationType === "direct") {
    const [other] = others(conv, userId);
    if (other && (await isBlockedBetween(userId, other))) {
      throw new ApiError(403, "You can't send messages in this chat (blocked)", "BLOCKED");
    }
    return null;
  }
  const group = await getGroupForConversation(conv);
  if (!group || group.removedByAdmin) throw ApiError.forbidden("This group is no longer available");
  if (group.settings?.onlyAdminsCanSend && !group.admins.some((a) => s(a) === s(userId))) {
    throw new ApiError(403, "Only admins can send messages to this group", "ADMINS_ONLY");
  }
  return group;
}

/** Per-recipient DTO + fan-out of message:new. */
function broadcastNew(conv, msg) {
  const ids = conv.participants.map(s);
  for (const uid of ids) emitToUser(uid, "message:new", { message: toMessageDTO(msg, uid) });
}

/**
 * Persist a message, then fan it out. Idempotent on (sender, clientId): a retry
 * after a reconnect returns the already-stored message instead of a duplicate.
 * @returns {Promise<{message: object, duplicate: boolean}>}
 */
export async function sendMessage(user, input) {
  const userId = s(user._id);
  const existing = await Message.findOne({ sender: userId, clientId: input.clientId }).populate(REPLY_POPULATE).lean();
  if (existing) return { message: toMessageDTO(existing, userId), duplicate: true };

  const conv = await getMemberConversation(input.conversationId, userId);
  await assertCanSend(conv, userId);

  const doc = {
    conversation: conv._id,
    sender: userId,
    clientId: input.clientId,
    messageType: input.type,
    text: cleanText(input.text || "", 4096),
  };

  if (input.type !== "text") {
    const upload = await Upload.findOne({ _id: input.uploadId, owner: userId }).lean();
    if (!upload) throw ApiError.badRequest("Attachment not found");
    const compatible =
      input.type === upload.kind || (["audio", "voice"].includes(input.type) && ["audio", "voice"].includes(upload.kind));
    if (!compatible) throw ApiError.badRequest("Attachment type mismatch");
    doc.media = {
      upload: upload._id,
      url: upload.url,
      publicId: upload.publicId,
      resourceType: upload.resourceType,
      mimeType: upload.mimeType,
      size: upload.size,
      name: upload.name,
      width: upload.width,
      height: upload.height,
      duration: input.duration ?? upload.duration,
      waveform: input.type === "voice" ? input.waveform : undefined,
      thumbnailUrl: upload.resourceType === "video" ? upload.url.replace(/\.[a-z0-9]+$/i, ".jpg") : undefined,
    };
  }

  if (input.replyTo) {
    const ok = await Message.exists({ _id: input.replyTo, conversation: conv._id });
    if (!ok) throw ApiError.badRequest("The message you replied to no longer exists");
    doc.replyTo = input.replyTo;
  }
  if (input.mentions?.length && conv.conversationType === "group") {
    const members = new Set(conv.participants.map(s));
    doc.mentions = [...new Set(input.mentions)].filter((m) => members.has(m) && m !== userId);
  }

  let msg;
  try {
    msg = await Message.create(doc);
  } catch (err) {
    if (err?.code === 11000) {
      const dup = await Message.findOne({ sender: userId, clientId: input.clientId }).populate(REPLY_POPULATE).lean();
      if (dup) return { message: toMessageDTO(dup, userId), duplicate: true };
    }
    throw err;
  }

  const recipients = others(conv, userId);
  const inc = Object.fromEntries(recipients.map((r) => [`unreadCounts.${r}`, 1]));
  await Conversation.updateOne(
    { _id: conv._id },
    { $set: { lastMessage: msg._id, lastMessageAt: msg.createdAt }, $inc: inc, $pull: { hiddenFor: { $in: conv.participants } } }
  );

  const full = await Message.findById(msg._id).populate(REPLY_POPULATE).lean();
  // Recipients that had hidden this chat need the full conversation object again.
  const hidden = (conv.hiddenFor || []).map(s);
  if (hidden.length) await pushConversation(conv._id, hidden);
  broadcastNew(conv, full);

  if (doc.mentions?.length) {
    const group = await getGroupForConversation(conv);
    await Promise.all(
      doc.mentions.map((m) =>
        createNotification(m, {
          type: "mention",
          title: `${user.fullName} mentioned you`,
          body: `in ${group?.name || "a group"}`,
          data: { conversationId: s(conv._id), messageId: s(msg._id) },
        })
      )
    );
  }
  return { message: toMessageDTO(full, userId), duplicate: false };
}

/**
 * Cursor pagination, newest first from the DB, returned oldest→newest.
 * @param {{before?: string, after?: string, around?: string, limit?: number}} opts
 */
export async function listMessages(conversationId, userId, opts = {}) {
  const conv = await getMemberConversation(conversationId, userId);
  const limit = Math.min(Math.max(Number(opts.limit) || 40, 1), 100);
  const base = { conversation: conv._id, deletedFor: { $ne: userId } };
  const cleared = conv.clearedAt?.[s(userId)] ?? (conv.clearedAt instanceof Map ? conv.clearedAt.get(s(userId)) : undefined);
  const floor = cleared ? { createdAt: { $gt: new Date(cleared) } } : {};
  const me = await User.findById(userId).select("privacy").lean();
  const hideRead = me?.privacy?.readReceipts === false && conv.conversationType === "direct";

  const cursorOf = async (id) => (isId(id) ? Message.findOne({ _id: id, conversation: conv._id }).select("createdAt").lean() : null);
  const older = (c) => ({ $or: [{ createdAt: { $lt: c.createdAt } }, { createdAt: c.createdAt, _id: { $lt: c._id } }] });
  const newer = (c) => ({ $or: [{ createdAt: { $gt: c.createdAt } }, { createdAt: c.createdAt, _id: { $gt: c._id } }] });
  const q = (extra) => ({ $and: [base, floor, extra] });

  let rows;
  let hasMoreBefore = false;
  let hasMoreAfter = false;
  if (opts.around) {
    const c = await cursorOf(opts.around);
    if (!c) throw ApiError.notFound("Message not found");
    const half = Math.floor(limit / 2);
    const [before, target, after] = await Promise.all([
      Message.find(q(older(c))).sort({ createdAt: -1, _id: -1 }).limit(half + 1).populate(REPLY_POPULATE).lean(),
      Message.find(q({ _id: c._id })).populate(REPLY_POPULATE).lean(),
      Message.find(q(newer(c))).sort({ createdAt: 1, _id: 1 }).limit(half + 1).populate(REPLY_POPULATE).lean(),
    ]);
    hasMoreBefore = before.length > half;
    hasMoreAfter = after.length > half;
    rows = [...before.slice(0, half).reverse(), ...target, ...after.slice(0, half)];
  } else if (opts.after) {
    const c = await cursorOf(opts.after);
    if (!c) throw ApiError.notFound("Message not found");
    const r = await Message.find(q(newer(c))).sort({ createdAt: 1, _id: 1 }).limit(limit + 1).populate(REPLY_POPULATE).lean();
    hasMoreAfter = r.length > limit;
    rows = r.slice(0, limit);
  } else {
    const c = opts.before ? await cursorOf(opts.before) : null;
    const r = await Message.find(q(c ? older(c) : {}))
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .populate(REPLY_POPULATE)
      .lean();
    hasMoreBefore = r.length > limit;
    rows = r.slice(0, limit).reverse();
  }
  return {
    messages: rows.map((m) => toMessageDTO(m, s(userId), { hideRead })),
    hasMoreBefore,
    hasMoreAfter,
  };
}

/** Recompute aggregate delivery status for group messages. */
function aggregateStatus(m, participantCount) {
  const needed = participantCount - 1;
  if ((m.readBy || []).length >= needed) return "read";
  if ((m.deliveredTo || []).length >= needed) return "delivered";
  return "sent";
}

async function emitStatusChanges(changed) {
  // changed: Map<senderId, Map<conversationId, {ids:[], status}>>
  const bySender = new Map();
  for (const c of changed) {
    const key = `${c.sender}|${c.conversationId}|${c.status}`;
    if (!bySender.has(key)) bySender.set(key, { ...c, messageIds: [] });
    bySender.get(key).messageIds.push(c.id);
  }
  const senders = [...new Set(changed.map((c) => c.sender))];
  const users = await User.find({ _id: { $in: senders } }).select("privacy.readReceipts").lean();
  const receiptsOff = new Set(users.filter((u) => u.privacy?.readReceipts === false).map((u) => s(u._id)));
  for (const ev of bySender.values()) {
    const event = ev.status === "read" ? "message:read" : "message:delivered";
    if (event === "message:read" && receiptsOff.has(ev.sender) && ev.direct) {
      emitToUser(ev.sender, "message:delivered", { conversationId: ev.conversationId, messageIds: ev.messageIds, status: "delivered" });
      continue;
    }
    emitToUser(ev.sender, event, { conversationId: ev.conversationId, messageIds: ev.messageIds, status: ev.status });
  }
}

/** Client acknowledged receipt of messages (double grey tick). */
export async function markDelivered(userId, messageIds) {
  const ids = [...new Set(messageIds.filter(isId))].slice(0, 200);
  if (!ids.length) return;
  const convIds = await conversationIdsFor(userId);
  const filter = { _id: { $in: ids }, conversation: { $in: convIds }, sender: { $ne: userId }, "deliveredTo.user": { $ne: userId } };
  const at = new Date();
  const res = await Message.updateMany(filter, { $push: { deliveredTo: { user: userId, at } } });
  if (!res.modifiedCount) return;
  const msgs = await Message.find({ _id: { $in: ids }, sender: { $ne: userId }, deliveryStatus: "sent" })
    .select("conversation sender deliveredTo readBy deliveryStatus")
    .lean();
  const convs = await Conversation.find({ _id: { $in: [...new Set(msgs.map((m) => s(m.conversation)))] } })
    .select("participants conversationType")
    .lean();
  const convMap = new Map(convs.map((c) => [s(c._id), c]));
  const changed = [];
  for (const m of msgs) {
    const c = convMap.get(s(m.conversation));
    if (!c) continue;
    const status = c.conversationType === "direct" ? "delivered" : aggregateStatus(m, c.participants.length);
    if (status !== "sent") {
      await Message.updateOne({ _id: m._id, deliveryStatus: "sent" }, { $set: { deliveryStatus: status } });
      changed.push({ id: s(m._id), sender: s(m.sender), conversationId: s(m.conversation), status, direct: c.conversationType === "direct" });
    }
  }
  if (changed.length) await emitStatusChanges(changed);
}

/** Mark everything in a conversation as read by userId (blue ticks, unread reset). */
export async function markConversationRead(userId, conversationId) {
  const conv = await getMemberConversation(conversationId, userId);
  await Conversation.updateOne({ _id: conv._id }, { $set: { [`unreadCounts.${s(userId)}`]: 0 } });
  emitToUser(s(userId), "conversation:read", { conversationId: s(conv._id) });

  const me = await User.findById(userId).select("privacy.readReceipts").lean();
  // Read receipts off: in direct chats the sender is not told. Groups always send receipts (WhatsApp semantics).
  if (conv.conversationType === "direct" && me?.privacy?.readReceipts === false) {
    await markDeliveredInConversation(userId, conv);
    return;
  }
  const filter = { conversation: conv._id, sender: { $ne: userId }, "readBy.user": { $ne: userId }, deletedForEveryone: false };
  const pending = await Message.find(filter).sort({ createdAt: -1 }).limit(500).select("sender deliveredTo readBy").lean();
  if (!pending.length) return;
  const at = new Date();
  const ids = pending.map((m) => m._id);
  await Message.updateMany({ _id: { $in: ids } }, { $push: { readBy: { user: userId, at } } });
  await Message.updateMany({ _id: { $in: ids }, "deliveredTo.user": { $ne: userId } }, { $push: { deliveredTo: { user: userId, at } } });

  const changed = [];
  if (conv.conversationType === "direct") {
    await Message.updateMany({ _id: { $in: ids } }, { $set: { deliveryStatus: "read" } });
    for (const m of pending) changed.push({ id: s(m._id), sender: s(m.sender), conversationId: s(conv._id), status: "read", direct: true });
  } else {
    const updated = await Message.find({ _id: { $in: ids } }).select("sender deliveredTo readBy deliveryStatus").lean();
    for (const m of updated) {
      const status = aggregateStatus(m, conv.participants.length);
      if (status !== m.deliveryStatus) {
        await Message.updateOne({ _id: m._id }, { $set: { deliveryStatus: status } });
        changed.push({ id: s(m._id), sender: s(m.sender), conversationId: s(conv._id), status, direct: false });
      }
    }
  }
  if (changed.length) await emitStatusChanges(changed);
}

/** When a user comes online, everything waiting for them is now delivered. */
export async function markPendingDelivered(userId) {
  const convIds = await conversationIdsFor(userId);
  if (!convIds.length) return;
  const ids = await Message.find({
    conversation: { $in: convIds },
    sender: { $ne: userId },
    deliveryStatus: "sent",
    "deliveredTo.user": { $ne: userId },
  })
    .sort({ createdAt: -1 })
    .limit(200)
    .distinct("_id");
  if (ids.length) await markDelivered(userId, ids.map(s));
}

async function markDeliveredInConversation(userId, conv) {
  const ids = await Message.find({ conversation: conv._id, sender: { $ne: userId }, deliveryStatus: "sent" })
    .sort({ createdAt: -1 })
    .limit(200)
    .distinct("_id");
  await markDelivered(userId, ids.map(s));
}

async function loadOwnMessage(messageId, userId) {
  if (!isId(messageId)) throw ApiError.notFound("Message not found");
  const msg = await Message.findById(messageId);
  if (!msg) throw ApiError.notFound("Message not found");
  const conv = await getMemberConversation(s(msg.conversation), userId);
  return { msg, conv };
}

function broadcastUpdate(conv, msg) {
  const lean = msg.toObject ? msg.toObject() : msg;
  for (const uid of conv.participants.map(s)) {
    emitToUser(uid, "message:updated", { message: toMessageDTO(lean, uid) });
  }
}

export async function editMessage(userId, messageId, text) {
  const { msg, conv } = await loadOwnMessage(messageId, userId);
  if (s(msg.sender) !== s(userId)) throw ApiError.forbidden("You can only edit your own messages");
  if (msg.deletedForEveryone) throw ApiError.badRequest("Message was deleted");
  if (msg.messageType !== "text" && msg.messageType !== "image" && msg.messageType !== "video") {
    throw ApiError.badRequest("This message can't be edited");
  }
  if (Date.now() - msg.createdAt.getTime() > EDIT_WINDOW_MS) throw ApiError.badRequest("Messages can only be edited within 15 minutes");
  msg.text = cleanText(text, 4096);
  msg.editedAt = new Date();
  await msg.save();
  await msg.populate(REPLY_POPULATE);
  broadcastUpdate(conv, msg);
  return toMessageDTO(msg.toObject(), s(userId));
}

export async function deleteMessage(userId, messageId, scope) {
  const { msg, conv } = await loadOwnMessage(messageId, userId);
  if (scope === "me") {
    await Message.updateOne({ _id: msg._id }, { $addToSet: { deletedFor: userId } });
    emitToUser(s(userId), "message:deleted", { conversationId: s(conv._id), messageId: s(msg._id), scope: "me" });
    return;
  }
  if (s(msg.sender) !== s(userId)) throw ApiError.forbidden("You can only delete your own messages for everyone");
  if (Date.now() - msg.createdAt.getTime() > DELETE_EVERYONE_WINDOW_MS) {
    throw ApiError.badRequest("Messages older than 48 hours can only be deleted for you");
  }
  const publicId = msg.media?.publicId;
  const resourceType = msg.media?.resourceType;
  await Message.updateOne(
    { _id: msg._id },
    { $set: { deletedForEveryone: true, text: "", reactions: [], pinned: false }, $unset: { media: 1, mentions: 1 } }
  );
  if (publicId) {
    // Forwarded copies share the asset — only destroy it when nothing else references it.
    const stillUsed = await Message.exists({ "media.publicId": publicId, _id: { $ne: msg._id } });
    if (!stillUsed) destroyAsset(publicId, resourceType).catch(() => {});
  }
  emitToUsers(conv.participants.map(s), "message:deleted", { conversationId: s(conv._id), messageId: s(msg._id), scope: "everyone" });
}

export async function reactToMessage(userId, messageId, emoji) {
  const { msg, conv } = await loadOwnMessage(messageId, userId);
  if (msg.deletedForEveryone || msg.messageType === "system") throw ApiError.badRequest("Can't react to this message");
  await Message.updateOne({ _id: msg._id }, { $pull: { reactions: { user: userId } } });
  if (emoji) await Message.updateOne({ _id: msg._id }, { $push: { reactions: { user: userId, emoji, at: new Date() } } });
  const fresh = await Message.findById(msg._id).populate(REPLY_POPULATE).lean();
  broadcastUpdate(conv, fresh);
  return toMessageDTO(fresh, s(userId));
}

export async function setMessageFlags(userId, messageId, { starred, pinned }) {
  const { msg, conv } = await loadOwnMessage(messageId, userId);
  if (msg.deletedForEveryone) throw ApiError.badRequest("Message was deleted");
  if (starred !== undefined) {
    await Message.updateOne({ _id: msg._id }, starred ? { $addToSet: { starredBy: userId } } : { $pull: { starredBy: userId } });
  }
  if (pinned !== undefined) {
    if (conv.conversationType === "group") {
      const group = await getGroupForConversation(conv);
      const isAdmin = group?.admins.some((a) => s(a) === s(userId));
      if (group?.settings?.onlyAdminsCanEditInfo && !isAdmin) throw ApiError.forbidden("Only admins can pin messages in this group");
    }
    if (pinned) {
      const current = await Message.find({ conversation: conv._id, pinned: true }).sort({ pinnedAt: 1 }).select("_id").lean();
      if (current.length >= MAX_PINNED) {
        const oldest = current[0];
        await Message.updateOne({ _id: oldest._id }, { $set: { pinned: false } });
        const o = await Message.findById(oldest._id).populate(REPLY_POPULATE).lean();
        broadcastUpdate(conv, o);
      }
      await Message.updateOne({ _id: msg._id }, { $set: { pinned: true, pinnedAt: new Date(), pinnedBy: userId } });
    } else {
      await Message.updateOne({ _id: msg._id }, { $set: { pinned: false }, $unset: { pinnedAt: 1, pinnedBy: 1 } });
    }
  }
  const fresh = await Message.findById(msg._id).populate(REPLY_POPULATE).lean();
  if (pinned !== undefined) broadcastUpdate(conv, fresh);
  else emitToUser(s(userId), "message:updated", { message: toMessageDTO(fresh, s(userId)) });
  return toMessageDTO(fresh, s(userId));
}

export async function forwardMessage(user, messageId, conversationIds) {
  const userId = s(user._id);
  const { msg } = await loadOwnMessage(messageId, userId);
  if (msg.deletedForEveryone || msg.messageType === "system") throw ApiError.badRequest("This message can't be forwarded");
  const results = [];
  for (const cid of [...new Set(conversationIds)]) {
    const conv = await getMemberConversation(cid, userId);
    await assertCanSend(conv, userId);
    const created = await Message.create({
      conversation: conv._id,
      sender: userId,
      messageType: msg.messageType,
      text: msg.text,
      media: msg.media ? msg.media.toObject() : undefined,
      forwarded: true,
      forwardedFrom: msg._id,
    });
    const inc = Object.fromEntries(others(conv, userId).map((r) => [`unreadCounts.${r}`, 1]));
    await Conversation.updateOne(
      { _id: conv._id },
      { $set: { lastMessage: created._id, lastMessageAt: created.createdAt }, $inc: inc, $pull: { hiddenFor: { $in: conv.participants } } }
    );
    const full = await Message.findById(created._id).lean();
    broadcastNew(conv, full);
    results.push(toMessageDTO(full, userId));
  }
  return results;
}

/** Search text within one conversation, or across all of the user's conversations. */
export async function searchMessages(userId, q, conversationId) {
  const term = q.trim().slice(0, 100);
  if (term.length < 2) return [];
  if (conversationId) {
    const conv = await getMemberConversation(conversationId, userId);
    const rows = await Message.find({
      conversation: conv._id,
      deletedFor: { $ne: userId },
      deletedForEveryone: false,
      text: { $regex: escapeRegex(term), $options: "i" },
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return rows.map((m) => toMessageDTO(m, s(userId)));
  }
  const convIds = await conversationIdsFor(userId);
  const rows = await Message.find({
    $text: { $search: term },
    conversation: { $in: convIds },
    deletedFor: { $ne: userId },
    deletedForEveryone: false,
  })
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();
  return rows.map((m) => toMessageDTO(m, s(userId)));
}

export async function listMedia(userId, conversationId, kind = "media", before) {
  const conv = await getMemberConversation(conversationId, userId);
  const types = kind === "docs" ? ["document"] : kind === "audio" ? ["audio", "voice"] : ["image", "video"];
  const filter = { conversation: conv._id, messageType: { $in: types }, deletedForEveryone: false, deletedFor: { $ne: userId } };
  if (before && isId(before)) filter._id = { $lt: before };
  const rows = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(60).lean();
  return rows.map((m) => toMessageDTO(m, s(userId)));
}

export async function listStarred(userId) {
  const convIds = await conversationIdsFor(userId);
  const rows = await Message.find({ starredBy: userId, conversation: { $in: convIds }, deletedForEveryone: false })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return rows.map((m) => toMessageDTO(m, s(userId)));
}

export async function listPinned(userId, conversationId) {
  const conv = await getMemberConversation(conversationId, userId);
  const rows = await Message.find({ conversation: conv._id, pinned: true, deletedForEveryone: false }).sort({ pinnedAt: -1 }).lean();
  return rows.map((m) => toMessageDTO(m, s(userId)));
}

/** Create a system message (group events) and fan it out. */
export async function createSystemMessage(conv, actorId, action, targets = [], meta) {
  const msg = await Message.create({
    conversation: conv._id,
    sender: actorId,
    messageType: "system",
    text: "",
    system: { action, actor: actorId, targets, meta },
    deliveryStatus: "read",
  });
  await Conversation.updateOne({ _id: conv._id }, { $set: { lastMessage: msg._id, lastMessageAt: msg.createdAt } });
  const fresh = await Conversation.findById(conv._id).select("participants").lean();
  broadcastNew(fresh, msg.toObject());
  return msg;
}
