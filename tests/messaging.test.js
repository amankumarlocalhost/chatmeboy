import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { call, clearDb, createUser, makeReq, startDb, stopDb, userCookie } from "./helpers.js";
import { Conversation, Message, User } from "../src/server/models/index.model.js";
import { getOrCreateDirect, listConversations, updateChatPrefs } from "../src/server/services/conversation.service.js";
import {
  deleteMessage,
  editMessage,
  listMessages,
  markConversationRead,
  markDelivered,
  reactToMessage,
  searchMessages,
  sendMessage,
} from "../src/server/services/message.service.js";
import { blockUser } from "../src/server/services/user.service.js";
import { GET as getMessages } from "../src/app/api/messages/[id]/route.js";
import { POST as postMessage } from "../src/app/api/messages/route.js";

beforeAll(startDb);
afterAll(stopDb);
beforeEach(clearDb);

let n = 0;
const cid = () => `client_${Date.now()}_${n++}`;
const text = (conversationId, t, extra = {}) => ({ conversationId, clientId: cid(), type: "text", text: t, ...extra });

async function pair() {
  const a = await createUser();
  const b = await createUser();
  const conv = await getOrCreateDirect(a._id, b._id);
  return { a, b, conv };
}

describe("direct conversations", () => {
  it("never creates duplicate direct chats, even concurrently", async () => {
    const a = await createUser();
    const b = await createUser();
    const results = await Promise.all([getOrCreateDirect(a._id, b._id), getOrCreateDirect(b._id, a._id), getOrCreateDirect(a._id, b._id)]);
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await Conversation.countDocuments()).toBe(1);
  });

  it("archives, pins and mutes per user", async () => {
    const { a, b, conv } = await pair();
    await updateChatPrefs(conv.id, a._id, { archived: true, pinned: true, muted: "8h" });
    const [forA] = await listConversations(a._id);
    const [forB] = await listConversations(b._id);
    expect(forA.archived && forA.pinned && forA.muted).toBe(true);
    expect(forB.archived || forB.pinned || forB.muted).toBe(false);
  });
});

describe("sending messages", () => {
  it("persists before acknowledging and increments unread for the recipient", async () => {
    const { a, b, conv } = await pair();
    const { message } = await sendMessage(a, text(conv.id, "hello"));
    expect(message.id).toBeTruthy();
    expect(await Message.countDocuments()).toBe(1);
    const [forB] = await listConversations(b._id);
    expect(forB.unread).toBe(1);
    expect(forB.lastMessage.text).toBe("hello");
  });

  it("is idempotent on clientId (reconnect retries don't duplicate)", async () => {
    const { a, conv } = await pair();
    const payload = text(conv.id, "once");
    const [r1, r2] = await Promise.all([sendMessage(a, payload), sendMessage(a, payload)]);
    expect(r1.message.id).toBe(r2.message.id);
    expect(await Message.countDocuments()).toBe(1);
  });

  it("rejects non-members, ignores client-supplied sender ids", async () => {
    const { conv } = await pair();
    const outsider = await createUser();
    await expect(sendMessage(outsider, text(conv.id, "sneaky"))).rejects.toMatchObject({ status: 404 });

    const { header } = await userCookie(outsider);
    const r = await call(postMessage, makeReq("POST", "/api/messages", { cookie: header, body: { ...text(conv.id, "x"), sender: "000000000000000000000000" } }));
    expect(r.status).toBe(404);
  });

  it("blocks messaging in both directions after a block", async () => {
    const { a, b, conv } = await pair();
    await blockUser(b._id, a._id);
    await expect(sendMessage(a, text(conv.id, "hi"))).rejects.toMatchObject({ status: 403 });
    await expect(sendMessage(b, text(conv.id, "hi"))).rejects.toMatchObject({ status: 403 });
  });

  it("validates that replies belong to the same conversation", async () => {
    const { a, conv } = await pair();
    const other = await pair();
    const { message } = await sendMessage(other.a, text(other.conv.id, "elsewhere"));
    await expect(sendMessage(a, text(conv.id, "reply", { replyTo: message.id }))).rejects.toMatchObject({ status: 400 });
  });
});

