import { getModel, ObjectId, Schema } from "./_shared.utility.js";

export const MESSAGE_TYPES = ["text", "image", "video", "audio", "voice", "document", "system"];
export const MEDIA_TYPES = ["image", "video", "audio", "voice", "document"];

const MediaSchema = new Schema(
  {
    upload: { type: ObjectId, ref: "Upload" },
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    resourceType: { type: String, enum: ["image", "video", "raw"], required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    name: String,
    width: Number,
    height: Number,
    duration: Number,
    waveform: [Number],
    thumbnailUrl: String,
  },
  { _id: false }
);

const MessageSchema = new Schema(
  {
    conversation: { type: ObjectId, ref: "Conversation", required: true },
    sender: { type: ObjectId, ref: "User", required: true },
    /** Client-generated id → idempotent sends across reconnects/retries. */
    clientId: { type: String, maxlength: 64 },
    messageType: { type: String, enum: MESSAGE_TYPES, default: "text" },
    text: { type: String, default: "", maxlength: 4096 },
    media: MediaSchema,
    replyTo: { type: ObjectId, ref: "Message" },
    forwarded: { type: Boolean, default: false },
    forwardedFrom: { type: ObjectId, ref: "Message" },
    mentions: [{ type: ObjectId, ref: "User" }],
    reactions: [
      {
        _id: false,
        user: { type: ObjectId, ref: "User" },
        emoji: { type: String, maxlength: 16 },
        at: { type: Date, default: Date.now },
      },
    ],
    deliveryStatus: { type: String, enum: ["sent", "delivered", "read"], default: "sent" },
    deliveredTo: [{ _id: false, user: { type: ObjectId, ref: "User" }, at: Date }],
    readBy: [{ _id: false, user: { type: ObjectId, ref: "User" }, at: Date }],
    editedAt: Date,
    deletedFor: [{ type: ObjectId, ref: "User" }],
    deletedForEveryone: { type: Boolean, default: false },
    starredBy: [{ type: ObjectId, ref: "User" }],
    pinned: { type: Boolean, default: false },
    pinnedAt: Date,
    pinnedBy: { type: ObjectId, ref: "User" },
    system: {
      action: String,
      actor: { type: ObjectId, ref: "User" },
      targets: [{ type: ObjectId, ref: "User" }],
      meta: String,
    },
  },
  { timestamps: true }
);

// Primary access path: newest-first cursor pagination within a conversation.
MessageSchema.index({ conversation: 1, createdAt: -1, _id: -1 });
// Idempotency guard.
MessageSchema.index({ sender: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: "string" } } });
MessageSchema.index({ conversation: 1, pinned: 1 });
MessageSchema.index({ starredBy: 1, createdAt: -1 });
MessageSchema.index({ conversation: 1, messageType: 1, createdAt: -1 });
MessageSchema.index({ text: "text" });

export const Message = getModel("Message", MessageSchema);
