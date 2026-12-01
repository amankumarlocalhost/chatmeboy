import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const RefreshSessionSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true, index: true },
    tokenHash: { type: String, required: true, unique: true }, // sha256 of the opaque refresh token
    family: { type: String, required: true, index: true }, // rotation chain id
    userAgent: { type: String, maxlength: 300 },
    ip: { type: String, maxlength: 64 },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    replacedBy: String,
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
RefreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshSession = getModel("RefreshSession", RefreshSessionSchema);
