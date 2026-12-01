import { SignJWT, jwtVerify } from "jose";
import { config } from "../config.utility.js";

const enc = new TextEncoder();
const ISSUER = "chatwave";
export const ADMIN_TOKEN_TTL_SECONDS = 60 * 60 * 8;

/** @param {{sub:string, sid:string}} claims */
export async function signAccessToken(claims) {
  return new SignJWT({ sid: claims.sid, typ: "access" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${config.accessTtl}s`)
    .sign(enc.encode(config.accessSecret));
}

/** @returns {Promise<{sub:string, sid:string} | null>} */
export async function verifyAccessToken(token) {
  try {
    const { payload } = await jwtVerify(token, enc.encode(config.accessSecret), {
      issuer: ISSUER,
      algorithms: ["HS256"],
    });
    if (payload.typ !== "access" || !payload.sub) return null;
    return { sub: payload.sub, sid: String(payload.sid) };
  } catch {
    return null;
  }
}

/** @param {{sub:string, role:string, tv:number}} claims */
export async function signAdminToken(claims) {
  return new SignJWT({ role: claims.role, tv: claims.tv, typ: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuer(ISSUER)
    .setAudience("admin")
    .setIssuedAt()
    .setExpirationTime(`${ADMIN_TOKEN_TTL_SECONDS}s`)
    .sign(enc.encode(config.adminSecret));
}

/** @returns {Promise<{sub:string, role:string, tv:number} | null>} */
export async function verifyAdminToken(token) {
  try {
    const { payload } = await jwtVerify(token, enc.encode(config.adminSecret), {
      issuer: ISSUER,
      audience: "admin",
      algorithms: ["HS256"],
    });
    if (payload.typ !== "admin" || !payload.sub) return null;
    return { sub: payload.sub, role: String(payload.role), tv: Number(payload.tv) };
  } catch {
    return null;
  }
}
