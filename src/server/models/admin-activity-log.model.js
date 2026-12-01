import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const AdminActivityLogSchema = new Schema(
  {
    admin: { type: ObjectId, ref: "Admin" },
    adminUsername: { type: String, required: true },
    action: { type: String, required: true },
    targetType: String,
    targetId: String,
    details: { type: String, maxlength: 2000 },
    ip: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
AdminActivityLogSchema.index({ createdAt: -1 });
AdminActivityLogSchema.index({ admin: 1, createdAt: -1 });

export const AdminActivityLog = getModel("AdminActivityLog", AdminActivityLogSchema);
