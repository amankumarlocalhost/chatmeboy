import { BlockedUser, Conversation, Group, User } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { cleanText } from "../utils/security.utility.js";
import { convRoom, emitToUser, removeUserSocketsFrom } from "../socket/emitter.utility.js";
import { getMemberConversation, getConversationDTO, isId, pushConversation } from "./conversation.service.js";
import { createSystemMessage } from "./message.service.js";
import { createNotification } from "./notification.service.js";
import { destroyAsset, ownedUpload } from "./upload.service.js";

const s = (id) => String(id);
const MAX_MEMBERS = 256;

async function loadGroup(groupOrConvId, userId) {
  if (!isId(s(groupOrConvId))) throw ApiError.notFound("Group not found");
  const group = await Group.findOne({ $or: [{ _id: groupOrConvId }, { conversation: groupOrConvId }] });
  if (!group || group.removedByAdmin) throw ApiError.notFound("Group not found");
  const conv = await getMemberConversation(s(group.conversation), userId);
  return { group, conv };
}

const isAdmin = (group, userId) => group.admins.some((a) => s(a) === s(userId));

/** Only active users who haven't blocked the actor can be added. */
async function eligibleMembers(actorId, ids) {
  const unique = [...new Set(ids.map(s))].filter((id) => id !== s(actorId));
  const [users, blocks] = await Promise.all([
    User.find({ _id: { $in: unique }, status: "active" }).select("_id fullName").lean(),
    BlockedUser.find({ blocker: { $in: unique }, blocked: actorId }).select("blocker").lean(),
  ]);
  const blocked = new Set(blocks.map((b) => s(b.blocker)));
  return users.filter((u) => !blocked.has(s(u._id)));
}

export async function createGroup(user, input) {
  const members = await eligibleMembers(user._id, input.members);
  if (!members.length) throw ApiError.badRequest("None of the selected users can be added");
  if (members.length + 1 > MAX_MEMBERS) throw ApiError.badRequest(`Groups are limited to ${MAX_MEMBERS} members`);
  let avatar;
  if (input.avatarUploadId) {
    const u = await ownedUpload(input.avatarUploadId, user._id, ["avatar", "image"]);
    avatar = { url: u.url, publicId: u.publicId };
  }
  const conv = await Conversation.create({
    conversationType: "group",
    participants: [user._id, ...members.map((m) => m._id)],
    createdBy: user._id,
    lastMessageAt: new Date(),
  });
  const group = await Group.create({
    conversation: conv._id,
    name: cleanText(input.name, 64),
    description: cleanText(input.description || "", 512),
    avatar,
    owner: user._id,
    admins: [user._id],
  });
  conv.group = group._id;
  await conv.save();
  await createSystemMessage(conv, user._id, "group_created", [], group.name);
  await pushConversation(conv._id, conv.participants.map(s), "conversation:new");
  await Promise.all(
    members.map((m) =>
      createNotification(m._id, {
        type: "group",
        title: "Added to a group",
        body: `${user.fullName} added you to "${group.name}"`,
        data: { conversationId: s(conv._id) },
      })
    )
  );
  return getConversationDTO(conv._id, user._id);
}

export async function getGroupDetails(groupOrConvId, userId) {
  const { conv } = await loadGroup(groupOrConvId, userId);
  return getConversationDTO(conv._id, userId);
}

export async function listMyGroups(userId) {
  const convs = await Conversation.find({ participants: userId, conversationType: "group", disabled: false })
    .select("_id")
    .lean();
  return Promise.all(convs.map((c) => getConversationDTO(c._id, userId)));
}

async function broadcastGroup(conv) {
  const fresh = await Conversation.findById(conv._id).select("participants").lean();
  await pushConversation(conv._id, fresh.participants.map(s));
}

export async function updateGroup(user, groupOrConvId, input) {
  const { group, conv } = await loadGroup(groupOrConvId, user._id);
  const admin = isAdmin(group, user._id);
  if (input.settings && !admin) throw ApiError.forbidden("Only admins can change group settings");
  if ((input.name !== undefined || input.description !== undefined || input.avatarUploadId !== undefined) && group.settings.onlyAdminsCanEditInfo && !admin) {
    throw ApiError.forbidden("Only admins can edit group info");
  }
  const events = [];
  if (input.name !== undefined && input.name !== group.name) {
    group.name = cleanText(input.name, 64);
    events.push(["group_renamed", group.name]);
  }
  if (input.description !== undefined && input.description !== group.description) {
    group.description = cleanText(input.description, 512);
    events.push(["group_description", null]);
  }
  if (input.avatarUploadId !== undefined) {
    const old = group.avatar?.publicId;
    if (input.avatarUploadId === null) group.avatar = undefined;
    else {
      const u = await ownedUpload(input.avatarUploadId, user._id, ["avatar", "image"]);
      group.avatar = { url: u.url, publicId: u.publicId };
    }
    if (old) destroyAsset(old, "image");
    events.push(["group_photo", null]);
  }
  if (input.settings) {
    Object.assign(group.settings, input.settings);
    events.push(["group_settings", null]);
  }
  await group.save();
  for (const [action, meta] of events) await createSystemMessage(conv, user._id, action, [], meta || undefined);
  await broadcastGroup(conv);
  return getConversationDTO(conv._id, user._id);
}

