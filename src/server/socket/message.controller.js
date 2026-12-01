import { z } from "zod";
import { deleteMessageSchema, editMessageSchema, objectId, sendMessageSchema } from "../../validations/schemas.utility.js";
import {
  deleteMessage,
  editMessage,
  markConversationRead,
  markDelivered,
  sendMessage,
} from "../services/message.service.js";
import { getMemberConversation } from "../services/conversation.service.js";
import { getGroupForConversation } from "../services/conversation.service.js";
import { markNotificationsRead } from "../services/notification.service.js";
import { ApiError } from "../utils/errors.utility.js";
import { convRoom } from "./emitter.utility.js";
import { on } from "./socket-helpers.utility.js";

const convPayload = z.object({ conversationId: objectId });

/**
 * Messaging, typing and room events. Identity is always socket.data.user —
 * any sender id in a payload is ignored.
 * @param {import('socket.io').Socket} socket
 */
export function registerMessageHandlers(socket) {
  const user = socket.data.user;
  const userId = socket.data.userId;

  // Rooms are only ever joined after a server-side membership check.
  const assertInRoom = async (conversationId) => {
    if (socket.rooms.has(convRoom(conversationId))) return;
    await getMemberConversation(conversationId, userId);
    socket.join(convRoom(conversationId));
  };

  on(socket, "user:online", { limit: [10, 10_000] }, async () => ({ userId }));

  on(socket, "conversation:join", { schema: convPayload, limit: [60, 10_000] }, async ({ conversationId }) => {
    await assertInRoom(conversationId);
    socket.data.activeConversation = conversationId;
    return { joined: conversationId };
  });

  on(socket, "conversation:leave", { schema: convPayload, limit: [60, 10_000] }, async ({ conversationId }) => {
    if (socket.data.activeConversation === conversationId) socket.data.activeConversation = null;
    return { left: conversationId };
  });

  on(socket, "group:join", { schema: convPayload, limit: [30, 10_000] }, async ({ conversationId }) => {
    const conv = await getMemberConversation(conversationId, userId);
    if (conv.conversationType !== "group") throw ApiError.badRequest("Not a group");
    const group = await getGroupForConversation(conv);
    if (!group || group.removedByAdmin) throw ApiError.notFound("Group not found");
    socket.join(convRoom(conversationId));
    return { joined: conversationId };
  });

  on(socket, "group:leave", { schema: convPayload, limit: [30, 10_000] }, async ({ conversationId }) => {
    // Stops receiving live room events (typing) on this socket; membership is unchanged.
    socket.leave(convRoom(conversationId));
    return { left: conversationId };
  });

  on(socket, "message:send", { schema: sendMessageSchema, limit: [30, 10_000] }, async (input) => {
    const { message, duplicate } = await sendMessage(user, input);
    // Explicit server confirmation event (in addition to the ack) for the sender's tabs.
    socket.emit("message:sent", { clientId: input.clientId, message, duplicate });
    return message;
  });

  on(socket, "message:delivered", { schema: z.object({ messageIds: z.array(objectId).min(1).max(200) }), limit: [120, 10_000] }, ({ messageIds }) =>
    markDelivered(userId, messageIds)
  );

  on(socket, "message:read", { schema: convPayload, limit: [60, 10_000] }, ({ conversationId }) => markConversationRead(userId, conversationId));

  on(socket, "message:edit", { schema: editMessageSchema.extend({ messageId: objectId }), limit: [20, 10_000] }, ({ messageId, text }) =>
    editMessage(userId, messageId, text)
  );

  on(socket, "message:delete", { schema: deleteMessageSchema.extend({ messageId: objectId }), limit: [30, 10_000] }, ({ messageId, scope }) =>
    deleteMessage(userId, messageId, scope)
  );

  const typing = (isTyping) => async ({ conversationId }) => {
    await assertInRoom(conversationId);
    socket.to(convRoom(conversationId)).emit("typing:update", { conversationId, userId, isTyping });
  };
  on(socket, "typing:start", { schema: convPayload, limit: [40, 10_000] }, typing(true));
  on(socket, "typing:stop", { schema: convPayload, limit: [40, 10_000] }, typing(false));

  on(
    socket,
    "notification:read",
    { schema: z.object({ ids: z.union([z.literal("all"), z.array(objectId).max(100)]) }), limit: [30, 10_000] },
    ({ ids }) => markNotificationsRead(userId, ids)
  );

  // Clear typing indicators when the socket goes away.
  socket.on("disconnecting", () => {
    for (const room of socket.rooms) {
      if (room.startsWith("conv:")) {
        socket.to(room).emit("typing:update", { conversationId: room.slice(5), userId, isTyping: false });
      }
    }
  });
}