describe("history & pagination", () => {
  it("pages with a cursor and hides messages from non-members", async () => {
    const { a, b, conv } = await pair();
    for (let i = 0; i < 25; i++) await sendMessage(i % 2 ? a : b, text(conv.id, `m${i}`));
    const page1 = await listMessages(conv.id, a._id, { limit: 10 });
    expect(page1.messages).toHaveLength(10);
    expect(page1.messages.at(-1).text).toBe("m24");
    expect(page1.hasMoreBefore).toBe(true);
    const page2 = await listMessages(conv.id, a._id, { limit: 10, before: page1.messages[0].id });
    expect(page2.messages.at(-1).text).toBe("m14");

    const outsider = await createUser();
    const { header } = await userCookie(outsider);
    const r = await call(getMessages, makeReq("GET", `/api/messages/${conv.id}`, { cookie: header }), { id: conv.id });
    expect(r.status).toBe(404);
  });

  it("clear chat only affects the user who cleared it", async () => {
    const { a, b, conv } = await pair();
    await sendMessage(a, text(conv.id, "old"));
    await updateChatPrefs(conv.id, a._id, { clear: true });
    await new Promise((r) => setTimeout(r, 5));
    await sendMessage(b, text(conv.id, "new"));
    expect((await listMessages(conv.id, a._id)).messages.map((m) => m.text)).toEqual(["new"]);
    expect((await listMessages(conv.id, b._id)).messages).toHaveLength(2);
  });
});

describe("receipts", () => {
  it("moves sent → delivered → read", async () => {
    const { a, b, conv } = await pair();
    const { message } = await sendMessage(a, text(conv.id, "tick"));
    expect(message.status).toBe("sent");
    await markDelivered(String(b._id), [message.id]);
    expect((await Message.findById(message.id)).deliveryStatus).toBe("delivered");
    await markConversationRead(String(b._id), conv.id);
    expect((await Message.findById(message.id)).deliveryStatus).toBe("read");
    const [forB] = await listConversations(b._id);
    expect(forB.unread).toBe(0);
  });

  it("does not record reads when the reader disabled read receipts", async () => {
    const { a, b, conv } = await pair();
    await User.updateOne({ _id: b._id }, { $set: { "privacy.readReceipts": false } });
    const { message } = await sendMessage(a, text(conv.id, "quiet"));
    await markConversationRead(String(b._id), conv.id);
    const m = await Message.findById(message.id);
    expect(m.deliveryStatus).toBe("delivered");
    expect(m.readBy).toHaveLength(0);
  });

  it("users cannot mark receipts on their own messages", async () => {
    const { a, conv } = await pair();
    const { message } = await sendMessage(a, text(conv.id, "mine"));
    await markDelivered(String(a._id), [message.id]);
    expect((await Message.findById(message.id)).deliveryStatus).toBe("sent");
  });
});

describe("ownership", () => {
  it("only the sender can edit or delete for everyone", async () => {
    const { a, b, conv } = await pair();
    const { message } = await sendMessage(a, text(conv.id, "original"));
    await expect(editMessage(b._id, message.id, "hacked")).rejects.toMatchObject({ status: 403 });
    await expect(deleteMessage(b._id, message.id, "everyone")).rejects.toMatchObject({ status: 403 });
    const edited = await editMessage(a._id, message.id, "edited");
    expect(edited.text).toBe("edited");
    expect(edited.edited).toBe(true);
  });

  it("delete for me hides only for me; delete for everyone tombstones", async () => {
    const { a, b, conv } = await pair();
    const { message: m1 } = await sendMessage(a, text(conv.id, "one"));
    const { message: m2 } = await sendMessage(a, text(conv.id, "two"));
    await deleteMessage(b._id, m1.id, "me");
    expect((await listMessages(conv.id, b._id)).messages.map((m) => m.text)).toEqual(["two"]);
    expect((await listMessages(conv.id, a._id)).messages).toHaveLength(2);
    await deleteMessage(a._id, m2.id, "everyone");
    const forB = (await listMessages(conv.id, b._id)).messages;
    expect(forB[0].deletedForEveryone).toBe(true);
    expect(forB[0].text).toBe("");
  });

  it("reactions are one per user and removable", async () => {
    const { a, b, conv } = await pair();
    const { message } = await sendMessage(a, text(conv.id, "react"));
    await reactToMessage(b._id, message.id, "👍");
    let r = await reactToMessage(b._id, message.id, "❤️");
    expect(r.reactions).toEqual([{ userId: String(b._id), emoji: "❤️" }]);
    r = await reactToMessage(b._id, message.id, null);
    expect(r.reactions).toEqual([]);
  });
});

describe("search", () => {
  it("searches only inside the user's conversations", async () => {
    const { a, conv } = await pair();
    const other = await pair();
    await sendMessage(a, text(conv.id, "the quick brown fox"));
    await sendMessage(other.a, text(other.conv.id, "a quick secret"));
    const inConv = await searchMessages(a._id, "quick", conv.id);
    expect(inConv.map((m) => m.text)).toEqual(["the quick brown fox"]);
    const global = await searchMessages(a._id, "quick");
    expect(global.map((m) => m.text)).toEqual(["the quick brown fox"]);
  });
});
