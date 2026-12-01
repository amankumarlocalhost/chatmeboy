/**
 * Bridge so REST route handlers (bundled by Next) and the Socket.IO server
 * (server.js) share one io instance. Stored on globalThis because Next bundles
 * route modules separately from server.js.
 */
const g = globalThis;

/** @param {import('socket.io').Server|null} io */
export function setIO(io) {
  g.__cwIO = io;
}
/** @returns {import('socket.io').Server|null} */
export function getIO() {
  return g.__cwIO ?? null;
}

export const userRoom = (userId) => `user:${userId}`;
export const convRoom = (conversationId) => `conv:${conversationId}`;

export function emitToUser(userId, event, payload) {
  getIO()?.to(userRoom(String(userId))).emit(event, payload);
}

/** @param {string[]} userIds */
export function emitToUsers(userIds, event, payload) {
  const io = getIO();
  if (!io || !userIds.length) return;
  io.to(userIds.map((id) => userRoom(String(id)))).emit(event, payload);
}

export function joinUserSocketsTo(userId, room) {
  getIO()?.in(userRoom(String(userId))).socketsJoin(room);
}
export function removeUserSocketsFrom(userId, room) {
  getIO()?.in(userRoom(String(userId))).socketsLeave(room);
}
export function disconnectUser(userId) {
  getIO()?.in(userRoom(String(userId))).disconnectSockets(true);
}
