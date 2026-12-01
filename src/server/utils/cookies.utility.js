import { config } from "../config.utility.js";
import { ADMIN_TOKEN_TTL_SECONDS } from "./tokens.utility.js";

export const COOKIE = {
  access: "cw_at",
  refresh: "cw_rt",
  session: "cw_session", // presence marker for page redirects; holds no secret
  admin: "cw_admin",
};

const base = () => ({ httpOnly: true, secure: config.isProd, sameSite: "lax" });

/** @param {import('next/server').NextResponse} res */
export function setAuthCookies(res, { accessToken, refreshToken }) {
  const refreshMaxAge = config.refreshTtlDays * 86400;
  res.cookies.set(COOKIE.access, accessToken, { ...base(), path: "/", maxAge: config.accessTtl });
  res.cookies.set(COOKIE.refresh, refreshToken, { ...base(), sameSite: "strict", path: "/api/auth", maxAge: refreshMaxAge });
  res.cookies.set(COOKIE.session, "1", { ...base(), path: "/", maxAge: refreshMaxAge });
}

export function clearAuthCookies(res) {
  res.cookies.set(COOKIE.access, "", { ...base(), path: "/", maxAge: 0 });
  res.cookies.set(COOKIE.refresh, "", { ...base(), sameSite: "strict", path: "/api/auth", maxAge: 0 });
  res.cookies.set(COOKIE.session, "", { ...base(), path: "/", maxAge: 0 });
}

export function setAdminCookie(res, token) {
  res.cookies.set(COOKIE.admin, token, { ...base(), sameSite: "strict", path: "/", maxAge: ADMIN_TOKEN_TTL_SECONDS });
}

export function clearAdminCookie(res) {
  res.cookies.set(COOKIE.admin, "", { ...base(), sameSite: "strict", path: "/", maxAge: 0 });
}

/** Parse a raw Cookie header (Socket.IO handshakes). @returns {Record<string,string>} */
export function parseCookieHeader(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}
