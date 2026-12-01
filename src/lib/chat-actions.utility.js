"use client";
import { toast } from "sonner";
import { useChatStore } from "@/store/use-chat-store.hook";
import { api, uploadFile } from "./api-client.utility";
import { emitAck, getSocket } from "./socket-client.utility";
import { newClientId } from "./format.utility";

const store = () => useChatStore.getState();
const pendingUploads = new Map(); // clientId -> AbortController

/** Load the newest page of a conversation (or around a message for search jumps). */
export async function loadMessages(conversationId, { around } = {}) {
  store().setMessagesLoading(conversationId, true);
  try {
    const qs = around ? `?around=${around}&limit=50` : "?limit=40";
    const page = await api(`/api/messages/${conversationId}${qs}`);
    store().setMessagesPage(conversationId, page, "replace");
  } catch (e) {
    store().setMessagesLoading(conversationId, false);
    toast.error(e.message);
  }
}

export async function loadOlder(conversationId) {
  const bucket = store().messages[conversationId];
  if (!bucket?.hasMoreBefore || bucket.loading) return 0;
  const first = bucket.items.find((m) => !String(m.id).startsWith("tmp_"));
  if (!first) return 0;
  store().setMessagesLoading(conversationId, true);
  try {
    const page = await api(`/api/messages/${conversationId}?before=${first.id}&limit=40`);
    store().setMessagesPage(conversationId, page, "prepend");
    return page.messages.length;
  } catch (e) {
    store().setMessagesLoading(conversationId, false);
    toast.error(e.message);
    return 0;
  }
}

export async function loadNewer(conversationId) {
  const bucket = store().messages[conversationId];
  if (!bucket?.hasMoreAfter || bucket.loading) return;
  const last = [...bucket.items].reverse().find((m) => !String(m.id).startsWith("tmp_"));
  if (!last) return;
  const page = await api(`/api/messages/${conversationId}?after=${last.id}&limit=50`);
  store().setMessagesPage(conversationId, page, "append");
}

/**
 * Optimistic send: the bubble appears instantly as "pending"; the server ack
 * (after MongoDB persistence) swaps in the real message. On failure it becomes
 * "failed" with a retry that re-uses the same clientId (idempotent server-side).
 */
export async function sendMessage({ conversationId, type = "text", text = "", file, kind, replyTo, mentions, waveform, duration }) {
  const me = store().me;
  const clientId = newClientId();
  const localPreview = file ? URL.createObjectURL(file) : undefined;
  const optimistic = {
    id: `tmp_${clientId}`,
    clientId,
    conversationId,
    senderId: me.id,
    type,
    text,
    media: file ? { url: localPreview, mimeType: file.type, size: file.size, name: file.name, duration, waveform, resourceType: type === "image" ? "image" : type === "document" ? "raw" : "video" } : null,
    replyTo: replyTo ? { id: replyTo.id, senderId: replyTo.senderId, type: replyTo.type, text: replyTo.text || replyTo.media?.name || "", deleted: false } : null,
    forwarded: false,
    mentions: mentions || [],
    reactions: [],
    status: file ? "uploading" : "pending",
    progress: 0,
    edited: false,
    deletedForEveryone: false,
    starred: false,
    pinned: false,
    system: null,
    createdAt: new Date().toISOString(),
    localPreview,
    retry: null,
  };
  store().addMessage(optimistic);
  store().setReplyTo(conversationId, null);

  const payload = { conversationId, clientId, type, text, replyTo: replyTo?.id, mentions: mentions?.length ? mentions : undefined, waveform, duration };

  if (file) {
    const ctrl = new AbortController();
    pendingUploads.set(clientId, ctrl);
    try {
      const upload = await uploadFile(file, kind || type, {
        signal: ctrl.signal,
        onProgress: (p) => store().patchMessageByClientId(conversationId, clientId, { progress: p }),
      });
      payload.uploadId = upload.id;
      store().patchMessageByClientId(conversationId, clientId, { status: "pending", progress: 100 });
    } catch (e) {
      pendingUploads.delete(clientId);
      if (e.code === "ABORTED") return store().removeLocalMessage(conversationId, clientId);
      store().patchMessageByClientId(conversationId, clientId, { status: "failed", error: e.message, retry: null });
      toast.error(e.message);
      return;
    }
    pendingUploads.delete(clientId);
  }
  return deliver(payload);
}

