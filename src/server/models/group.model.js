import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const GroupSchema = new Schema(
  {
    conversation: { type: ObjectId, ref: "Conversation", required: true, unique: true },
    name: { type: String, required: true, trim: true, maxlength: 64 },
    description: { type: String, default: "", maxlength: 512 },
    avatar: { url: String, publicId: String },
    owner: { type: ObjectId, ref: "User", required: true },
    admins: [{ type: ObjectId, ref: "User" }],
    settings: {
      onlyAdminsCanSend: { type: Boolean, default: false },
      onlyAdminsCanEditInfo: { type: Boolean, default: true },
      onlyAdminsCanAdd: { type: Boolean, default: true },
    },
    removedByAdmin: { type: Boolean, default: false, index: true },
  },
  { timestamps: true }
);
GroupSchema.index({ createdAt: -1 });
GroupSchema.index({ name: 1 });

export const Group = getModel("Group", GroupSchema);
