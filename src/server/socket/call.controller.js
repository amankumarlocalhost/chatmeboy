import { z } from "zod";
import { objectId } from "../../validations/schemas.utility.js";
import { Call } from "../models/index.model.js";
import { callerCard, createCall, getCallFor, markMissed, prepareCall } from "../services/call.service.js";
import { ApiError } from "../utils/errors.utility.js";
import { emitToUser, userRoom } from "./emitter.utility.js";
import { isUserOnline } from "./presence.controller.js";
import { on } from "./socket-helpers.utility.js";

const s = (id) => String(id);
const RING_TIMEOUT_MS = 45_000;
const ringTimers = new Map();

const sdp = z.object({ type: z.enum(["offer", "answer"]), sdp: z.string().max(20_000) });
const offerSchema = z.object({ conversationId: objectId, type: z.enum(["audio", "video"]), sdp });
const answerSchema = z.object({ callId: objectId, sdp });
const iceSchema = z.object({
  callId: objectId,
  candidate: z.object({
    candidate: z.string().max(2000),
    sdpMid: z.string().max(64).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
    usernameFragment: z.string().max(256).nullable().optional(),
  }),
});
const callIdSchema = z.object({ callId: objectId });

const peerOf = (call, userId) => (s(call.caller) === s(userId) ? s(call.callee) : s(call.caller));

async function finish(call, status) {
  clearTimeout(ringTimers.get(s(call._id)));
  ringTimers.delete(s(call._id));
  call.status = status;
  call.endedAt = new Date();
  if (call.answeredAt) call.duration = Math.round((call.endedAt - call.answeredAt) / 1000);
  await call.save();
}

/**
 * WebRTC signaling only — Socket.IO carries SDP and ICE candidates; audio/video
 * flows peer-to-peer (or via TURN) over WebRTC.
 * @param {import('socket.io').Socket} socket
 */
export function registerCallHandlers(socket) {
  const userId = socket.data.userId;
  const user = socket.data.user;

  on(socket, "call:offer", { schema: offerSchema, limit: [6, 30_000] }, async ({ conversationId, type, sdp: offer }) => {
    const { calleeId } = await prepareCall(userId, conversationId);
    const busy = await Call.exists({
      status: { $in: ["ringing", "ongoing"] },
      $or: [{ caller: calleeId }, { callee: calleeId }],
      createdAt: { $gte: new Date(Date.now() - 4 * 3600_000) },
    });
    const call = await createCall(userId, calleeId, conversationId, type);
    if (busy) {
      await finish(call, "missed");
      throw new ApiError(409, "User is on another call", "BUSY");
    }
    if (!(await isUserOnline(calleeId))) {
      await markMissed(call, user.fullName);
      throw new ApiError(404, "User is offline. They'll see a missed call.", "OFFLINE");
    }
    const from = await callerCard(userId, calleeId);
    emitToUser(calleeId, "call:incoming", { callId: s(call._id), conversationId, type, sdp: offer, from });
    const timer = setTimeout(async () => {
      ringTimers.delete(s(call._id));
      const fresh = await Call.findById(call._id);
      if (fresh?.status === "ringing") {
        await markMissed(fresh, user.fullName);
        emitToUser(userId, "call:ended", { callId: s(call._id), reason: "no_answer" });
        emitToUser(calleeId, "call:ended", { callId: s(call._id), reason: "missed" });
      }
    }, RING_TIMEOUT_MS);
    ringTimers.set(s(call._id), timer);
    return { callId: s(call._id) };
  });

  on(socket, "call:answer", { schema: answerSchema, limit: [10, 30_000] }, async ({ callId, sdp: answer }) => {
    const call = await getCallFor(callId, userId);
    if (s(call.callee) !== userId) throw ApiError.forbidden();
    if (call.status !== "ringing") throw ApiError.badRequest("Call is no longer available");
    clearTimeout(ringTimers.get(callId));
    ringTimers.delete(callId);
    call.status = "ongoing";
    call.answeredAt = new Date();
    await call.save();
    socket.data.activeCall = callId;
    emitToUser(s(call.caller), "call:accepted", { callId, sdp: answer });
    // Stop ringing on the callee's other tabs/devices.
    socket.to(userRoom(userId)).emit("call:ended", { callId, reason: "answered_elsewhere" });
    return { callId };
  });

  on(socket, "call:ice-candidate", { schema: iceSchema, limit: [200, 10_000] }, async ({ callId, candidate }) => {
    const call = await getCallFor(callId, userId);
    if (!["ringing", "ongoing"].includes(call.status)) return;
    emitToUser(peerOf(call, userId), "call:ice-candidate", { callId, candidate });
  });

  on(socket, "call:reject", { schema: callIdSchema, limit: [10, 30_000] }, async ({ callId }) => {
    const call = await getCallFor(callId, userId);
    if (s(call.callee) !== userId || call.status !== "ringing") return;
    await finish(call, "rejected");
    emitToUser(s(call.caller), "call:rejected", { callId });
    socket.to(userRoom(userId)).emit("call:ended", { callId, reason: "rejected" });
  });

  on(socket, "call:end", { schema: callIdSchema, limit: [10, 30_000] }, async ({ callId }) => {
    const call = await getCallFor(callId, userId);
    if (!["ringing", "ongoing"].includes(call.status)) return;
    const wasRinging = call.status === "ringing";
    if (wasRinging) await markMissed(call, user.fullName);
    await finish(call, wasRinging ? "missed" : "ended");
    socket.data.activeCall = null;
    emitToUser(peerOf(call, userId), "call:ended", { callId, reason: wasRinging ? "cancelled" : "ended", duration: call.duration });
    socket.to(userRoom(userId)).emit("call:ended", { callId, reason: "ended" });
  });
}

/** If a user's last socket drops mid-call, end the call for the peer. */
export async function endCallsForUser(userId) {
  const calls = await Call.find({ status: { $in: ["ringing", "ongoing"] }, $or: [{ caller: userId }, { callee: userId }] });
  for (const call of calls) {
    await finish(call, call.status === "ongoing" ? "ended" : "missed");
    emitToUser(peerOf(call, userId), "call:ended", { callId: s(call._id), reason: "disconnected" });
  }
}
