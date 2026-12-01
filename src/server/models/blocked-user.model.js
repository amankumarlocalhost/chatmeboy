import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const BlockedUserSchema = new Schema(
  {
    blocker: { type: ObjectId, ref: "User", required: true },
    blocked: { type: ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);
BlockedUserSchema.index({ blocker: 1, blocked: 1 }, { unique: true });
BlockedUserSchema.index({ blocked: 1 });

export const BlockedUser = getModel("BlockedUser", BlockedUserSchema);
