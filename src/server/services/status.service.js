import { BlockedUser, Contact, Conversation, Status, User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { cleanText } from "../utils/security.utility.js";
import { emitToUser, emitToUsers } from "../socket/emitter.utility.js";
import { USER_PUBLIC_FIELDS, loadRelations, toUserDTO } from "./serialize.service.js";
import { destroyAsset, ownedUpload } from "./upload.service.js";
import { isId } from "./conversation.service.js";

const s = (id) => String(id);
const DAY = 24 * 3600_000;

function toItem(st, viewerId) {
  const own = s(st.user) === s(viewerId);
  return {
    id: s(st._id),
    type: st.type,
    text: st.text,
    background: st.background,
    caption: st.caption,
    media: st.media?.url ? { url: st.media.url, resourceType: st.media.resourceType, duration: st.media.duration } : null,
    audience: st.audience,
    viewed: own || (st.viewers || []).some((v) => s(v.user) === s(viewerId)),
    viewerCount: own ? (st.viewers || []).length : undefined,
    createdAt: new Date(st.createdAt).toISOString(),
    expiresAt: new Date(st.expiresAt).toISOString(),
  };
}

/** Users whose statuses the viewer may see, plus whether each saved the viewer. */
async function visibleAuthors(viewerId) {
  const [savedMe, iSaved, directs, blocks] = await Promise.all([
    Contact.find({ contact: viewerId }).select("owner").lean(),
    Contact.find({ owner: viewerId }).select("contact").lean(),
    Conversation.find({ participants: viewerId, conversationType: "direct" }).select("participants").lean(),
    BlockedUser.find({ $or: [{ blocker: viewerId }, { blocked: viewerId }] }).select("blocker blocked").lean(),
  ]);
  const blocked = new Set(blocks.flatMap((b) => [s(b.blocker), s(b.blocked)]));
  const savedViewer = new Set(savedMe.map((c) => s(c.owner)));
  const authors = new Set([...savedViewer, ...iSaved.map((c) => s(c.contact))]);
  for (const c of directs) for (const p of c.participants) authors.add(s(p));
  authors.delete(s(viewerId));
  for (const b of blocked) authors.delete(b);
  return { authors: [...authors], savedViewer };
}

function canView(st, viewerId, savedViewer) {
  if (s(st.user) === s(viewerId)) return true;
  return st.audience === "everyone" || savedViewer.has(s(st.user));
}

export async function createStatus(user, input) {
  const doc = {
    user: user._id,
    type: input.type,
    audience: input.audience,
    expiresAt: new Date(Date.now() + DAY),
  };
  if (input.type === "text") {
    doc.text = cleanText(input.text, 700);
    doc.background = input.background || "#0f766e";
  } else {
    const up = await ownedUpload(input.uploadId, user._id, [input.type]);
    doc.media = { upload: up._id, url: up.url, publicId: up.publicId, resourceType: up.resourceType, mimeType: up.mimeType, duration: up.duration };
    doc.caption = cleanText(input.caption || "", 700);
  }
  const st = await Status.create(doc);
  // Notify everyone allowed to see it so their status list refreshes.
  const audience = await statusAudience(user._id, input.audience);
  emitToUsers(audience, "status:new", { userId: s(user._id), statusId: s(st._id) });
  emitToUser(s(user._id), "status:new", { userId: s(user._id), statusId: s(st._id) });
  return toItem(st.toObject(), user._id);
}

async function statusAudience(ownerId, audience) {
  const blocks = await BlockedUser.find({ $or: [{ blocker: ownerId }, { blocked: ownerId }] }).select("blocker blocked").lean();
  const blocked = new Set(blocks.flatMap((b) => [s(b.blocker), s(b.blocked)]));
  const saved = (await Contact.find({ owner: ownerId }).select("contact").lean()).map((c) => s(c.contact));
  let ids = saved;
  if (audience === "everyone") {
    const convs = await Conversation.find({ participants: ownerId, conversationType: "direct" }).select("participants").lean();
    const peers = convs.flatMap((c) => c.participants.map(s));
    const savedMe = (await Contact.find({ contact: ownerId }).select("owner").lean()).map((c) => s(c.owner));
    ids = [...new Set([...saved, ...peers, ...savedMe])];
  }
  return ids.filter((id) => id !== s(ownerId) && !blocked.has(id));
}

export async function statusFeed(viewerId) {
  const now = new Date();
  const { authors, savedViewer } = await visibleAuthors(viewerId);
  const [mine, theirs] = await Promise.all([
    Status.find({ user: viewerId, expiresAt: { $gt: now } }).sort({ createdAt: 1 }).lean(),
    Status.find({ user: { $in: authors }, expiresAt: { $gt: now } }).sort({ createdAt: 1 }).limit(1000).lean(),
  ]);
  const visible = theirs.filter((st) => canView(st, viewerId, savedViewer));
  const userIds = [...new Set(visible.map((st) => s(st.user)))];
  const users = await User.find({ _id: { $in: userIds }, status: "active" }).select(USER_PUBLIC_FIELDS).lean();
  const rel = await loadRelations(viewerId, userIds);
  const byUser = new Map(users.map((u) => [s(u._id), { user: toUserDTO(u, rel), items: [] }]));
  for (const st of visible) byUser.get(s(st.user))?.items.push(toItem(st, viewerId));
  const groups = [...byUser.values()]
    .filter((g) => g.items.length)
    .map((g) => ({ ...g, allViewed: g.items.every((i) => i.viewed) }))
    .sort((a, b) => (a.allViewed === b.allViewed ? b.items.at(-1).createdAt.localeCompare(a.items.at(-1).createdAt) : a.allViewed ? 1 : -1));
  return { mine: mine.map((st) => toItem(st, viewerId)), others: groups };
}

async function loadVisible(statusId, viewerId) {
  if (!isId(s(statusId))) throw ApiError.notFound("Status not found");
  const st = await Status.findOne({ _id: statusId, expiresAt: { $gt: new Date() } }).lean();
  if (!st) throw ApiError.notFound("Status not found or expired");
  if (s(st.user) !== s(viewerId)) {
    const { authors, savedViewer } = await visibleAuthors(viewerId);
    if (!authors.includes(s(st.user)) || !canView(st, viewerId, savedViewer)) throw ApiError.notFound("Status not found");
  }
  return st;
}

/** Fetch one status. Owners also get the viewer list. */
export async function getStatus(statusId, viewerId) {
  const st = await loadVisible(statusId, viewerId);
  const item = toItem(st, viewerId);
  if (s(st.user) === s(viewerId)) {
    const ids = (st.viewers || []).map((v) => v.user);
    const users = await User.find({ _id: { $in: ids } }).select(USER_PUBLIC_FIELDS).lean();
    const rel = await loadRelations(viewerId, ids);
    const map = new Map(users.map((u) => [s(u._id), toUserDTO(u, rel)]));
    item.viewers = (st.viewers || [])
      .filter((v) => map.has(s(v.user)))
      .map((v) => ({ user: map.get(s(v.user)), at: new Date(v.at).toISOString() }))
      .reverse();
  }
  return item;
}

export async function markStatusViewed(statusId, viewerId) {
  const st = await loadVisible(statusId, viewerId);
  if (s(st.user) === s(viewerId)) return;
  const res = await Status.updateOne(
    { _id: st._id, "viewers.user": { $ne: viewerId } },
    { $push: { viewers: { user: viewerId, at: new Date() } } }
  );
  if (res.modifiedCount) emitToUser(s(st.user), "status:viewed", { statusId: s(st._id), viewerId: s(viewerId) });
}

export async function deleteStatus(statusId, userId) {
  if (!isId(s(statusId))) throw ApiError.notFound("Status not found");
  const st = await Status.findOne({ _id: statusId, user: userId });
  if (!st) throw ApiError.notFound("Status not found");
  if (st.media?.publicId) destroyAsset(st.media.publicId, st.media.resourceType);
  await st.deleteOne();
  emitToUser(s(userId), "status:deleted", { statusId: s(statusId) });
}

/** Scheduled cleanup: delete Cloudinary media of expired statuses, then the docs. */
export async function cleanupExpiredStatuses() {
  const expired = await Status.find({ expiresAt: { $lte: new Date() } }).limit(500).lean();
  for (const st of expired) if (st.media?.publicId) await destroyAsset(st.media.publicId, st.media.resourceType);
  if (expired.length) await Status.deleteMany({ _id: { $in: expired.map((e) => e._id) } });
  return expired.length;
}
