"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { ChevronsDown, Lock } from "lucide-react";
import { MessageBubble } from "./message-bubble";
import { Spinner } from "@/components/ui/form-controls";
import { useChatStore } from "@/store/use-chat-store.hook";
import { loadMessages, loadNewer, loadOlder, markRead } from "@/lib/chat-actions.utility";
import { formatDayDivider } from "@/lib/format.utility";

const START_INDEX = 1_000_000;
const EMPTY = { items: [], loaded: false, loading: false };

/** Build rows: day dividers, unread separator, and grouping info. */
function buildRows(items, firstUnreadId) {
  const rows = [];
  let lastDay = null;
  let prev = null;
  for (const m of items) {
    const day = new Date(m.createdAt).toDateString();
    if (day !== lastDay) {
      rows.push({ kind: "day", key: `day-${day}`, label: formatDayDivider(m.createdAt) });
      lastDay = day;
      prev = null;
    }
    if (m.id === firstUnreadId) rows.push({ kind: "unread", key: "unread-sep" });
    const showName = !prev || prev.senderId !== m.senderId || prev.type === "system" || new Date(m.createdAt) - new Date(prev.createdAt) > 5 * 60_000;
    rows.push({ kind: "msg", key: m.clientId || m.id, msg: m, showName });
    prev = m;
  }
  return rows;
}

