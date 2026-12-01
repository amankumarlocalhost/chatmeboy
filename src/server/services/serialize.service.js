import { BlockedUser, Contact } from "../models/index.model.js";

/**
 * Converts DB documents into client-safe objects, applying privacy rules.
 * Nothing sensitive (password hash, OTP, other users' phone numbers) leaves here.
 */

const s = (id) => (id ? String(id) : "");

export const USER_PUBLIC_FIELDS =
  "fullName username avatar about isOnline lastSeen verifiedBadge privacy phone phoneVerified";

/**
 * Relationship info between one viewer and other users, loaded in two queries.
 * @typedef {{ viewerId:string, savedViewer:Set<string>, viewerSaved:Set<string>, blockedByViewer:Set<string>, blockedViewer:Set<string> }} Relations
 * @returns {Promise<Relations>}
 */
export async function loadRelations(viewerId, otherIds) {
  const v = s(viewerId);
  const ids = [...new Set(otherIds.map(s))].filter((x) => x && x !== v);
  const rel = { viewerId: v, savedViewer: new Set(), viewerSaved: new Set(), blockedByViewer: new Set(), blockedViewer: new Set() };
  if (!ids.length) return rel;
  const [contacts, blocks] = await Promise.all([
    Contact.find({ $or: [{ owner: { $in: ids }, contact: v }, { owner: v, contact: { $in: ids } }] })
      .select("owner contact")
      .lean(),
    BlockedUser.find({ $or: [{ blocker: v, blocked: { $in: ids } }, { blocker: { $in: ids }, blocked: v }] })
      .select("blocker blocked")
      .lean(),
  ]);
  for (const c of contacts) {
    if (s(c.owner) === v) rel.viewerSaved.add(s(c.contact));
    else rel.savedViewer.add(s(c.owner));
  }
  for (const b of blocks) {
    if (s(b.blocker) === v) rel.blockedByViewer.add(s(b.blocked));
    else rel.blockedViewer.add(s(b.blocker));
  }
  return rel;
}

/** "My contacts" means the owner saved the viewer as a contact (WhatsApp semantics). */
export function canSee(level, ownerId, rel) {
  if (ownerId === rel.viewerId) return true;
  if (rel.blockedViewer.has(ownerId)) return false;
  if (level === "nobody") return false;
  if (level === "contacts") return rel.savedViewer.has(ownerId);
  return true;
}

export function toUserDTO(u, rel) {
  const id = s(u._id);
  const showPresence = canSee(u.privacy?.lastSeen, id, rel);
  return {
    id,
    fullName: u.fullName,
    username: u.username,
    avatarUrl: canSee(u.privacy?.profilePhoto, id, rel) ? u.avatar?.url || null : null,
    about: canSee(u.privacy?.about, id, rel) ? u.about ?? null : null,
    // Socket hosts set isOnline directly; on serverless hosts (no WebSocket) a client
    // that synced in the last 15 s counts as online (its sync acts as a heartbeat).
    isOnline: showPresence ? !!u.isOnline || (!!u.lastSeen && Date.now() - new Date(u.lastSeen).getTime() < 15_000) : null,
    lastSeen: showPresence && u.lastSeen ? new Date(u.lastSeen).toISOString() : null,
    verifiedBadge: !!u.verifiedBadge,
    // Phone numbers are only revealed when the owner saved the viewer as a contact.
    phone: id === rel.viewerId || (rel.savedViewer.has(id) && !rel.blockedViewer.has(id)) ? u.phone || null : null,
    isContact: rel.viewerSaved.has(id),
    blockedByMe: rel.blockedByViewer.has(id),
  };
}

export function toMeDTO(u) {
  return {
    id: s(u._id),
    fullName: u.fullName,
    username: u.username,
    phone: u.phone || null,
    phoneVerified: !!u.phoneVerified,
    avatarUrl: u.avatar?.url || null,
    about: u.about || "",
    verifiedBadge: !!u.verifiedBadge,
    privacy: {
      lastSeen: u.privacy?.lastSeen ?? "everyone",
      profilePhoto: u.privacy?.profilePhoto ?? "everyone",
      about: u.privacy?.about ?? "everyone",
      readReceipts: u.privacy?.readReceipts ?? true,
    },
    notifications: {
      messages: u.notifications?.messages ?? true,
      groups: u.notifications?.groups ?? true,
      calls: u.notifications?.calls ?? true,
      status: u.notifications?.status ?? true,
      sounds: u.notifications?.sounds ?? true,
      previews: u.notifications?.previews ?? true,
    },
    appearance: { theme: u.appearance?.theme ?? "system", wallpaper: u.appearance?.wallpaper ?? "default" },
    createdAt: new Date(u.createdAt).toISOString(),
  };
}

/**
 * @param {object} m lean message (replyTo may be populated)
 * @param {string} viewerId
 * @param {{hideRead?: boolean}} [opts] hideRead: viewer disabled read receipts
 */
