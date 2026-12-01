import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { adminCookie, call, clearDb, createAdmin, createUser, makeReq, startDb, stopDb, userCookie } from "./helpers.js";
import { AdminActivityLog, Group, RefreshSession, Report, User } from "../src/server/models/index.model.js";
import { addMembers, createGroup, leaveGroup, removeMember, setMemberRole, updateGroup } from "../src/server/services/group.service.js";
import { sendMessage } from "../src/server/services/message.service.js";
import { validateFile } from "../src/server/services/upload.service.js";
import { createReport } from "../src/server/services/user.service.js";
import { GET as adminDashboard } from "../src/app/api/admin/dashboard/route.js";
import { POST as adminCreate } from "../src/app/api/admin/create/route.js";
import { POST as adminLogin } from "../src/app/api/admin/login/route.js";
import { DELETE as adminDelete } from "../src/app/api/admin/admins/[id]/route.js";
import { PATCH as adminUserStatus } from "../src/app/api/admin/users/[id]/status/route.js";
import { PATCH as adminReport } from "../src/app/api/admin/reports/[id]/route.js";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

let n = 0;
const msg = (conversationId, t) => ({ conversationId, clientId: `g_${Date.now()}_${n++}`, type: "text", text: t });

describe("group permissions", () => {
  it("enforces admin-only management and send restrictions", async () => {
    const owner = await createUser();
    const m1 = await createUser();
    const m2 = await createUser();
    const newbie = await createUser();
    const conv = await createGroup(owner, { name: "Team", members: [String(m1._id), String(m2._id)] });
    expect(conv.type).toBe("group");
    expect(conv.group.adminIds).toEqual([String(owner._id)]);

    await expect(removeMember(m1, conv.id, String(m2._id))).rejects.toMatchObject({ status: 403 });
    await expect(addMembers(m1, conv.id, [String(newbie._id)])).rejects.toMatchObject({ status: 403 });
    await expect(updateGroup(m1, conv.id, { name: "Hijacked" })).rejects.toMatchObject({ status: 403 });
    await expect(updateGroup(m1, conv.id, { settings: { onlyAdminsCanSend: true } })).rejects.toMatchObject({ status: 403 });

    await updateGroup(owner, conv.id, { settings: { onlyAdminsCanSend: true } });
    await expect(sendMessage(m1, msg(conv.id, "hi"))).rejects.toMatchObject({ status: 403 });
    await sendMessage(owner, msg(conv.id, "announcement"));

    await setMemberRole(owner, conv.id, String(m1._id), "admin");
    await sendMessage(m1, msg(conv.id, "now I can"));
    await removeMember(m1, conv.id, String(m2._id));
    await expect(sendMessage(m2, msg(conv.id, "removed"))).rejects.toMatchObject({ status: 404 });
    await expect(setMemberRole(m1, conv.id, String(owner._id), "member")).rejects.toMatchObject({ status: 403 });
  });

  it("transfers ownership when the owner leaves", async () => {
    const owner = await createUser();
    const m1 = await createUser();
    const conv = await createGroup(owner, { name: "Club", members: [String(m1._id)] });
    await leaveGroup(owner, conv.id);
    const g = await Group.findOne({ conversation: conv.id });
    expect(String(g.owner)).toBe(String(m1._id));
    expect(g.admins.map(String)).toContain(String(m1._id));
  });
});

describe("upload validation", () => {
  const PNG = Buffer.from("89504E470D0A1A0A0000000D49484452000000010000000108060000001F15C4890000000D4944415478DA63F8FFFF3F0005FE02FEA7D6A4AA0000000049454E44AE426082", "hex");

  it("accepts a real PNG", async () => {
    expect(await validateFile(PNG, "image", "photo.png", "image/png")).toBe("image/png");
  });
  it("rejects files whose bytes don't match (extension/MIME spoofing)", async () => {
    const fake = Buffer.from("<script>alert(1)</script>");
    await expect(validateFile(fake, "image", "photo.png", "image/png")).rejects.toMatchObject({ status: 400 });
    await expect(validateFile(PNG, "video", "clip.mp4", "video/mp4")).rejects.toMatchObject({ status: 400 });
  });
  it("rejects executables and oversize files", async () => {
    await expect(validateFile(Buffer.from("MZ\x90\x00"), "document", "setup.exe", "application/pdf")).rejects.toMatchObject({ status: 400 });
    await expect(validateFile(Buffer.alloc(11 * 1024 * 1024, 1), "image", "big.png", "image/png")).rejects.toMatchObject({ status: 413 });
  });
  it("accepts plain-text documents", async () => {
    expect(await validateFile(Buffer.from("hello,world\n1,2"), "document", "data.csv", "text/csv")).toBe("text/csv");
  });
});

