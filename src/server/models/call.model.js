import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const CallSchema = new Schema(
  {
    caller: { type: ObjectId, ref: "User", required: true },
    callee: { type: ObjectId, ref: "User", required: true },
    conversation: { type: ObjectId, ref: "Conversation", required: true },
    type: { type: String, enum: ["audio", "video"], required: true },
    status: { type: String, enum: ["ringing", "ongoing", "ended", "missed", "rejected", "failed"], default: "ringing" },
    answeredAt: Date,
    endedAt: Date,
    duration: { type: Number, default: 0 },
  },
  { timestamps: true }
);
CallSchema.index({ caller: 1, createdAt: -1 });
CallSchema.index({ callee: 1, createdAt: -1 });

export const Call = getModel("Call", CallSchema);
