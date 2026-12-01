"use client";
import { useEffect } from "react";
import { toast } from "sonner";
import { useChatStore } from "@/store/use-chat-store.hook";
import { api } from "@/lib/api-client.utility";
import { getSocket } from "@/lib/socket-client.utility";
import { loadNewer, markRead } from "@/lib/chat-actions.utility";
import { messagePreview } from "@/lib/format.utility";
import { playMessageSound } from "@/lib/sound.utility";
import * as rtc from "@/lib/webrtc.utility";

const st = () => useChatStore.getState();
const isVisible = () => typeof document !== "undefined" && document.visibilityState === "visible" && document.hasFocus();

function isMuted(conv) {
  return conv?.muted && (!conv.mutedUntil || new Date(conv.mutedUntil) > new Date());
}

/** Browser notification + sound, respecting settings, mute and focus. */
function notifyMessage(message, conv) {
  const me = st().me;
  if (!me || !conv || isMuted(conv)) return;
  const prefs = me.notifications || {};
  const isGroup = conv.type === "group";
  const mentioned = message.mentions?.includes(me.id);
  if (isGroup ? !prefs.groups && !mentioned : !prefs.messages) return;
  const viewing = st().activeId === conv.id && isVisible();
  if (viewing) return;
  if (prefs.sounds) playMessageSound();
  if (typeof Notification === "undefined" || Notification.permission !== "granted" || isVisible()) return;
  const sender = st().users[message.senderId];
  const title = isGroup ? `${sender?.fullName || "Someone"} @ ${conv.group?.name}` : sender?.fullName || "New message";
  const body = prefs.previews ? messagePreview(message, st().users).slice(0, 120) : "New message";
  try {
    const n = new Notification(title, { body, tag: conv.id, icon: "/icon.svg", silent: true });
    n.onclick = () => {
      window.focus();
      st().setActive(conv.id);
      n.close();
    };
  } catch {
    /* some browsers require service worker notifications */
  }
}

/** Returns { conv, fresh } — fresh=true when just fetched (server counts already include the new message). */
async function ensureConversation(conversationId) {
  if (st().conversations[conversationId]) return { conv: st().conversations[conversationId], fresh: false };
  try {
    const conv = await api(`/api/chats/${conversationId}`);
    st().upsertConversation(conv);
    getSocket().emit("conversation:join", { conversationId }, () => {});
    return { conv, fresh: true };
  } catch {
    return { conv: null, fresh: false };
  }
}

async function resync() {
  try {
    const list = await api("/api/chats");
    st().setConversations(list);
    const active = st().activeId;
    if (active && st().messages[active]?.loaded) {
      // Fill any gap caused by a disconnect.
      const bucket = st().messages[active];
      st().setMessagesPage(active, { messages: [], hasMoreBefore: bucket.hasMoreBefore, hasMoreAfter: true }, "append");
      await loadNewer(active).catch(() => {});
    }
  } catch {
    /* next reconnect will retry */
  }
}

/**
 * Registers every Socket.IO listener exactly once for the app's lifetime and
 * removes them on unmount — no per-render subscriptions, no duplicates.
 */
