/**
 * End-to-end smoke test against the real production server (server.js + Next build
 * + Socket.IO) using a throwaway in-memory MongoDB.
 *
 *   npm run build && npm run smoke
 *
 * Exercises: pages, auth cookies, chats, real-time messaging with receipts,
 * admin seeding + admin APIs + guarded admin pages.
 */
import { spawn, spawnSync } from "child_process";
import { MongoMemoryServer } from "mongodb-memory-server";
import { io } from "socket.io-client";

const PORT = 3123;
const BASE = `http://localhost:${PORT}`;
const results = [];
const check = (name, cond, extra = "") => {
  results.push([cond ? "PASS" : "FAIL", name, extra]);
  if (!cond) process.exitCode = 1;
};

const mongod = await MongoMemoryServer.create();
const env = {
  ...process.env,
  NODE_ENV: "production",
  PORT: String(PORT),
  HOSTNAME: "localhost",
  APP_URL: BASE,
  MONGODB_URI: mongod.getUri("chatwave_smoke"),
  JWT_ACCESS_SECRET: "smoke_access_secret_000000000000000000000000",
  ADMIN_JWT_SECRET: "smoke_admin_secret_0000000000000000000000000",
  OTP_PROVIDER: "none",
  INITIAL_ADMIN_USERNAME: "rootadmin",
  INITIAL_ADMIN_EMAIL: "root@example.com",
  INITIAL_ADMIN_PASSWORD: "Smoke!Test#Pass123",
};

const server = spawn(process.execPath, ["server.js"], { env, stdio: ["ignore", "pipe", "pipe"] });
let log = "";
server.stdout.on("data", (d) => (log += d));
server.stderr.on("data", (d) => (log += d));
const ready = await new Promise((resolve) => {
  const t = setTimeout(() => resolve(false), 60000);
  const iv = setInterval(() => {
    if (log.includes("ChatWave ready")) {
      clearTimeout(t);
      clearInterval(iv);
      resolve(true);
    }
  }, 200);
});