/**
 * Prefer the socket; fall back to REST when the socket isn't connected (e.g.
 * serverless hosts like Vercel) or times out. Both paths share the same
 * idempotent server code, so a retry can never create a duplicate.
 */
async function viaSocketOrRest(event, payload, rest) {
  if (getSocket().connected) {
    try {
      return await emitAck(event, payload, 8000);
    } catch (e) {
      if (e.code !== "TIMEOUT") throw e;
    }
  }
  return rest();
}

async function deliver(payload) {
  const { conversationId, clientId } = payload;
  try {
    const msg = await viaSocketOrRest("message:send", payload, () => api("/api/messages", { method: "POST", body: payload }));
    store().addMessage(msg);
  } catch (e) {
    store().patchMessageByClientId(conversationId, clientId, { status: "failed", error: e.message, retry: payload });
    if (e.code === "BLOCKED" || e.code === "ADMINS_ONLY" || e.code === "FORBIDDEN") toast.error(e.message);
  }
}

export function retryMessage(msg) {
  if (!msg.retry) return toast.error("This message can't be retried. Please send it again.");
  store().patchMessageByClientId(msg.conversationId, msg.clientId, { status: "pending", error: null });
  return deliver(msg.retry);
}

export function cancelUpload(msg) {
  pendingUploads.get(msg.clientId)?.abort();
  store().removeLocalMessage(msg.conversationId, msg.clientId);
}

export async function editMessage(msg, text) {
  try {
    const updated = await viaSocketOrRest("message:edit", { messageId: msg.id, text }, () =>
      api(`/api/messages/${msg.id}`, { method: "PATCH", body: { text } })
    );
    store().updateMessage(updated);
  } catch (e) {
    toast.error(e.message);
  }
}

export async function deleteMessage(msg, scope) {
  try {
    await viaSocketOrRest("message:delete", { messageId: msg.id, scope }, () =>
      api(`/api/messages/${msg.id}?scope=${scope}`, { method: "DELETE" })
    );
    store().deleteMessageLocal(msg.conversationId, msg.id, scope);
  } catch (e) {
    toast.error(e.message);
  }
}

export async function reactToMessage(msg, emoji) {
  try {
    const updated = await api(`/api/messages/${msg.id}/reactions`, { method: "POST", body: { emoji } });
    store().updateMessage(updated);
  } catch (e) {
    toast.error(e.message);
  }
}

export async function flagMessage(msg, flags) {
  try {
    const updated = await api(`/api/messages/${msg.id}/flags`, { method: "PATCH", body: flags });
    store().updateMessage(updated);
    if (flags.starred !== undefined) toast.success(flags.starred ? "Message starred" : "Removed from starred");
    if (flags.pinned !== undefined) toast.success(flags.pinned ? "Message pinned" : "Message unpinned");
  } catch (e) {
    toast.error(e.message);
  }
}

export async function updateChat(conversationId, patch, successMsg) {
  try {
    const conv = await api(`/api/chats/${conversationId}`, { method: "PATCH", body: patch });
    store().upsertConversation(conv);
    if (patch.clear) store().setMessagesPage(conversationId, { messages: [], hasMoreBefore: false, hasMoreAfter: false }, "replace");
    if (successMsg) toast.success(successMsg);
    return conv;
  } catch (e) {
    toast.error(e.message);
  }
}

export async function openDirectChat(userId) {
  try {
    const conv = await api("/api/chats", { method: "POST", body: { userId } });
    store().upsertConversation(conv);
    getSocket().emit("conversation:join", { conversationId: conv.id }, () => {});
    store().setActive(conv.id);
    store().openLeft(null);
    return conv;
  } catch (e) {
    toast.error(e.message);
  }
}

let readTimer = null;
/** Debounced "I've read this conversation" (blue ticks + unread reset). */
export function markRead(conversationId) {
  const conv = store().conversations[conversationId];
  if (conv) store().patchConversation(conversationId, { unread: 0 });
  clearTimeout(readTimer);
  readTimer = setTimeout(() => {
    const s = getSocket();
    if (s.connected) s.emit("message:read", { conversationId }, () => {});
    else api(`/api/messages/${conversationId}/read`, { method: "POST" }).catch(() => {});
  }, 250);
}
