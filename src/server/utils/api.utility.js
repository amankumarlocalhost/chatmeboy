import { NextResponse } from "next/server.js";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { connectDB } from "../database/db.utility.js";
import { config } from "../config.utility.js";
import { ApiError } from "./errors.utility.js";

/** Standard success envelope: { success, message, data }. */
export function ok(data, message = "OK", status = 200) {
  return NextResponse.json({ success: true, message, data }, { status });
}

export function fail(status, message, code = "ERROR", errors) {
  return NextResponse.json({ success: false, message, code, errors }, { status });
}

/** Map any thrown value to a safe JSON error. Internal details are never leaked. */
export function toErrorResponse(err) {
  if (err instanceof ApiError) return fail(err.status, err.message, err.code, err.details);
  if (err instanceof ZodError) {
    return fail(422, err.issues[0]?.message || "Validation failed", "VALIDATION", err.flatten().fieldErrors);
  }
  if (err instanceof mongoose.Error.ValidationError) return fail(422, "Validation failed", "VALIDATION");
  if (err instanceof mongoose.Error.CastError) return fail(400, "Invalid identifier", "BAD_REQUEST");
  if (err?.code === 11000) {
    const key = Object.keys(err.keyPattern || {})[0] || "value";
    return fail(409, `That ${key} is already in use`, "CONFLICT");
  }
  if (err instanceof Error && /ECONNREFUSED|ServerSelection|buffering timed out/i.test(`${err.name} ${err.message}`)) {
    console.error("[api] database unavailable:", err.message);
    return fail(503, "Database unavailable. Please try again shortly.", "DB_UNAVAILABLE");
  }
  console.error("[api] unhandled error:", err);
  return fail(500, "Something went wrong. Please try again.", "INTERNAL");
}

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF defence. Cookies are SameSite; additionally, state-changing browser
 * requests must come from this app's origin (or an explicitly allowed one).
 * @param {Request} req
 */
export function assertSameOrigin(req) {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // non-browser client; SameSite cookies still apply
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw ApiError.forbidden("Invalid origin");
  }
  if (host && originHost === host) return;
  if (config.allowedOrigins.includes(origin)) return;
  throw ApiError.forbidden("Cross-site request blocked");
}

/**
 * Wrap a route handler with origin check, DB connection and centralised errors.
 * @param {(req: import('next/server').NextRequest, params: Record<string,string>) => Promise<Response>} fn
 */
export function route(fn) {
  return async (req, ctx) => {
    try {
      assertSameOrigin(req);
      await connectDB();
      const params = ctx?.params ? await ctx.params : {};
      return await fn(req, params);
    } catch (err) {
      return toErrorResponse(err);
    }
  };
}

/** Parse + validate a JSON body with a Zod schema. */
export async function body(req, schema) {
  let json;
  try {
    json = await req.json();
  } catch {
    throw ApiError.badRequest("Request body must be valid JSON");
  }
  return schema.parse(json);
}

export function clientIp(req) {
  const h = req.headers;
  return (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "local").trim();
}

export function sessionMeta(req) {
  return { ip: clientIp(req), userAgent: req.headers.get("user-agent") || "" };
}

export function pageParams(req, defLimit = 30, maxLimit = 100) {
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(Math.max(Number(sp.get("limit")) || defLimit, 1), maxLimit);
  const page = Math.max(Number(sp.get("page")) || 1, 1);
  return { limit, page, skip: (page - 1) * limit, q: (sp.get("q") || "").trim().slice(0, 100) };
}
