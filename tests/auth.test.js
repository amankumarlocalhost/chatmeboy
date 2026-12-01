import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminCookie, call, clearDb, createAdmin, createUser, getCookie, makeReq, startDb, stopDb, userCookie } from "./helpers.js";
import { POST as createUserRoute } from "../src/app/api/admin/users/route.js";
import { POST as resetUserPw } from "../src/app/api/admin/users/[id]/password/route.js";
import { POST as register } from "../src/app/api/auth/register/route.js";
import { POST as login } from "../src/app/api/auth/login/route.js";
import { POST as refresh } from "../src/app/api/auth/refresh/route.js";
import { GET as me } from "../src/app/api/auth/me/route.js";
import { POST as requestOtp } from "../src/app/api/auth/request-otp/route.js";
import { GET as getUser } from "../src/app/api/users/[id]/route.js";
import { GET as directory } from "../src/app/api/users/directory/route.js";
import { blockUser } from "../src/server/services/user.service.js";
import { POST as addContact } from "../src/app/api/contacts/route.js";
import { RefreshSession, User } from "../src/server/models/index.model.js";
import { COOKIE } from "../src/server/utils/cookies.utility.js";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

const valid = { fullName: "Ada Lovelace", username: "ada", phone: "+14155550100", password: "secret123", confirmPassword: "secret123" };

describe("account creation (admin only — no public sign-up)", () => {
  it("public sign-up is disabled", async () => {
    const r = await call(register, makeReq("POST", "/api/auth/register", { body: valid }));
    expect(r.status).toBe(403);
    expect(r.json.code).toBe("SIGNUP_DISABLED");
    expect(await User.countDocuments()).toBe(0);
  });

  it("admin creates a user (any password, no phone/email); password is hashed; user can sign in", async () => {
    const cookie = await adminCookie(await createAdmin("moderator"));
    const body = { fullName: "Piklu", username: "pikly", password: "123456789" };
    const r = await call(createUserRoute, makeReq("POST", "/api/admin/users", { cookie, body }));
    expect(r.status).toBe(201);
    const u = await User.findOne({ username: "pikly" }).select("+passwordHash");
    expect(u.phone).toBeUndefined();
    expect(u.passwordHash.startsWith("$2")).toBe(true);
    const li = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "pikly", password: "123456789" } }));
    expect(li.status).toBe(200);
    expect(getCookie(li.res, COOKIE.access)).toBeTruthy();
    expect(li.res.headers.get("set-cookie")).toMatch(/HttpOnly/i);
    // a second phone-less user doesn't collide on the partial unique phone index
    expect((await call(createUserRoute, makeReq("POST", "/api/admin/users", { cookie, body: { ...body, username: "pikly2" } }))).status).toBe(201);
    // duplicate username rejected
    expect((await call(createUserRoute, makeReq("POST", "/api/admin/users", { cookie, body }))).status).toBe(409);
  });

  it("user sessions can't create users; admin can reset a user's password", async () => {
    const u = await createUser({ username: "reset_me" });
    const { header } = await userCookie(u);
    expect((await call(createUserRoute, makeReq("POST", "/api/admin/users", { cookie: header, body: { fullName: "x", username: "hacker", password: "x" } }))).status).toBe(401);
    const cookie = await adminCookie(await createAdmin("admin"));
    const r = await call(resetUserPw, makeReq("POST", `/api/admin/users/${u._id}/password`, { cookie, body: { password: "a" } }), { id: String(u._id) });
    expect(r.status).toBe(200);
    expect(await RefreshSession.countDocuments({ user: u._id, revokedAt: null })).toBe(0);
    expect((await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "reset_me", password: "a" } }))).status).toBe(200);
  });

  it("validates input and blocks cross-site requests (CSRF origin check)", async () => {
    const cookie = await adminCookie(await createAdmin("admin"));
    const bad = await call(createUserRoute, makeReq("POST", "/api/admin/users", { cookie, body: { fullName: "", username: "a b", password: "" } }));
    expect(bad.status).toBe(422);
    const csrf = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "x", password: "y" }, headers: { origin: "https://evil.example" } }));
    expect(csrf.status).toBe(403);
  });
});

