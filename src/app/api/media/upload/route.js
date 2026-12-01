import { ok, route } from "@/server/utils/api.utility";
import { rateLimit } from "@/server/utils/rate-limit.utility";
import { ApiError } from "@/server/utils/errors.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { sizeLimitFor, uploadBuffer, validateFile } from "@/server/services/upload.service";

export const runtime = "nodejs";
const KINDS = ["image", "video", "audio", "voice", "document", "avatar"];

/**
 * multipart/form-data: file=<File>, kind=image|video|audio|voice|document|avatar
 * Validates size + real MIME type (magic bytes), then streams to Cloudinary.
 * Native Request.formData() is used instead of Multer (Multer is Express middleware
 * and does not apply to Next.js route handlers).
 */
export const POST = route(async (req) => {
  const me = await requireUser(req);
  rateLimit(`upload:${me._id}`, 30, 10 * 60_000, "Upload limit reached. Try again in a few minutes.");

  const len = Number(req.headers.get("content-length") || 0);
  if (len && len > sizeLimitFor("video") + 1024 * 1024) throw new ApiError(413, "File is too large", "TOO_LARGE");

  let form;
  try {
    form = await req.formData();
  } catch {
    throw ApiError.badRequest("Expected multipart/form-data");
  }
  const kind = String(form.get("kind") || "");
  const file = form.get("file");
  if (!KINDS.includes(kind)) throw ApiError.badRequest("Invalid upload kind");
  if (!file || typeof file === "string") throw ApiError.badRequest("No file provided");
  if (file.size > sizeLimitFor(kind)) {
    throw new ApiError(413, `File is too large (max ${Math.round(sizeLimitFor(kind) / 1048576)} MB)`, "TOO_LARGE");
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const mimeType = await validateFile(buf, kind, file.name || "file", file.type);
  const upload = await uploadBuffer(me._id, buf, { kind, name: file.name || `${kind}`, mimeType });
  return ok(upload, "Uploaded", 201);
});
