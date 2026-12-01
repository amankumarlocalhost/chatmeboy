import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { NextRequest } from "next/server.js";
import { connectDB, disconnectDB } from "../src/server/database/db.utility.js";
import * as models from "../src/server/models/index.model.js";
import { createSession } from "../src/server/services/auth.service.js";
import { hashPassword } from "../src/server/utils/security.utility.js";
import { resetRateLimits } from "../src/server/utils/rate-limit.utility.js";
import { COOKIE } from "../src/server/utils/cookies.utility.js";
import { signAdminToken } from "../src/server/utils/tokens.utility.js";

let mongod;

export async function startDb() {
  mongod = await MongoMemoryServer.create();
  await connectDB(mongod.getUri());
  await Promise.all(Object.values(models).filter((m) => m?.prototype instanceof mongoose.Model).map((m) => m.init()));
}

export async function stopDb() {
  await disconnectDB();
  await mongod?.stop();
}

export async function clearDb() {
  resetRateLimits();
  const cols = await mongoose.connection.db.collections();
  await Promise.all(cols.map((c) => c.deleteMany({})));
}

let seq = 0;
export async function createUser(overrides = {}) {
  seq++;
  return models.User.create({
    fullName: `User ${seq}`,
    username: `user_${seq}_${Date.now() % 100000}`,
    phone: `+1555${String(1000000 + seq).slice(-7)}`,
    passwordHash: await hashPassword("password123"),
    ...overrides,
  });
}

/** Cookie header for a user session. */
export async function userCookie(user) {
  const t = await createSession(user._id, {});
  return { header: `${COOKIE.access}=${t.accessToken}; ${COOKIE.refresh}=${t.refreshToken}`, ...t };
}

export async function createAdmin(role = "superadmin", overrides = {}) {
  seq++;
  return models.Admin.create({
    username: `admin_${seq}`,
    email: `admin${seq}@example.com`,
    passwordHash: await hashPassword("Sup3r$ecretPass!"),
    role,
    ...overrides,
  });
}

export async function adminCookie(admin) {
  const token = await signAdminToken({ sub: String(admin._id), role: admin.role, tv: admin.tokenVersion });
  return `${COOKIE.admin}=${token}`;
}

/** Build a NextRequest like the Next runtime would. */
export function makeReq(method, path, { body, cookie, headers = {} } = {}) {
  const h = new Headers({ host: "localhost:3000", ...headers });
  if (cookie) h.set("cookie", cookie);
  if (body !== undefined) h.set("content-type", "application/json");
  return new NextRequest(new URL(path, "http://localhost:3000"), {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

/** Call a route handler and parse its JSON. */
export async function call(handler, req, params = {}) {
  const res = await handler(req, { params: Promise.resolve(params) });
  const json = await res.json();
  return { status: res.status, json, res };
}

export const getCookie = (res, name) => res.cookies.get(name)?.value;
