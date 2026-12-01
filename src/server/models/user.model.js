import { getModel, PRIVACY_LEVELS, Schema } from "./_shared.utility.js";

const OtpSchema = new Schema(
  { codeHash: String, purpose: String, expiresAt: Date, attempts: Number, sentAt: Date },
  { _id: false }
);

const UserSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 60 },
    username: { type: String, required: true, lowercase: true, trim: true, unique: true, match: /^[a-z0-9_.]{3,24}$/ },
    // Optional: sign-up only needs username + password. Unique when present (partial index below).
    phone: { type: String, match: /^\+[1-9]\d{6,14}$/ },
    passwordHash: { type: String, required: true, select: false },
    avatar: { url: String, publicId: String },
    about: { type: String, default: "Hey there! I am using ChatWave.", maxlength: 140 },
    phoneVerified: { type: Boolean, default: false, index: true },
    verifiedBadge: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    suspendedReason: String,
    isOnline: { type: Boolean, default: false, index: true },
    lastSeen: Date,
    privacy: {
      lastSeen: { type: String, enum: PRIVACY_LEVELS, default: "everyone" },
      profilePhoto: { type: String, enum: PRIVACY_LEVELS, default: "everyone" },
      about: { type: String, enum: PRIVACY_LEVELS, default: "everyone" },
      readReceipts: { type: Boolean, default: true },
    },
    notifications: {
      messages: { type: Boolean, default: true },
      groups: { type: Boolean, default: true },
      calls: { type: Boolean, default: true },
      status: { type: Boolean, default: true },
      sounds: { type: Boolean, default: true },
      previews: { type: Boolean, default: true },
    },
    appearance: {
      theme: { type: String, enum: ["light", "dark", "system"], default: "system" },
      wallpaper: { type: String, default: "default", maxlength: 32 },
    },
    otp: { type: OtpSchema, select: false },
  },
  { timestamps: true }
);
UserSchema.index({ createdAt: -1 });
UserSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: "string" } } });

export const User = getModel("User", UserSchema);
