import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const ConversationSchema = new Schema(
  {
    conversationType: { type: String, enum: ["direct", "group"], required: true },
    participants: [{ type: ObjectId, ref: "User", required: true }],
    /** Sorted "idA:idB" for direct chats. The unique index prevents duplicate direct conversations. */
    directKey: { type: String },
    group: { type: ObjectId, ref: "Group" },
    lastMessage: { type: ObjectId, ref: "Message" },
    lastMessageAt: { type: Date, default: Date.now },
    unreadCounts: { type: Map, of: Number, default: {} },
    archivedBy: [{ type: ObjectId, ref: "User" }],
    pinnedBy: [{ type: ObjectId, ref: "User" }],
    mutedBy: [{ _id: false, user: { type: ObjectId, ref: "User" }, until: Date }],
    clearedAt: { type: Map, of: Date, default: {} },
    hiddenFor: [{ type: ObjectId, ref: "User" }],
    disabled: { type: Boolean, default: false },
    createdBy: { type: ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);
ConversationSchema.index({ directKey: 1 }, { unique: true, partialFilterExpression: { directKey: { $type: "string" } } });
ConversationSchema.index({ participants: 1, lastMessageAt: -1 });
ConversationSchema.index({ conversationType: 1, createdAt: -1 });

export const Conversation = getModel("Conversation", ConversationSchema);

/** @param {string} a @param {string} b */
export const directKeyOf = (a, b) => [String(a), String(b)].sort().join(":");
