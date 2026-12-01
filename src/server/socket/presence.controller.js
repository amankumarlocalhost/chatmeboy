import { BlockedUser, Contact, User } from "../models/index.model.js";
import { peersOf } from "../services/conversation.service.js";
import { emitToUser, getIO, userRoom } from "./emitter.utility.js";

const s = (id) => String(id);
/** Local socket counts per user (fast path); cluster-wide checks use fetchSockets(). */
const localCounts = new Map();

/** Fan out an online/offline change to peers allowed to see it (privacy aware). */
async function broadcastPresence(userId, isOnline, lastSeen) {
  const [user, peers] = await Promise.all([User.findById(userId).select("privacy.lastSeen").lean(), peersOf(userId)]);
  if (!user || !peers.length) return;
  const level = user.privacy?.lastSeen || "everyone";
  if (level === "nobody") return;
  const [saved, blocks] = await Promise.all([
    level === "contacts" ? Contact.find({ owner: userId, contact: { $in: peers } }).select("contact").lean() : [],
    BlockedUser.find({ $or: [{ blocker: userId }, { blocked: userId }] }).select("blocker blocked").lean(),
  ]);
  const savedSet = new Set(saved.map((c) => s(c.contact)));
  const blocked = new Set(blocks.flatMap((b) => [s(b.blocker), s(b.blocked)]));
  const payload = { userId: s(userId), isOnline, lastSeen: lastSeen ? lastSeen.toISOString() : null };
  for (const peer of peers) {
    if (blocked.has(peer)) continue;
    if (level === "contacts" && !savedSet.has(peer)) continue;
    emitToUser(peer, "user:status", payload);
  }
}

export async function userConnected(userId) {
  const n = (localCounts.get(userId) || 0) + 1;
  localCounts.set(userId, n);
  if (n === 1) {
    await User.updateOne({ _id: userId }, { $set: { isOnline: true } });
    await broadcastPresence(userId, true, null);
  }
}

export async function userDisconnected(userId) {
  const n = Math.max((localCounts.get(userId) || 1) - 1, 0);
  if (n === 0) localCounts.delete(userId);
  else localCounts.set(userId, n);
  if (n > 0) return false;
  // Another node (Redis adapter) may still hold a socket for this user.
  const io = getIO();
  const remaining = io ? await io.in(userRoom(userId)).fetchSockets().catch(() => []) : [];
  if (remaining.length) return false;
  const lastSeen = new Date();
  await User.updateOne({ _id: userId }, { $set: { isOnline: false, lastSeen } });
  await broadcastPresence(userId, false, lastSeen);
  return true;
}

export async function isUserOnline(userId) {
  const io = getIO();
  if (!io) return false;
  const sockets = await io.in(userRoom(userId)).fetchSockets().catch(() => []);
  return sockets.length > 0;
}

/** On boot, nobody is connected yet — reset stale flags from a previous crash. */
export async function resetPresence() {
  await User.updateMany({ isOnline: true }, { $set: { isOnline: false, lastSeen: new Date() } });
}