export async function addMembers(user, groupOrConvId, userIds) {
  const { group, conv } = await loadGroup(groupOrConvId, user._id);
  if (group.settings.onlyAdminsCanAdd && !isAdmin(group, user._id)) throw ApiError.forbidden("Only admins can add participants");
  const current = new Set(conv.participants.map(s));
  const candidates = (await eligibleMembers(user._id, userIds)).filter((u) => !current.has(s(u._id)));
  if (!candidates.length) throw ApiError.badRequest("No new participants to add");
  if (current.size + candidates.length > MAX_MEMBERS) throw ApiError.badRequest(`Groups are limited to ${MAX_MEMBERS} members`);
  const ids = candidates.map((c) => c._id);
  await Conversation.updateOne({ _id: conv._id }, { $addToSet: { participants: { $each: ids } } });
  await createSystemMessage(conv, user._id, "members_added", ids);
  await pushConversation(conv._id, ids.map(s), "conversation:new");
  await broadcastGroup(conv);
  await Promise.all(
    ids.map((id) =>
      createNotification(id, {
        type: "group",
        title: "Added to a group",
        body: `${user.fullName} added you to "${group.name}"`,
        data: { conversationId: s(conv._id) },
      })
    )
  );
  return getConversationDTO(conv._id, user._id);
}

async function detachMember(group, conv, memberId) {
  await Conversation.updateOne({ _id: conv._id }, { $pull: { participants: memberId, pinnedBy: memberId, archivedBy: memberId } });
  group.admins = group.admins.filter((a) => s(a) !== s(memberId));
  const remaining = conv.participants.map(s).filter((p) => p !== s(memberId));
  if (s(group.owner) === s(memberId) && remaining.length) {
    // Transfer ownership to another admin, else the longest-standing member.
    const nextOwner = group.admins[0] ? s(group.admins[0]) : remaining[0];
    group.owner = nextOwner;
    if (!group.admins.some((a) => s(a) === nextOwner)) group.admins.push(nextOwner);
  }
  if (!remaining.length) await Conversation.updateOne({ _id: conv._id }, { $set: { disabled: true } });
  await group.save();
  removeUserSocketsFrom(s(memberId), convRoom(s(conv._id)));
  emitToUser(s(memberId), "conversation:removed", { conversationId: s(conv._id) });
}

export async function removeMember(user, groupOrConvId, memberId) {
  const { group, conv } = await loadGroup(groupOrConvId, user._id);
  if (s(memberId) === s(user._id)) return leaveGroup(user, groupOrConvId);
  if (!isAdmin(group, user._id)) throw ApiError.forbidden("Only admins can remove participants");
  if (!conv.participants.some((p) => s(p) === s(memberId))) throw ApiError.notFound("User is not in this group");
  if (s(group.owner) === s(memberId)) throw ApiError.forbidden("The group creator can't be removed");
  await detachMember(group, conv, memberId);
  await createSystemMessage(conv, user._id, "member_removed", [memberId]);
  await broadcastGroup(conv);
  return { removed: true };
}

export async function leaveGroup(user, groupOrConvId) {
  const { group, conv } = await loadGroup(groupOrConvId, user._id);
  await detachMember(group, conv, user._id);
  const fresh = await Conversation.findById(conv._id).lean();
  if (fresh.participants.length) {
    await createSystemMessage(fresh, user._id, "member_left", []);
    await broadcastGroup(fresh);
  }
  return { left: true };
}

export async function setMemberRole(user, groupOrConvId, memberId, role) {
  const { group, conv } = await loadGroup(groupOrConvId, user._id);
  if (!isAdmin(group, user._id)) throw ApiError.forbidden("Only admins can change roles");
  if (!conv.participants.some((p) => s(p) === s(memberId))) throw ApiError.notFound("User is not in this group");
  if (s(group.owner) === s(memberId) && role === "member") throw ApiError.forbidden("The group creator is always an admin");
  if (role === "admin" && !isAdmin(group, memberId)) group.admins.push(memberId);
  if (role === "member") group.admins = group.admins.filter((a) => s(a) !== s(memberId));
  await group.save();
  await createSystemMessage(conv, user._id, role === "admin" ? "admin_promoted" : "admin_demoted", [memberId]);
  await broadcastGroup(conv);
  return getConversationDTO(conv._id, user._id);
}
