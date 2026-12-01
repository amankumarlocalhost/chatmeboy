import { Server } from "socket.io";
import { config } from "../config.utility.js";
import { COOKIE, parseCookieHeader } from "../utils/cookies.utility.js";
import { ApiError } from "../utils/errors.utility.js";
import { userFromAccessToken } from "../middleware/auth.middleware.js";
import { conversationIdsFor } from "../services/conversation.service.js";
import { markPendingDelivered } from "../services/message.service.js";
import { convRoom, setIO, userRoom } from "./emitter.utility.js";
import { resetPresence, userConnected, userDisconnected } from "./presence.controller.js";
import { registerMessageHandlers } from "./message.controller.js";
import { endCallsForUser, registerCallHandlers } from "./call.controller.js";

/**
 * Create the Socket.IO server on an existing HTTP server.
 * @param {import('http').Server} httpServer
 * @param {{ redisUrl?: string }} [opts]
 */
export async function initSocketServer(httpServer, opts = {}) {
  const io = new Server(httpServer, {
    path: "/socket.io",
    cors: { origin: config.allowedOrigins, credentials: true },
    maxHttpBufferSize: 256 * 1024, // media goes through HTTP uploads, never sockets
    pingInterval: 20_000,
    pingTimeout: 20_000,
    connectionStateRecovery: { maxDisconnectionDuration: 2 * 60_000, skipMiddlewares: false },
  });

  if (opts.redisUrl) {
    const { createAdapter } = await import("@socket.io/redis-adapter");
    const { createClient } = await import("redis");
    const pub = createClient({ url: opts.redisUrl });
    const sub = pub.duplicate();
    pub.on("error", (e) => console.error("[redis] pub error:", e.message));
    sub.on("error", (e) => console.error("[redis] sub error:", e.message));
    await Promise.all([pub.connect(), sub.connect()]);
    io.adapter(createAdapter(pub, sub));
    console.log("[socket] Redis adapter enabled");
  }

  // Authenticate every connection from the HTTP-only access-token cookie.
  io.use(async (socket, next) => {
    try {
      const origin = socket.handshake.headers.origin;
      if (origin && !config.allowedOrigins.includes(origin)) {
        const host = socket.handshake.headers.host;
        if (!host || new URL(origin).host !== host) throw ApiError.forbidden("Origin not allowed");
      }
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const user = await userFromAccessToken(cookies[COOKIE.access]);
      socket.data.userId = String(user._id);
      socket.data.user = { _id: user._id, fullName: user.fullName, username: user.username };
      next();
    } catch (err) {
      const e = new Error(err instanceof ApiError ? err.message : "Authentication failed");
      e.data = { code: err instanceof ApiError ? err.code : "UNAUTHORIZED" };
      next(e);
    }
  });

  io.on("connection", async (socket) => {
    const userId = socket.data.userId;
    try {
      socket.join(userRoom(userId));
      if (!socket.recovered) {
        const convIds = await conversationIdsFor(userId);
        for (const id of convIds) socket.join(convRoom(id));
      }
      registerMessageHandlers(socket);
      registerCallHandlers(socket);
      await userConnected(userId);
      markPendingDelivered(userId).catch((e) => console.error("[socket] pending delivery failed:", e.message));
      socket.emit("session:ready", { userId, recovered: socket.recovered });
    } catch (err) {
      console.error("[socket] connection setup failed:", err);
      socket.emit("error:event", { event: "connection", message: "Connection setup failed" });
    }

    socket.on("disconnect", async () => {
      try {
        const offline = await userDisconnected(userId);
        if (offline) await endCallsForUser(userId);
      } catch (err) {
        console.error("[socket] disconnect handling failed:", err.message);
      }
    });
  });

  setIO(io);
  // Single node: no one is connected at boot, so clear stale flags from a crash.
  // (With Redis, other nodes may hold live sockets, so leave flags alone.)
  if (!opts.redisUrl) await resetPresence().catch(() => {});
  return io;
}
