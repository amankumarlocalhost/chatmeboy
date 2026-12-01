import { ApiError } from "./errors.utility.js";

/**
 * Fixed-window in-memory rate limiter. It is per process: with several
 * instances behind a load balancer, also rate-limit auth endpoints at the proxy.
 */
const g = globalThis;
/** @type {Map<string, {count:number, resetAt:number}>} */
const buckets = g.__cwRate ?? (g.__cwRate = new Map());
let lastSweep = Date.now();

function sweep(now) {
  if (now - lastSweep < 60_000) return;
  lastSweep = now;
  for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
}

/** @returns {boolean} true if the action is allowed */
export function hit(key, limit, windowMs) {
  const now = Date.now();
  sweep(now);
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  b.count++;
  return b.count <= limit;
}

export function rateLimit(key, limit, windowMs, msg) {
  if (!hit(key, limit, windowMs)) throw ApiError.tooMany(msg);
}

export function resetRateLimits() {
  buckets.clear();
}