const sockets = [];
try {
  check("server boots", ready, ready ? "" : log.slice(-800));
  if (!ready) throw new Error("server did not start");

  const jar = (res) =>
    res.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .filter((c) => !c.endsWith("="))
      .join("; ");
  const req = (path, { method = "GET", body, cookie, redirect = "manual" } = {}) =>
    fetch(BASE + path, {
      method,
      redirect,
      headers: { ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}), origin: BASE },
      body: body ? JSON.stringify(body) : undefined,
    });

  // Pages
  check("GET /login renders", (await req("/login")).status === 200);
  const chatNoAuth = await req("/chat");
  check("GET /chat without session redirects to /login", chatNoAuth.status === 307 && chatNoAuth.headers.get("location").includes("/login"));
  const adminNoAuth = await req("/admin/dashboard");
  check("GET /admin/dashboard without admin cookie redirects", adminNoAuth.status === 307 && adminNoAuth.headers.get("location").includes("/admin/login"));

  // Public sign-up is disabled; the admin creates accounts.
  const signup = await req("/api/auth/register", { method: "POST", body: { fullName: "X", username: "x", password: "x", confirmPassword: "x" } });
  check("public sign-up is disabled", signup.status === 403);
  const seed = spawnSync(process.execPath, ["scripts/seed-admin.js"], { env, encoding: "utf8" });
  check("seed:admin creates superadmin", /Created superadmin/.test(seed.stdout), seed.stderr);
  const al = await req("/api/admin/login", { method: "POST", body: { identifier: "rootadmin", password: "Smoke!Test#Pass123" } });
  const adminCookie = jar(al);
  check("admin login", al.status === 200 && adminCookie.includes("cw_admin"));

  const makeUser = async (n) => {
    const c = await req("/api/admin/users", { method: "POST", cookie: adminCookie, body: { fullName: `${n} Smoke`, username: n, password: "pw" } });
    const l = await req("/api/auth/login", { method: "POST", body: { identifier: n, password: "pw" } });
    const j = await l.json();
    return { status: c.status, loginStatus: l.status, cookie: jar(l), user: j.data?.user };
  };
  const alice = await makeUser("alice");
  const bob = await makeUser("bob");
  check("admin creates alice (simple password, no phone)", alice.status === 201);
  check("alice signs in with username", alice.loginStatus === 200 && !!alice.cookie);
  check("bob created + signs in", bob.status === 201 && bob.loginStatus === 200);
  const csrf = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: JSON.stringify({ identifier: "alice", password: "pw" }) });
  check("cross-origin POST blocked", csrf.status === 403);

  const me = await (await req("/api/auth/me", { cookie: alice.cookie })).json();
  check("GET /api/auth/me", me.data?.user?.username === "alice");
  check("GET /chat with session renders", (await req("/chat", { cookie: alice.cookie })).status === 200);

  const chat = await (await req("/api/chats", { method: "POST", cookie: alice.cookie, body: { userId: bob.user.id } })).json();
  check("create direct chat", !!chat.data?.id);
  const convId = chat.data.id;

  // Sockets
  const connect = (cookie) =>
    new Promise((resolve, reject) => {
      const s = io(BASE, { extraHeaders: { cookie, origin: BASE }, transports: ["websocket"], reconnection: false });
      sockets.push(s);
      s.once("session:ready", () => resolve(s));
      s.once("connect_error", reject);
    });
  const sa = await connect(alice.cookie);
  const sb = await connect(bob.cookie);
  check("sockets authenticate via HTTP-only cookie", sa.connected && sb.connected);
  const once = (s, ev) => new Promise((r) => s.once(ev, r));
  const emit = (s, ev, p) => new Promise((r) => s.emit(ev, p, r));

  const incoming = once(sb, "message:new");
  const ack = await emit(sa, "message:send", { conversationId: convId, clientId: "smoke000001", type: "text", text: "Hello Bob 👋" });
  check("message:send ack after persistence", ack.ok && ack.data.status === "sent");
  const got = await Promise.race([incoming, new Promise((r) => setTimeout(() => r(null), 5000))]);
  check("bob receives message:new in real time", got?.message?.text === "Hello Bob 👋");
  const delivered = once(sa, "message:delivered");
  sb.emit("message:delivered", { messageIds: [got.message.id] }, () => {});
  check("alice gets delivered receipt", (await delivered).messageIds[0] === got.message.id);
  const read = once(sa, "message:read");
  sb.emit("message:read", { conversationId: convId }, () => {});
  check("alice gets read receipt", (await read).messageIds[0] === got.message.id);
  const hist = await (await req(`/api/messages/${convId}`, { cookie: bob.cookie })).json();
  check("history persists (REST)", hist.data.messages.length === 1 && hist.data.messages[0].status === "read");

  // Admin
  const stats = await (await req("/api/admin/dashboard", { cookie: adminCookie })).json();
  check("admin dashboard stats", stats.data?.totalUsers === 2 && stats.data?.totalMessages === 1, JSON.stringify(stats.data || stats));
  check("user cookie rejected by admin API", (await req("/api/admin/dashboard", { cookie: alice.cookie })).status === 401);
  check("admin page renders with admin cookie", (await req("/admin/dashboard", { cookie: adminCookie })).status === 200);
  const forged = await req("/admin/dashboard", { cookie: "cw_admin=forged" });
  check("forged admin cookie redirected by server guard", forged.status === 307);
  const health = await (await req("/api/health")).json();
  check("health endpoint", health.data?.db === "up" && health.data?.socket === "up");
} catch (err) {
  check("smoke run", false, err.message);
} finally {
  sockets.forEach((s) => s.close());
  server.kill();
  await mongod.stop();
  for (const [s, n, e] of results) console.log(`${s === "PASS" ? "✔" : "✘"} ${n}${e && s === "FAIL" ? `\n    ${e}` : ""}`);
  console.log(`\n${results.filter((r) => r[0] === "PASS").length}/${results.length} checks passed`);
  process.exit(process.exitCode || 0);
}
