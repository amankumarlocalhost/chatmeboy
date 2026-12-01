import { getModel, ObjectId, Schema } from "./_shared.utility.js";

/**
 * Every Cloudinary upload is recorded with its owner. Messages, statuses and
 * avatars reference an Upload id, so clients can never attach arbitrary URLs
 * or another user's files.
 */
const UploadSchema = new Schema(
  {
    owner: { type: ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["image", "video", "audio", "voice", "document", "avatar"], required: true },
    url: { type: String, required: true },
    publicId: { type: String, required: true },
    resourceType: { type: String, enum: ["image", "video", "raw"], required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    name: { type: String, maxlength: 255 },
    width: Number,
    height: Number,
    duration: Number,
  },
  { timestamps: true }
);
UploadSchema.index({ owner: 1, createdAt: -1 });

export const Upload = getModel("Upload", UploadSchema);