describe("admin authorization", () => {
  it("rejects user sessions and missing cookies on admin APIs", async () => {
    const u = await createUser();
    const { header } = await userCookie(u);
    expect((await call(adminDashboard, makeReq("GET", "/api/admin/dashboard"))).status).toBe(401);
    expect((await call(adminDashboard, makeReq("GET", "/api/admin/dashboard", { cookie: header }))).status).toBe(401);
    const admin = await createAdmin("moderator");
    const ok = await call(adminDashboard, makeReq("GET", "/api/admin/dashboard", { cookie: await adminCookie(admin) }));
    expect(ok.status).toBe(200);
    expect(ok.json.data.totalUsers).toBe(1);
  });

  it("enforces role rules for creating admins and logs it", async () => {
    const mod = await createAdmin("moderator");
    const body = { username: "newadmin", email: "new@example.com", password: "Str0ng!Password", role: "admin" };
    expect((await call(adminCreate, makeReq("POST", "/api/admin/create", { cookie: await adminCookie(mod), body }))).status).toBe(403);
    const admin = await createAdmin("admin");
    expect((await call(adminCreate, makeReq("POST", "/api/admin/create", { cookie: await adminCookie(admin), body }))).status).toBe(403);
    const sup = await createAdmin("superadmin");
    const r = await call(adminCreate, makeReq("POST", "/api/admin/create", { cookie: await adminCookie(sup), body }));
    expect(r.status).toBe(201);
    expect(await AdminActivityLog.countDocuments({ action: "admin.create" })).toBe(1);
  });

  it("creates admin accounts without an email", async () => {
    const sup = await createAdmin("superadmin");
    const cookie = await adminCookie(sup);
    for (const username of ["mod_one", "mod_two"]) {
      const r = await call(adminCreate, makeReq("POST", "/api/admin/create", { cookie, body: { username, email: "", password: "Str0ng!Password", role: "moderator" } }));
      expect(r.status).toBe(201);
      expect(r.json.data.email).toBeNull();
    }
    const login = await call(adminLogin, makeReq("POST", "/api/admin/login", { body: { identifier: "mod_one", password: "Str0ng!Password" } }));
    expect(login.status).toBe(200);
  });

  it("accepts any admin password and lets only a superadmin delete admins", async () => {
    const sup = await createAdmin("superadmin");
    const cookie = await adminCookie(sup);
    const made = await call(adminCreate, makeReq("POST", "/api/admin/create", { cookie, body: { username: "piklu", password: "abc", role: "moderator" } }));
    expect(made.status).toBe(201);
    const id = made.json.data.id;
    const admin = await createAdmin("admin");
    expect((await call(adminDelete, makeReq("DELETE", `/api/admin/admins/${id}`, { cookie: await adminCookie(admin) }), { id })).status).toBe(403);
    expect((await call(adminDelete, makeReq("DELETE", `/api/admin/admins/${sup._id}`, { cookie }), { id: String(sup._id) })).status).toBe(400);
    expect((await call(adminDelete, makeReq("DELETE", `/api/admin/admins/${id}`, { cookie }), { id })).status).toBe(200);
    expect(await AdminActivityLog.countDocuments({ action: "admin.delete" })).toBe(1);
  });

  it("invalidates admin tokens when the token version changes", async () => {
    const admin = await createAdmin("superadmin");
    const cookie = await adminCookie(admin);
    admin.tokenVersion += 1;
    await admin.save();
    expect((await call(adminDashboard, makeReq("GET", "/api/admin/dashboard", { cookie }))).status).toBe(401);
  });

  it("locks the account after repeated failed logins", async () => {
    const admin = await createAdmin("admin");
    for (let i = 0; i < 5; i++) {
      const r = await call(adminLogin, makeReq("POST", "/api/admin/login", { body: { identifier: admin.username, password: "wrong" } }));
      expect(r.status).toBe(401);
    }
    const locked = await call(adminLogin, makeReq("POST", "/api/admin/login", { body: { identifier: admin.username, password: "Sup3r$ecretPass!" } }));
    expect(locked.status).toBe(429);
  });

  it("suspending a user revokes their sessions; report actions work", async () => {
    const admin = await createAdmin("admin");
    const cookie = await adminCookie(admin);
    const victim = await createUser();
    const bully = await createUser();
    await userCookie(bully);
    const report = await createReport(victim._id, { targetUserId: String(bully._id), reason: "harassment", details: "mean" });
    const r = await call(adminReport, makeReq("PATCH", `/api/admin/reports/${report.id}`, { cookie, body: { status: "resolved", action: "suspend_user", note: "confirmed" } }), { id: report.id });
    expect(r.status).toBe(200);
    expect((await User.findById(bully._id)).status).toBe("suspended");
    expect(await RefreshSession.countDocuments({ user: bully._id, revokedAt: null })).toBe(0);
    expect((await Report.findById(report.id)).status).toBe("resolved");

    const re = await call(adminUserStatus, makeReq("PATCH", `/api/admin/users/${bully._id}/status`, { cookie, body: { status: "active" } }), { id: String(bully._id) });
    expect(re.json.data.status).toBe("active");
  });
});
