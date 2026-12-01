import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createServer } from "http";
import { io as ioClient } from "socket.io-client";
import { clearDb, createUser, startDb, stopDb, userCookie } from "./helpers.js";
import { initSocketServer } from "../src/server/socket/socket-server.utility.js";
import { getOrCreateDirect } from "../src/server/services/conversation.service.js";
import { Message } from "../src/server/models/index.model.js";

let httpServer;
let io;
let url;
const clients = [];

beforeAll(async () => {
  await startDb();
  httpServer = createServer();
  io = await initSocketServer(httpServer);
  await new Promise((r) => httpServer.listen(0, r));
  url = `http://localhost:${httpServer.address().port}`;
  process.env.ALLOWED_ORIGINS = url;
});
afterAll(async () => {
  io.close();
  await stopDb();
});
beforeEach(async () => {
  while (clients.length) clients.pop().close();
  await clearDb();
});

function connect(cookie) {
  const c = ioClient(url, { extraHeaders: cookie ? { cookie } : {}, transports: ["websocket"], reconnection: false, forceNew: true });
  clients.push(c);
  return c;
}
const once = (c, ev) => new Promise((resolve) => c.once(ev, resolve));
const emit = (c, ev, payload) => new Promise((resolve) => c.emit(ev, payload, resolve));

async function connectedUser() {
  const user = await createUser();
  const { header } = await userCookie(user);
  const socket = connect(header);
  await once(socket, "session:ready");
  return { user, socket };
}

describe("socket authentication", () => {
  it("rejects connections without a valid session", async () => {
    const c = connect();
    const err = await once(c, "connect_error");
    expect(err.message).toMatch(/Authentication required/);
    const c2 = connect("cw_at=forged.token.value");
    expect((await once(c2, "connect_error")).message).toMatch(/expired|Authentication/i);
  });

  it("rejects suspended users", async () => {
    const u = await createUser({ status: "suspended" });
    const { header } = await userCookie(u);
    const err = await once(connect(header), "connect_error");
    expect(err.message).toMatch(/suspended/i);
  });
});

describe("real-time messaging", () => {
  it("delivers messages instantly with ack, delivery and read receipts", async () => {
    const A = await connectedUser();
    const B = await connectedUser();
    const conv = await getOrCreateDirect(A.user._id, B.user._id);
    // New conversation rooms: join explicitly (membership verified server-side).
    expect((await emit(A.socket, "conversation:join", { conversationId: conv.id })).ok).toBe(true);
    expect((await emit(B.socket, "conversation:join", { conversationId: conv.id })).ok).toBe(true);

    const incoming = once(B.socket, "message:new");
    const ack = await emit(A.socket, "message:send", { conversationId: conv.id, clientId: "abc12345xyz", type: "text", text: "Hello B", sender: String(B.user._id) });
    expect(ack.ok).toBe(true);
    expect(ack.data.senderId).toBe(String(A.user._id)); // client-supplied sender ignored
    expect(await Message.countDocuments()).toBe(1);
    const { message } = await incoming;
    expect(message.text).toBe("Hello B");

    const delivered = once(A.socket, "message:delivered");
    await emit(B.socket, "message:delivered", { messageIds: [message.id] });
    expect((await delivered).messageIds).toEqual([message.id]);

    const read = once(A.socket, "message:read");
    await emit(B.socket, "message:read", { conversationId: conv.id });
    expect((await read).messageIds).toEqual([message.id]);

    // Retry with the same clientId (e.g. after reconnect) does not duplicate.
    const retry = await emit(A.socket, "message:send", { conversationId: conv.id, clientId: "abc12345xyz", type: "text", text: "Hello B" });
    expect(retry.data.id).toBe(message.id);
    expect(await Message.countDocuments()).toBe(1);
  });

  it("relays typing only to conversation members", async () => {
    const A = await connectedUser();
    const B = await connectedUser();
    const C = await connectedUser();
    const conv = await getOrCreateDirect(A.user._id, B.user._id);
    await emit(B.socket, "conversation:join", { conversationId: conv.id });
    const typing = once(B.socket, "typing:update");
    await emit(A.socket, "typing:start", { conversationId: conv.id });
    expect(await typing).toMatchObject({ conversationId: conv.id, userId: String(A.user._id), isTyping: true });

    const denied = await emit(C.socket, "conversation:join", { conversationId: conv.id });
    expect(denied.ok).toBe(false);
    const sendDenied = await emit(C.socket, "message:send", { conversationId: conv.id, clientId: "intruder01", type: "text", text: "x" });
    expect(sendDenied.ok).toBe(false);
  });

  it("validates payloads and rate-limits", async () => {
    const A = await connectedUser();
    const bad = await emit(A.socket, "message:send", { conversationId: "not-an-id" });
    expect(bad).toMatchObject({ ok: false, code: "VALIDATION" });
    let limited = false;
    for (let i = 0; i < 45; i++) {
      const r = await emit(A.socket, "typing:start", { conversationId: "aaaaaaaaaaaaaaaaaaaaaaaa" });
      if (r.code === "RATE_LIMITED") limited = true;
    }
    expect(limited).toBe(true);
  });
});
