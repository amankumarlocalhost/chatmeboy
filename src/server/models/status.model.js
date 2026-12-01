import { getModel, ObjectId, Schema } from "./_shared.utility.js";

const StatusMediaSchema = new Schema(
  {
    upload: { type: ObjectId, ref: "Upload" },
    url: String,
    publicId: String,
    resourceType: { type: String, enum: ["image", "video"] },
    mimeType: String,
    duration: Number,
  },
  { _id: false }
);

const StatusSchema = new Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["text", "image", "video"], required: true },
    text: { type: String, maxlength: 700 },
    background: { type: String, maxlength: 16 },
    caption: { type: String, maxlength: 700 },
    media: StatusMediaSchema,
    audience: { type: String, enum: ["contacts", "everyone"], default: "contacts" },
    viewers: [{ _id: false, user: { type: ObjectId, ref: "User" }, at: Date }],
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);
StatusSchema.index({ user: 1, expiresAt: -1 });
// Safety-net TTL. The app's cleanup job deletes Cloudinary media first, then the doc;
// MongoDB removes anything left 1 hour after expiry.
StatusSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const Status = getModel("Status", StatusSchema);