export function toMessageDTO(m, viewerId, opts = {}) {
  const del = !!m.deletedForEveryone;
  const reply = m.replyTo && typeof m.replyTo === "object" && m.replyTo.sender ? m.replyTo : null;
  let status = m.deliveryStatus || "sent";
  if (opts.hideRead && status === "read") status = "delivered";
  const media = m.media;
  return {
    id: s(m._id),
    conversationId: s(m.conversation),
    senderId: s(m.sender),
    clientId: s(m.sender) === viewerId ? m.clientId : undefined,
    type: m.messageType,
    text: del ? "" : m.text || "",
    media:
      del || !media
        ? null
        : {
            url: media.url,
            resourceType: media.resourceType,
            mimeType: media.mimeType,
            size: media.size,
            name: media.name,
            width: media.width,
            height: media.height,
            duration: media.duration,
            waveform: media.waveform,
            thumbnailUrl: media.thumbnailUrl,
          },
    replyTo: reply
      ? {
          id: s(reply._id),
          senderId: s(reply.sender),
          type: reply.messageType,
          text: reply.deletedForEveryone ? "" : (reply.text || reply.media?.name || "").slice(0, 200),
          thumbnailUrl: reply.deletedForEveryone ? null : reply.media?.thumbnailUrl || (reply.messageType === "image" ? reply.media?.url : null) || null,
          deleted: !!reply.deletedForEveryone,
        }
      : null,
    forwarded: !!m.forwarded,
    mentions: (m.mentions || []).map(s),
    reactions: del ? [] : (m.reactions || []).map((r) => ({ userId: s(r.user), emoji: r.emoji })),
    status,
    readCount: (m.readBy || []).length,
    edited: !!m.editedAt,
    deletedForEveryone: del,
    starred: (m.starredBy || []).some((u) => s(u) === viewerId),
    pinned: !!m.pinned && !del,
    system: m.system?.action
      ? {
          action: m.system.action,
          actorId: m.system.actor ? s(m.system.actor) : undefined,
          targetIds: (m.system.targets || []).map(s),
          meta: m.system.meta,
        }
      : null,
    createdAt: new Date(m.createdAt).toISOString(),
  };
}

export function toGroupDTO(g) {
  return {
    id: s(g._id),
    name: g.name,
    description: g.description || "",
    avatarUrl: g.avatar?.url || null,
    ownerId: s(g.owner),
    adminIds: (g.admins || []).map(s),
    settings: {
      onlyAdminsCanSend: !!g.settings?.onlyAdminsCanSend,
      onlyAdminsCanEditInfo: g.settings?.onlyAdminsCanEditInfo ?? true,
      onlyAdminsCanAdd: g.settings?.onlyAdminsCanAdd ?? true,
    },
    createdAt: new Date(g.createdAt).toISOString(),
  };
}

const mapGet = (m, k) => (!m ? undefined : m instanceof Map ? m.get(k) : m[k]);

/**
 * @param {object} c lean conversation populated with participants, group, lastMessage
 * @param {Relations} rel
 * @param {object} [viewerPrivacy]
 */
export function toConversationDTO(c, rel, viewerPrivacy) {
  const v = rel.viewerId;
  const mute = (c.mutedBy || []).find((m) => s(m.user) === v);
  const muted = !!mute && (!mute.until || new Date(mute.until).getTime() > Date.now());
  const clearedAt = mapGet(c.clearedAt, v);
  const lm = c.lastMessage && typeof c.lastMessage === "object" && c.lastMessage.sender ? c.lastMessage : null;
  const lastVisible =
    lm && !(lm.deletedFor || []).some((u) => s(u) === v) && !(clearedAt && new Date(lm.createdAt) <= new Date(clearedAt));
  const other = c.conversationType === "direct" ? c.participants.find((p) => s(p._id) !== v) : null;
  return {
    id: s(c._id),
    type: c.conversationType,
    participants: c.participants.map((p) => toUserDTO(p, rel)),
    group: c.group && typeof c.group === "object" && c.group.name ? toGroupDTO(c.group) : null,
    lastMessage: lastVisible
      ? toMessageDTO(lm, v, { hideRead: viewerPrivacy?.readReceipts === false && c.conversationType === "direct" })
      : null,
    lastMessageAt: new Date(c.lastMessageAt).toISOString(),
    unread: mapGet(c.unreadCounts, v) || 0,
    archived: (c.archivedBy || []).some((u) => s(u) === v),
    pinned: (c.pinnedBy || []).some((u) => s(u) === v),
    muted,
    mutedUntil: muted && mute?.until ? new Date(mute.until).toISOString() : null,
    disabled: !!c.disabled,
    blockedMe: other ? rel.blockedViewer.has(s(other._id)) : false,
  };
}
