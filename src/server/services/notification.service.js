import { Notification } from "../models/index.model.js";
import { emitToUser } from "../socket/emitter.utility.js";

export function toNotificationDTO(n) {
  return {
    id: String(n._id),
    type: n.type,
    title: n.title,
    body: n.body,
    data: n.data || {},
    read: !!n.read,
    createdAt: new Date(n.createdAt).toISOString(),
  };
}

/** Persist a notification and push it live (notification:new). */
export async function createNotification(userId, { type, title, body, data }) {
  const n = await Notification.create({ user: userId, type, title: title?.slice(0, 120), body: body?.slice(0, 280), data });
  emitToUser(String(userId), "notification:new", toNotificationDTO(n));
  return n;
}

export async function listNotifications(userId) {
  const rows = await Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(50).lean();
  const unread = await Notification.countDocuments({ user: userId, read: false });
  return { items: rows.map(toNotificationDTO), unread };
}

/** @param {string[]|"all"} ids */
export async function markNotificationsRead(userId, ids) {
  const filter = { user: userId, read: false };
  if (ids !== "all") filter._id = { $in: ids.slice(0, 100) };
  await Notification.updateMany(filter, { $set: { read: true } });
}
