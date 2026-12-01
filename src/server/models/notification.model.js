import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const NotificationSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["message", "mention", "group", "call", "status", "system"], required: true },
    title: { type: String, maxlength: 120 },
    body: { type: String, maxlength: 280 },
    data: { conversationId: String, messageId: String, callId: String, statusId: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: true }
);
NotificationSchema.index({ user: 1, read: 1, createdAt: -1 });
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

export const Notification = getModel("Notification", NotificationSchema);
