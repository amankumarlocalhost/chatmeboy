import { getModel, ObjectId, Schema } from "./_shared.utility.js";

export const REPORT_REASONS = ["spam", "harassment", "hate", "violence", "nudity", "scam", "impersonation", "other"];

const ReportSchema = new Schema(
  {
    reporter: { type: ObjectId, ref: "User", required: true },
    targetUser: { type: ObjectId, ref: "User" },
    message: { type: ObjectId, ref: "Message" },
    // Snapshot so moderators can review even if the sender later deletes the message.
    messageSnapshot: { text: String, messageType: String, mediaUrl: String, sentAt: Date },
    conversation: { type: ObjectId, ref: "Conversation" },
    group: { type: ObjectId, ref: "Group" },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    details: { type: String, maxlength: 1000 },
    status: { type: String, enum: ["open", "reviewing", "resolved", "dismissed"], default: "open" },
    resolution: { action: String, note: String, by: { type: ObjectId, ref: "Admin" }, at: Date },
  },
  { timestamps: true }
);
ReportSchema.index({ status: 1, createdAt: -1 });
ReportSchema.index({ targetUser: 1 });

export const Report = getModel("Report", ReportSchema);