describe("login & sessions", () => {
  it("logs in with phone + password and rejects wrong passwords", async () => {
    await createUser({ phone: "+14155550111" });
    const bad = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "+14155550111", password: "nope" } }));
    expect(bad.status).toBe(401);
    const good = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "+14155550111", password: "password123" } }));
    expect(good.status).toBe(200);
    expect(getCookie(good.res, COOKIE.refresh)).toBeTruthy();
  });

  it("logs in with username (case-insensitive, optional @)", async () => {
    await createUser({ username: "carol_x" });
    for (const identifier of ["carol_x", "@Carol_X"]) {
      const r = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier, password: "password123" } }));
      expect(r.status).toBe(200);
    }
    const bad = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "carol_x", password: "wrong" } }));
    expect(bad.status).toBe(401);
  });

  it("refuses suspended accounts", async () => {
    await createUser({ phone: "+14155550112", status: "suspended" });
    const r = await call(login, makeReq("POST", "/api/auth/login", { body: { identifier: "+14155550112", password: "password123" } }));
    expect(r.status).toBe(403);
  });

  it("GET /me requires a valid access token", async () => {
    expect((await call(me, makeReq("GET", "/api/auth/me"))).status).toBe(401);
    expect((await call(me, makeReq("GET", "/api/auth/me", { cookie: `${COOKIE.access}=garbage` }))).status).toBe(401);
    const u = await createUser();
    const { header } = await userCookie(u);
    const ok = await call(me, makeReq("GET", "/api/auth/me", { cookie: header }));
    expect(ok.status).toBe(200);
    expect(ok.json.data.user.id).toBe(String(u._id));
  });

  it("rotates refresh tokens and revokes the family on reuse", async () => {
    const u = await createUser();
    const { refreshToken } = await userCookie(u);
    const first = await call(refresh, makeReq("POST", "/api/auth/refresh", { cookie: `${COOKIE.refresh}=${refreshToken}` }));
    expect(first.status).toBe(200);
    const rotated = getCookie(first.res, COOKIE.refresh);
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(refreshToken);

    // Simulate an attacker replaying the old token after the grace window.
    await RefreshSession.updateMany({ revokedAt: { $ne: null } }, { $set: { revokedAt: new Date(Date.now() - 60_000) } });
    const replay = await call(refresh, makeReq("POST", "/api/auth/refresh", { cookie: `${COOKIE.refresh}=${refreshToken}` }));
    expect(replay.status).toBe(401);
    // The legitimate new token is now revoked too.
    const after = await call(refresh, makeReq("POST", "/api/auth/refresh", { cookie: `${COOKIE.refresh}=${rotated}` }));
    expect(after.status).toBe(401);
  });

  it("is honest when no SMS provider is configured", async () => {
    await createUser({ phone: "+14155550113" });
    const r = await call(requestOtp, makeReq("POST", "/api/auth/request-otp", { body: { phone: "+14155550113", purpose: "verify" } }));
    expect(r.status).toBe(503);
    expect(r.json.message).toMatch(/SMS provider/i);
  });
});

describe("people directory", () => {
  it("lists every active user except me, suspended users and people who blocked me", async () => {
    const me = await createUser({ fullName: "Mithu" });
    const piklu = await createUser({ fullName: "Piklu" });
    await createUser({ fullName: "Gone", status: "suspended" });
    const blocker = await createUser({ fullName: "Blocker" });
    await blockUser(blocker._id, me._id);
    const { header } = await userCookie(me);
    const r = await call(directory, makeReq("GET", "/api/users/directory", { cookie: header }));
    expect(r.status).toBe(200);
    expect(r.json.data.items.map((u) => u.fullName)).toEqual(["Piklu"]);
    expect(r.json.data.items[0].id).toBe(String(piklu._id));
    expect((await call(directory, makeReq("GET", "/api/users/directory"))).status).toBe(401);
  });
});

describe("privacy", () => {
  it("hides phone numbers and respects 'My contacts' visibility", async () => {
    const owner = await createUser({ privacy: { lastSeen: "contacts", profilePhoto: "nobody", about: "contacts", readReceipts: true }, avatar: { url: "https://res.cloudinary.com/x.jpg", publicId: "x" } });
    const viewer = await createUser();
    const { header } = await userCookie(viewer);
    let r = await call(getUser, makeReq("GET", `/api/users/${owner._id}`, { cookie: header }), { id: String(owner._id) });
    expect(r.json.data.phone).toBeNull();
    expect(r.json.data.about).toBeNull();
    expect(r.json.data.isOnline).toBeNull();
    expect(r.json.data.avatarUrl).toBeNull();

    // Owner saves the viewer as a contact → contacts-level info becomes visible.
    const ownerCookie = await userCookie(owner);
    await call(addContact, makeReq("POST", "/api/contacts", { cookie: ownerCookie.header, body: { userId: String(viewer._id) } }));
    r = await call(getUser, makeReq("GET", `/api/users/${owner._id}`, { cookie: header }), { id: String(owner._id) });
    expect(r.json.data.phone).toBe(owner.phone);
    expect(r.json.data.about).toBe(owner.about);
    expect(r.json.data.avatarUrl).toBeNull(); // "nobody"
  });
});
