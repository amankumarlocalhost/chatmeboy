import { v2 as cloudinary } from "cloudinary";
import { fileTypeFromBuffer } from "file-type";
import { config } from "../config.utility.js";
import { Upload } from "../models/index.model.js";
import { ApiError } from "../utils/errors.utility.js";
import { cleanText } from "../utils/security.utility.js";

let configured = false;
export function cloudinaryReady() {
  const { CLOUDINARY_CLOUD_NAME: c, CLOUDINARY_API_KEY: k, CLOUDINARY_API_SECRET: sec } = process.env;
  if (!c || !k || !sec) return false;
  if (!configured) {
    cloudinary.config({ cloud_name: c, api_key: k, api_secret: sec, secure: true });
    configured = true;
  }
  return true;
}

/**
 * Allowed MIME types per kind. The MIME type is detected from the file's magic
 * bytes — the browser-provided type and file extension are never trusted alone.
 */
const ALLOWED = {
  image: ["image/jpeg", "image/png", "image/webp", "image/gif"],
  avatar: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  audio: ["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/ogg", "audio/wav", "audio/x-wav", "audio/webm", "audio/aac", "video/webm"],
  voice: ["audio/webm", "audio/ogg", "audio/mp4", "video/webm", "audio/mpeg", "audio/wav", "audio/x-wav"],
  document: [
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/msword",
    "application/vnd.ms-excel",
    "application/x-cfb",
    "application/zip",
    "text/plain",
    "text/csv",
  ],
};
const EXECUTABLE_EXT = /\.(exe|msi|bat|cmd|com|scr|ps1|sh|js|mjs|vbs|jar|apk|dll|html?|svg)$/i;

export function sizeLimitFor(kind) {
  if (kind === "image" || kind === "avatar") return config.limits.image;
  if (kind === "video") return config.limits.video;
  if (kind === "audio" || kind === "voice") return config.limits.audio;
  return config.limits.document;
}

function looksLikeText(buf) {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  if (sample.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(sample);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate a file buffer. Returns the trusted (sniffed) MIME type.
 * @param {Buffer} buf @param {string} kind @param {string} name @param {string} declaredType
 */
export async function validateFile(buf, kind, name, declaredType) {
  if (!ALLOWED[kind]) throw ApiError.badRequest("Unsupported upload kind");
  if (!buf.length) throw ApiError.badRequest("File is empty");
  const limit = sizeLimitFor(kind);
  if (buf.length > limit) throw new ApiError(413, `File is too large (max ${Math.round(limit / 1048576)} MB)`, "TOO_LARGE");
  if (EXECUTABLE_EXT.test(name)) throw ApiError.badRequest("This file type is not allowed");

  const detected = await fileTypeFromBuffer(buf);
  let mime = detected?.mime;
  if (!mime && kind === "document" && looksLikeText(buf)) {
    mime = /\.csv$/i.test(name) || declaredType === "text/csv" ? "text/csv" : "text/plain";
  }
  if (!mime) throw ApiError.badRequest("Could not verify the file type");
  // Old Office formats are sniffed as generic compound files.
  if (mime === "application/x-cfb" && !/\.(doc|xls|ppt)$/i.test(name)) throw ApiError.badRequest("This file type is not allowed");
  if (mime === "application/zip" && !/\.(docx|xlsx|pptx|zip)$/i.test(name)) throw ApiError.badRequest("This file type is not allowed");
  if (!ALLOWED[kind].includes(mime)) throw ApiError.badRequest(`File type ${mime} is not allowed here`);
  // Treat webm audio (sniffed as video/webm) as audio for audio/voice uploads.
  if ((kind === "audio" || kind === "voice") && mime === "video/webm") mime = "audio/webm";
  return mime;
}

function resourceTypeFor(kind) {
  if (kind === "image" || kind === "avatar") return "image";
  if (kind === "video" || kind === "audio" || kind === "voice") return "video"; // Cloudinary stores audio as "video"
  return "raw";
}

/** Upload a validated buffer to Cloudinary and record it. */
export async function uploadBuffer(ownerId, buf, { kind, name, mimeType }) {
  if (!cloudinaryReady()) throw ApiError.unavailable("Media uploads are not configured (Cloudinary credentials missing)");
  const resource_type = resourceTypeFor(kind);
  const folder = `${process.env.CLOUDINARY_FOLDER || "chatwave"}/${kind}`;
  const safeName = cleanText(name || "file", 200).replace(/[^\w.\- ]+/g, "_");

  const result = await new Promise((resolve, reject) => {
    const opts = {
      resource_type,
      folder,
      use_filename: false,
      unique_filename: true,
      overwrite: false,
    };
    if (kind === "avatar") opts.transformation = [{ width: 640, height: 640, crop: "fill", gravity: "face", quality: "auto" }];
    if (resource_type === "raw") opts.public_id = `${Date.now()}_${safeName}`.slice(0, 180);
    const stream = cloudinary.uploader.upload_stream(opts, (err, res) => (err ? reject(err) : resolve(res)));
    stream.end(buf);
  }).catch((err) => {
    console.error("[upload] cloudinary error:", err?.message || err);
    throw ApiError.unavailable("Upload failed. Please try again.");
  });

  const doc = await Upload.create({
    owner: ownerId,
    kind,
    url: result.secure_url,
    publicId: result.public_id,
    resourceType: resource_type,
    mimeType,
    size: buf.length,
    name: safeName,
    width: result.width,
    height: result.height,
    duration: result.duration ? Math.round(result.duration * 10) / 10 : undefined,
  });
  return toUploadDTO(doc);
}

export function toUploadDTO(u) {
  return {
    id: String(u._id),
    kind: u.kind,
    url: u.url,
    resourceType: u.resourceType,
    mimeType: u.mimeType,
    size: u.size,
    name: u.name,
    width: u.width,
    height: u.height,
    duration: u.duration,
  };
}

export async function destroyAsset(publicId, resourceType = "image") {
  if (!publicId || !cloudinaryReady()) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
  } catch (err) {
    console.error("[upload] destroy failed:", err?.message || err);
  }
}

/** Resolve an upload id that must belong to the user and be of one of the given kinds. */
export async function ownedUpload(uploadId, ownerId, kinds) {
  const u = await Upload.findOne({ _id: uploadId, owner: ownerId }).lean();
  if (!u || (kinds && !kinds.includes(u.kind))) throw ApiError.badRequest("Upload not found");
  return u;
}