export function MessageList({ conv, actions, jumpRef }) {
  const meId = useChatStore((s) => s.me?.id);
  const bucket = useChatStore((s) => s.messages[conv.id]) || EMPTY;
  const jumpTo = useChatStore((s) => s.jumpTo);
  const setJumpTo = useChatStore((s) => s.setJumpTo);
  const virtuoso = useRef(null);
  const [atBottom, setAtBottom] = useState(true);
  const [highlight, setHighlight] = useState(null);
  const unreadAtOpen = useRef(conv.unread);
  const [firstUnreadId, setFirstUnreadId] = useState(null);
  const firstIndexRef = useRef({ firstKey: null, index: START_INDEX });

  // Initial load (or jump to a search result).
  useEffect(() => {
    const j = useChatStore.getState().jumpTo;
    if (j?.conversationId === conv.id) {
      loadMessages(conv.id, { around: j.messageId });
    } else if (!useChatStore.getState().messages[conv.id]?.loaded) {
      loadMessages(conv.id);
    }
    markRead(conv.id);
  }, [conv.id]);

  // Compute unread separator once, after the first page arrives.
  useEffect(() => {
    if (!bucket.loaded || firstUnreadId !== null) return;
    const fromOthers = bucket.items.filter((m) => m.senderId !== meId && m.type !== "system");
    const n = unreadAtOpen.current;
    setFirstUnreadId(n > 0 && fromOthers.length ? fromOthers[Math.max(0, fromOthers.length - n)].id : "");
  }, [bucket.loaded, bucket.items, firstUnreadId, meId]);

  const rows = useMemo(() => buildRows(bucket.items, firstUnreadId), [bucket.items, firstUnreadId]);

  // Keep scroll position stable when older messages are prepended.
  const prev = firstIndexRef.current;
  let firstItemIndex = prev.index;
  const firstKey = rows[0]?.key ?? null;
  if (prev.firstKey && firstKey !== prev.firstKey) {
    const idx = rows.findIndex((r) => r.key === prev.firstKey);
    if (idx > 0) firstItemIndex = prev.index - idx;
  }
  firstIndexRef.current = { firstKey, index: firstItemIndex };

  const jumpToMessage = useCallback(
    async (messageId) => {
      const idx = rows.findIndex((r) => r.kind === "msg" && r.msg.id === messageId);
      if (idx >= 0) {
        virtuoso.current?.scrollToIndex({ index: idx, align: "center", behavior: "smooth" });
        setHighlight(messageId);
        setTimeout(() => setHighlight(null), 2000);
      } else {
        setJumpTo({ conversationId: conv.id, messageId });
        firstIndexRef.current = { firstKey: null, index: START_INDEX };
        await loadMessages(conv.id, { around: messageId });
      }
    },
    [rows, conv.id, setJumpTo]
  );

  // After a jump-load completes, scroll to and highlight the target.
  useEffect(() => {
    if (!jumpTo || jumpTo.conversationId !== conv.id || !bucket.loaded || bucket.loading) return;
    const idx = rows.findIndex((r) => r.kind === "msg" && r.msg.id === jumpTo.messageId);
    if (idx >= 0) {
      setTimeout(() => virtuoso.current?.scrollToIndex({ index: idx, align: "center" }), 50);
      setHighlight(jumpTo.messageId);
      setTimeout(() => setHighlight(null), 2200);
      setJumpTo(null);
    }
  }, [jumpTo, rows, bucket.loaded, bucket.loading, conv.id, setJumpTo]);

  useEffect(() => {
    if (jumpRef) jumpRef.current = jumpToMessage;
    const onJump = (e) => jumpToMessage(e.detail);
    window.addEventListener("cw:jump", onJump);
    return () => window.removeEventListener("cw:jump", onJump);
  }, [jumpRef, jumpToMessage]);

  const listActions = useMemo(() => ({ ...actions, jump: jumpToMessage }), [actions, jumpToMessage]);
  const isGroup = conv.type === "group";
  const isAdmin = isGroup && conv.group?.adminIds.includes(meId);
  const canPin = !isGroup || !conv.group?.settings.onlyAdminsCanEditInfo || isAdmin;
  const mentionNames = useMemo(() => (isGroup ? conv.participants.map((p) => p.username) : []), [isGroup, conv.participants]);

  const scrollToBottom = async () => {
    if (bucket.hasMoreAfter) {
      firstIndexRef.current = { firstKey: null, index: START_INDEX };
      await loadMessages(conv.id);
    }
    virtuoso.current?.scrollToIndex({ index: rows.length - 1, align: "end", behavior: "smooth" });
  };

  if (!bucket.loaded) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  const initialIndex = (() => {
    if (jumpTo?.conversationId === conv.id) {
      const i = rows.findIndex((r) => r.kind === "msg" && r.msg.id === jumpTo.messageId);
      if (i >= 0) return i;
    }
    const sep = rows.findIndex((r) => r.kind === "unread");
    return sep >= 0 ? sep : Math.max(0, rows.length - 1);
  })();

  return (
    <div className="relative min-h-0 flex-1">
      <Virtuoso
        ref={virtuoso}
        className="h-full"
        data={rows}
        firstItemIndex={firstItemIndex}
        initialTopMostItemIndex={{ index: initialIndex, align: initialIndex === rows.length - 1 ? "end" : "start" }}
        computeItemKey={(_, row) => row.key}
        increaseViewportBy={{ top: 600, bottom: 400 }}
        followOutput={(bottom) => (bottom ? "smooth" : false)}
        atBottomStateChange={(b) => {
          setAtBottom(b);
          if (b && bucket.hasMoreAfter) loadNewer(conv.id);
        }}
        atBottomThreshold={80}
        startReached={() => bucket.hasMoreBefore && loadOlder(conv.id)}
        components={{
          Header: () => (
            <div className="flex justify-center px-4 pb-2 pt-4">
              {bucket.hasMoreBefore ? (
                <Spinner className="h-5 w-5" />
              ) : (
                <p className="flex max-w-md items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-center text-[12px] leading-snug text-amber-900 shadow-sm dark:bg-ink-800 dark:text-amber-200/80">
                  <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                  Messages are encrypted in transit and stored on ChatWave servers. They are not end-to-end encrypted.
                </p>
              )}
            </div>
          ),
          Footer: () => <div className="h-3" />,
        }}
        itemContent={(_, row) => {
          if (row.kind === "day")
            return (
              <div className="flex justify-center py-2">
                <span className="rounded-lg bg-white/95 px-3 py-1 text-xs font-medium text-zinc-600 shadow-sm dark:bg-ink-800 dark:text-ink-400">{row.label}</span>
              </div>
            );
          if (row.kind === "unread")
            return (
              <div className="my-2 bg-white/60 py-1 text-center text-xs font-medium text-brand-700 dark:bg-ink-900/60 dark:text-brand-400">Unread messages</div>
            );
          return (
            <MessageBubble
              msg={row.msg}
              mine={row.msg.senderId === meId}
              isGroup={isGroup}
              showName={row.showName}
              highlight={highlight === row.msg.id}
              canPin={canPin}
              mentionNames={mentionNames}
              actions={listActions}
            />
          );
        }}
      />
      {!atBottom && (
        <button
          onClick={scrollToBottom}
          className="absolute bottom-4 right-5 flex h-10 w-10 items-center justify-center rounded-full bg-white text-zinc-600 shadow-lg hover:bg-zinc-50 dark:bg-ink-800 dark:text-ink-200"
          aria-label="Scroll to latest"
        >
          <ChevronsDown className="h-5 w-5" />
          {conv.unread > 0 && (
            <span className="absolute -top-1.5 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-500 px-1 text-[11px] font-semibold text-white">{conv.unread}</span>
          )}
        </button>
      )}
    </div>
  );
}