export function useSocketEvents() {
  useEffect(() => {
    const socket = getSocket();
    let firstConnect = true;

    const handlers = {
      connect: () => st().setConnection("online"),
      "session:ready": ({ recovered }) => {
        if (!firstConnect && !recovered) resync();
        if (!firstConnect) toast.success("Reconnected", { id: "conn", duration: 1500 });
        firstConnect = false;
      },
      disconnect: (reason) => {
        st().setConnection(reason === "io client disconnect" ? "offline" : "reconnecting");
        // Server-initiated disconnects (e.g. account suspended, session revoked) don't
        // auto-reconnect. Try once: the auth middleware then tells us why (SUSPENDED/UNAUTHORIZED).
        if (reason === "io server disconnect") setTimeout(() => socket.connect(), 500);
      },

      "message:new": async ({ message }) => {
        const me = st().me;
        const { conv, fresh } = await ensureConversation(message.conversationId);
        st().addMessage(message);
        if (!conv || message.senderId === me?.id || message.type === "system") return;
        const viewing = st().activeId === message.conversationId && isVisible();
        if (viewing) {
          markRead(message.conversationId);
        } else {
          getSocket().emit("message:delivered", { messageIds: [message.id] }, () => {});
          if (!fresh) st().patchConversation(message.conversationId, { unread: (st().conversations[message.conversationId]?.unread || 0) + 1 });
        }
        notifyMessage(message, st().conversations[message.conversationId]);
      },
      "message:sent": ({ message }) => st().addMessage(message),
      "message:updated": ({ message }) => st().updateMessage(message),
      "message:deleted": ({ conversationId, messageId, scope }) => st().deleteMessageLocal(conversationId, messageId, scope),
      "message:delivered": ({ conversationId, messageIds, status }) => st().applyStatus(conversationId, messageIds, status || "delivered"),
      "message:read": ({ conversationId, messageIds }) => st().applyStatus(conversationId, messageIds, "read"),

      "typing:update": ({ conversationId, userId, isTyping }) => {
        if (userId !== st().me?.id) st().setTyping(conversationId, userId, isTyping);
      },
      "user:status": (p) => st().setPresence(p),
      "user:updated": (u) => st().upsertUser(u),
      "user:blocked": async () => {
        const list = await api("/api/chats").catch(() => null);
        if (list) st().setConversations(list);
      },

      "conversation:new": (conv) => {
        st().upsertConversation(conv);
        socket.emit("conversation:join", { conversationId: conv.id }, () => {});
      },
      "conversation:upsert": (conv) => st().upsertConversation(conv),
      "conversation:removed": ({ conversationId }) => {
        if (st().activeId === conversationId) toast.info("You're no longer in this conversation");
        st().removeConversation(conversationId);
      },
      "conversation:read": ({ conversationId }) => st().patchConversation(conversationId, { unread: 0 }),

      "notification:new": (n) => {
        st().addNotification(n);
        const prefs = st().me?.notifications || {};
        if (n.type === "mention" || n.type === "group" || n.type === "system") toast(n.title, { description: n.body });
        if (n.type === "call" && prefs.calls) toast(n.title, { description: n.body });
      },
      "status:new": ({ userId }) => {
        window.dispatchEvent(new CustomEvent("cw:status-changed", { detail: { userId } }));
        if (userId !== st().me?.id && st().me?.notifications?.status) {
          const u = st().users[userId];
          if (u) toast(`${u.fullName} posted a status update`, { id: `status-${userId}` });
        }
      },
      "status:viewed": () => window.dispatchEvent(new CustomEvent("cw:status-changed")),
      "status:deleted": () => window.dispatchEvent(new CustomEvent("cw:status-changed")),

      "call:incoming": (p) => {
        if (st().me?.notifications?.calls === false) {
          socket.emit("call:reject", { callId: p.callId }, () => {});
          return;
        }
        rtc.handleIncoming(p);
        if (typeof Notification !== "undefined" && Notification.permission === "granted" && !isVisible()) {
          try {
            new Notification(`Incoming ${p.type} call`, { body: p.from?.fullName || "", tag: p.callId, icon: "/icon.svg" });
          } catch {
            /* ignore */
          }
        }
      },
      "call:accepted": rtc.handleAccepted,
      "call:rejected": (p) => {
        rtc.handleRejected(p);
        toast.info("Call declined");
      },
      "call:ended": rtc.handleEnded,
      "call:ice-candidate": rtc.handleRemoteIce,

      "error:event": ({ message }) => message && toast.error(message),
    };

    const ioHandlers = {
      reconnect_attempt: () => st().setConnection("reconnecting"),
      reconnect_failed: () => st().setConnection("offline"),
    };

    for (const [ev, fn] of Object.entries(handlers)) socket.on(ev, fn);
    for (const [ev, fn] of Object.entries(ioHandlers)) socket.io.on(ev, fn);
    socket.connect();

    const typingSweep = setInterval(() => {
      const typing = st().typing;
      const now = Date.now();
      for (const [cid, users] of Object.entries(typing)) for (const [uid, exp] of Object.entries(users)) if (exp < now) st().setTyping(cid, uid, false);
    }, 2000);

    const onFocus = () => {
      const active = st().activeId;
      if (active && (st().conversations[active]?.unread || 0) > 0) markRead(active);
    };
    const onOnline = () => !socket.connected && socket.connect();
    const onOffline = () => st().setConnection("offline");
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      for (const [ev, fn] of Object.entries(handlers)) socket.off(ev, fn);
      for (const [ev, fn] of Object.entries(ioHandlers)) socket.io.off(ev, fn);
      clearInterval(typingSweep);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);
}

/**
 * Fallback for hosts without WebSocket support (e.g. Vercel serverless): while
 * the socket is down, refresh the chat list and the open conversation over
 * REST every few seconds. Stops automatically once the socket connects.
 */
export function usePollingFallback(intervalMs = 3000) {
  useEffect(() => {
    let busy = false;
    let failedSince = Date.now();
    const tick = async () => {
      const socket = getSocket();
      if (socket.connected) {
        failedSince = null;
        if (st().polling) st().setPolling(false);
        return;
      }
      failedSince ??= Date.now();
      // Give the socket a few seconds to connect before falling back.
      if (busy || Date.now() - failedSince < 4000 || document.visibilityState !== "visible") return;
      busy = true;
      try {
        if (!st().polling) st().setPolling(true);
        const prev = st().conversations;
        const list = await api("/api/chats");
        st().setConversations(list);
        const me = st().me;
        const activeId = st().activeId;
        // Sound for new messages in other (unmuted) chats.
        const gotNew = list.some((c) => c.id !== activeId && !c.muted && c.unread > (prev[c.id]?.unread || 0));
        if (gotNew && me?.notifications?.sounds) playMessageSound();
        if (activeId && st().messages[activeId]?.loaded) {
          const page = await api(`/api/messages/${activeId}?limit=30`);
          for (const m of page.messages) st().addMessage(m);
          if ((list.find((c) => c.id === activeId)?.unread || 0) > 0 && isVisible()) markRead(activeId);
        }
      } catch {
        /* keep trying on the next tick */
      } finally {
        busy = false;
      }
    };
    const iv = setInterval(tick, intervalMs);
    return () => clearInterval(iv);
  }, [intervalMs]);
}
