import { Call, User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { USER_PUBLIC_FIELDS, loadRelations, toUserDTO } from "./serialize.service.js";
import { getMemberConversation, isBlockedBetween, isId } from "./conversation.service.js";
import { createNotification } from "./notification.service.js";

const s = (id) => String(id);

/** Validates a call request and returns the callee id. Direct chats only. */
export async function prepareCall(callerId, conversationId) {
  const conv = await getMemberConversation(conversationId, callerId);
  if (conv.conversationType !== "direct") throw ApiError.badRequest("Group calls are not supported");
  if (conv.disabled) throw ApiError.forbidden("This conversation is unavailable");
  const callee = conv.participants.map(s).find((p) => p !== s(callerId));
  if (!callee) throw ApiError.badRequest("Nobody to call");
  if (await isBlockedBetween(callerId, callee)) throw ApiError.forbidden("You can't call this user");
  return { conv, calleeId: callee };
}

export async function createCall(callerId, calleeId, conversationId, type) {
  return Call.create({ caller: callerId, callee: calleeId, conversation: conversationId, type, status: "ringing" });
}

export async function getCallFor(callId, userId) {
  if (!isId(s(callId))) throw ApiError.notFound("Call not found");
  const call = await Call.findById(callId);
  if (!call) throw ApiError.notFound("Call not found");
  if (s(call.caller) !== s(userId) && s(call.callee) !== s(userId)) throw ApiError.forbidden();
  return call;
}

export async function markMissed(call, callerName) {
  if (call.status !== "ringing") return;
  call.status = "missed";
  call.endedAt = new Date();
  await call.save();
  await createNotification(call.callee, {
    type: "call",
    title: "Missed call",
    body: `Missed ${call.type} call from ${callerName}`,
    data: { callId: s(call._id), conversationId: s(call.conversation) },
  });
}

export async function callerCard(userId, viewerId) {
  const u = await User.findById(userId).select(USER_PUBLIC_FIELDS).lean();
  const rel = await loadRelations(viewerId, [userId]);
  return u ? toUserDTO(u, rel) : null;
}

export async function listCalls(userId) {
  const rows = await Call.find({ $or: [{ caller: userId }, { callee: userId }] }).sort({ createdAt: -1 }).limit(100).lean();
  const peerIds = [...new Set(rows.map((c) => (s(c.caller) === s(userId) ? s(c.callee) : s(c.caller))))];
  const users = await User.find({ _id: { $in: peerIds } }).select(USER_PUBLIC_FIELDS).lean();
  const rel = await loadRelations(userId, peerIds);
  const map = new Map(users.map((u) => [s(u._id), toUserDTO(u, rel)]));
  return rows
    .map((c) => {
      const outgoing = s(c.caller) === s(userId);
      const peer = map.get(outgoing ? s(c.callee) : s(c.caller));
      if (!peer) return null;
      return {
        id: s(c._id),
        type: c.type,
        status: c.status,
        direction: outgoing ? "outgoing" : "incoming",
        peer,
        conversationId: s(c.conversation),
        duration: c.duration || 0,
        createdAt: new Date(c.createdAt).toISOString(),
      };
    })
    .filter(Boolean);
}

/** ICE servers for WebRTC (STUN + optional TURN). Served only to authenticated users. */
export function iceServers() {
  let servers = [];
  try {
    servers = JSON.parse(process.env.ICE_SERVERS || '[{"urls":"stun:stun.l.google.com:19302"}]');
  } catch {
    servers = [{ urls: "stun:stun.l.google.com:19302" }];
  }
  if (process.env.TURN_URLS) {
    servers.push({
      urls: process.env.TURN_URLS.split(",").map((u) => u.trim()),
      username: process.env.TURN_USERNAME,
      credential: process.env.TURN_CREDENTIAL,
    });
  }
  return servers;
}
