import { getModel, ObjectId, Schema } from "./_shared.utility.js";

export const ADMIN_ROLES = ["superadmin", "admin", "moderator"];

const AdminSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, lowercase: true, trim: true, match: /^[a-z0-9_.]{3,32}$/ },
    // Optional: admins sign in with their username. Unique when present (partial index below).
    email: { type: String, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ADMIN_ROLES, default: "admin" },
    active: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 }, // bump to invalidate existing admin sessions
    failedLogins: { type: Number, default: 0 },
    lockedUntil: Date,
    lastLoginAt: Date,
    createdBy: { type: ObjectId, ref: "Admin" },
  },
  { timestamps: true }
);

AdminSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: "string" } } });

export const Admin = getModel("Admin", AdminSchema);
