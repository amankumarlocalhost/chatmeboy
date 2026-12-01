"use client";
import { create } from "zustand";

const STATUS_RANK = { failed: -1, pending: 0, uploading: 0, sent: 1, delivered: 2, read: 3 };

function sortConversations(list) {
  return list.sort((a, b) => (b.pinned - a.pinned) || (new Date(b.lastMessageAt) - new Date(a.lastMessageAt)));
}

function mergeUsers(users, list) {
  const next = { ...users };
  for (const u of list) if (u?.id) next[u.id] = { ...next[u.id], ...u };
  return next;
}

/**
 * Main client state. Socket handlers and components mutate through these actions;
 * components subscribe with narrow selectors to avoid unnecessary renders.
 */
export const useChatStore = create((set, get) => ({
  me: null,
  conversations: {},
  conversationsLoaded: false,
  activeId: null,
  messages: {}, // convId -> { items, hasMoreBefore, hasMoreAfter, loading, loaded }
  users: {}, // id -> UserDTO (presence and profile updates land here)
  typing: {}, // convId -> { userId: expiresAt }
  replyTo: {}, // convId -> message
  editing: null,
  connection: "connecting", // connecting | online | reconnecting | offline
  polling: false, // true when real-time is unavailable and we sync over REST
  leftPanel: null, // new-chat | new-group | profile | settings | status | calls | starred | contacts | notifications
  rightPanel: null, // info | search
  chatFilter: "all", // all | unread | groups | archived
  notifications: { items: [], unread: 0 },
  jumpTo: null, // { conversationId, messageId }
  config: { otpAvailable: false, uploadsAvailable: true, limits: {} },

  /* --------------------------------- me --------------------------------- */
  setMe: (me) => set({ me }),
  patchMe: (patch) => set((s) => ({ me: { ...s.me, ...patch } })),
  setConfig: (config) => set({ config }),

  /* ---------------------------- conversations --------------------------- */
  setConversations: (list) =>
    set((s) => ({
      conversations: Object.fromEntries(list.map((c) => [c.id, c])),
      users: mergeUsers(s.users, list.flatMap((c) => c.participants)),
      conversationsLoaded: true,
    })),
  upsertConversation: (c) =>
    set((s) => ({
      conversations: { ...s.conversations, [c.id]: { ...s.conversations[c.id], ...c } },
      users: mergeUsers(s.users, c.participants || []),
    })),
  patchConversation: (id, patch) =>
    set((s) => (s.conversations[id] ? { conversations: { ...s.conversations, [id]: { ...s.conversations[id], ...patch } } } : {})),
  removeConversation: (id) =>
    set((s) => {
      const conversations = { ...s.conversations };
      delete conversations[id];
      const messages = { ...s.messages };
      delete messages[id];
      return { conversations, messages, activeId: s.activeId === id ? null : s.activeId, rightPanel: s.activeId === id ? null : s.rightPanel };
    }),
  setActive: (id) => set({ activeId: id, rightPanel: null, editing: null }),
  sortedConversations: () => sortConversations(Object.values(get().conversations)),

  /* ------------------------------- messages ----------------------------- */
  setMessagesPage: (convId, page, mode) =>
    set((s) => {
      const prev = s.messages[convId] || { items: [] };
      let items;
      if (mode === "prepend") {
        const ids = new Set(prev.items.map((m) => m.id));
        items = [...page.messages.filter((m) => !ids.has(m.id)), ...prev.items];
      } else if (mode === "append") {
        const ids = new Set(prev.items.map((m) => m.id));
        items = [...prev.items, ...page.messages.filter((m) => !ids.has(m.id))];
      } else {
        // replace, but keep local pending/failed messages
        const local = prev.items.filter((m) => m.status === "pending" || m.status === "failed" || m.status === "uploading");
        items = [...page.messages, ...local];
      }
      return {
        messages: {
          ...s.messages,
          [convId]: {
            items,
            hasMoreBefore: mode === "append" ? prev.hasMoreBefore : page.hasMoreBefore,
            hasMoreAfter: mode === "prepend" ? prev.hasMoreAfter : page.hasMoreAfter,
            loading: false,
            loaded: true,
          },
        },
      };
    }),
  setMessagesLoading: (convId, loading) =>
    set((s) => ({ messages: { ...s.messages, [convId]: { items: [], ...s.messages[convId], loading } } })),

  /** Add or reconcile a message (optimistic → server copy by clientId). */
  addMessage: (msg) =>
    set((s) => {
      const convId = msg.conversationId;
      const bucket = s.messages[convId];
      const out = {};
      if (bucket) {
        const items = [...bucket.items];
        const idx = items.findIndex((m) => m.id === msg.id || (msg.clientId && m.clientId === msg.clientId));
        if (idx >= 0) {
          const prev = items[idx];
          // Never downgrade status (a receipt may have arrived before the ack).
          const status = (STATUS_RANK[prev.status] ?? 0) > (STATUS_RANK[msg.status] ?? 0) ? prev.status : msg.status;
          items[idx] = { ...prev, ...msg, status, localPreview: undefined };
        } else if (!bucket.hasMoreAfter) items.push(msg);
        out.messages = { ...s.messages, [convId]: { ...bucket, items } };
      }
      const conv = s.conversations[convId];
      if (conv && !String(msg.id).startsWith("tmp_")) {
        const isNewer = !conv.lastMessage || new Date(msg.createdAt) >= new Date(conv.lastMessage.createdAt) || conv.lastMessage.id === msg.id;
        if (isNewer) {
          out.conversations = { ...s.conversations, [convId]: { ...conv, lastMessage: msg, lastMessageAt: msg.createdAt } };
        }
      }
      return out;
    }),
  updateMessage: (msg) =>
    set((s) => {
      const bucket = s.messages[msg.conversationId];
      const out = {};
      if (bucket) {
        const items = bucket.items.map((m) => (m.id === msg.id ? { ...m, ...msg, status: (STATUS_RANK[m.status] ?? 0) > (STATUS_RANK[msg.status] ?? 0) ? m.status : msg.status } : m));
        out.messages = { ...s.messages, [msg.conversationId]: { ...bucket, items } };
      }
      const conv = s.conversations[msg.conversationId];
      if (conv?.lastMessage?.id === msg.id) out.conversations = { ...s.conversations, [conv.id]: { ...conv, lastMessage: { ...conv.lastMessage, ...msg } } };
      return out;
    }),
  patchMessageByClientId: (convId, clientId, patch) =>
    set((s) => {
      const bucket = s.messages[convId];
      if (!bucket) return {};
      return { messages: { ...s.messages, [convId]: { ...bucket, items: bucket.items.map((m) => (m.clientId === clientId ? { ...m, ...patch } : m)) } } };
    }),
  removeLocalMessage: (convId, clientId) =>
    set((s) => {
      const bucket = s.messages[convId];
      if (!bucket) return {};
      return { messages: { ...s.messages, [convId]: { ...bucket, items: bucket.items.filter((m) => m.clientId !== clientId || !String(m.id).startsWith("tmp_")) } } };
    }),
  applyStatus: (convId, ids, status) =>
    set((s) => {
      const out = {};
      const idSet = new Set(ids);
      const bucket = s.messages[convId];
      const bump = (m) => (idSet.has(m.id) && (STATUS_RANK[status] ?? 0) > (STATUS_RANK[m.status] ?? 0) ? { ...m, status } : m);
      if (bucket) out.messages = { ...s.messages, [convId]: { ...bucket, items: bucket.items.map(bump) } };
      const conv = s.conversations[convId];
      if (conv?.lastMessage && idSet.has(conv.lastMessage.id)) {
        out.conversations = { ...s.conversations, [convId]: { ...conv, lastMessage: bump(conv.lastMessage) } };
      }
      return out;
    }),
  deleteMessageLocal: (convId, messageId, scope) =>
    set((s) => {
      const out = {};
      const bucket = s.messages[convId];
      const tomb = (m) => ({ ...m, deletedForEveryone: true, text: "", media: null, reactions: [], pinned: false });
      if (bucket) {
        const items = scope === "me" ? bucket.items.filter((m) => m.id !== messageId) : bucket.items.map((m) => (m.id === messageId ? tomb(m) : m));
        out.messages = { ...s.messages, [convId]: { ...bucket, items } };
      }
      const conv = s.conversations[convId];
      if (conv?.lastMessage?.id === messageId) {
        out.conversations = { ...s.conversations, [convId]: { ...conv, lastMessage: scope === "me" ? null : tomb(conv.lastMessage) } };
      }
      return out;
    }),

  /* ------------------------------ presence ----------------------------- */
  upsertUser: (u) => set((s) => ({ users: mergeUsers(s.users, [u]) })),
  setPresence: ({ userId, isOnline, lastSeen }) =>
    set((s) => (s.users[userId] ? { users: { ...s.users, [userId]: { ...s.users[userId], isOnline, lastSeen: lastSeen ?? s.users[userId].lastSeen } } } : {})),
  setTyping: (convId, userId, isTyping) =>
    set((s) => {
      const cur = { ...(s.typing[convId] || {}) };
      if (isTyping) cur[userId] = Date.now() + 6000;
      else delete cur[userId];
      return { typing: { ...s.typing, [convId]: cur } };
    }),

  /* --------------------------------- ui -------------------------------- */
  setReplyTo: (convId, msg) => set((s) => ({ replyTo: { ...s.replyTo, [convId]: msg }, editing: null })),
  setEditing: (msg) => set({ editing: msg }),
  setConnection: (connection) => set({ connection }),
  setPolling: (polling) => set({ polling }),
  openLeft: (leftPanel) => set({ leftPanel }),
  openRight: (rightPanel) => set({ rightPanel }),
  setChatFilter: (chatFilter) => set({ chatFilter }),
  setJumpTo: (jumpTo) => set({ jumpTo }),
  setNotifications: (notifications) => set({ notifications }),
  addNotification: (n) =>
    set((s) => ({ notifications: { items: [n, ...s.notifications.items].slice(0, 50), unread: s.notifications.unread + (n.read ? 0 : 1) } })),

  reset: () =>
    set({ me: null, conversations: {}, conversationsLoaded: false, activeId: null, messages: {}, users: {}, typing: {}, replyTo: {}, editing: null, leftPanel: null, rightPanel: null }),
}));

/** Other participant of a direct chat (live presence from the users map). */
export function useDirectPeer(conv) {
  const meId = useChatStore((s) => s.me?.id);
  const peerId = conv?.type === "direct" ? conv.participants.find((p) => p.id !== meId)?.id : null;
  const live = useChatStore((s) => (peerId ? s.users[peerId] : null));
  const fallback = conv?.participants.find((p) => p.id === peerId);
  return peerId ? { ...fallback, ...live } : null;
}

/** Display title + avatar for a conversation. */
export function conversationTitle(conv, peer) {
  if (!conv) return { title: "", avatarUrl: null };
  if (conv.type === "group") return { title: conv.group?.name || "Group", avatarUrl: conv.group?.avatarUrl || null };
  return { title: peer?.fullName || "Deleted account", avatarUrl: peer?.avatarUrl || null };
}
