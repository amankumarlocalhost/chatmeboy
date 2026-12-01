import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const ContactSchema = new Schema(
  {
    owner: { type: ObjectId, ref: "User", required: true },
    contact: { type: ObjectId, ref: "User", required: true },
    nickname: { type: String, maxlength: 60 },
  },
  { timestamps: true }
);
ContactSchema.index({ owner: 1, contact: 1 }, { unique: true });
ContactSchema.index({ contact: 1 });

export const Contact = getModel("Contact", ContactSchema);
