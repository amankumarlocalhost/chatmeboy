"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ArrowLeft,
  Ban,
  BellOff,
  Eraser,
  Flag,
  Info,
  LogOut,
  MoreVertical,
  Phone,
  Pin,
  Search,
  Trash2,
  Video,
  Volume2,
  X,
  Archive,
  ArchiveRestore,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { MessageList } from "@/components/messages/message-list";
import { Composer } from "./composer";
import { DeleteMessageModal, ForwardModal, MediaViewer, ReactionPickerModal, ReportModal } from "@/components/modals/message-modals";
import { conversationTitle, useChatStore, useDirectPeer } from "@/store/use-chat-store.hook";
import { api } from "@/lib/api-client.utility";
import { updateChat } from "@/lib/chat-actions.utility";
import { formatLastSeen, WALLPAPERS } from "@/lib/format.utility";
import { startCall } from "@/lib/webrtc.utility";
import { getSocket } from "@/lib/socket-client.utility";
import { cn } from "@/lib/cn.utility";

function Subtitle({ conv, peer }) {
  const meId = useChatStore((s) => s.me?.id);
  const typers = useChatStore(useShallow((s) => Object.keys(s.typing[conv.id] || {})));
  const users = useChatStore((s) => s.users);
  if (typers.length) {
    const names = conv.type === "group" ? typers.map((id) => users[id]?.fullName?.split(" ")[0]).filter(Boolean).join(", ") : "";
    return <span className="text-brand-600 dark:text-brand-400">{names ? `${names} ${typers.length > 1 ? "are" : "is"} typing…` : "typing…"}</span>;
  }
  if (conv.type === "group") {
    const names = conv.participants
      .map((p) => (p.id === meId ? "You" : p.fullName))
      .sort((a, b) => (a === "You") - (b === "You"))
      .join(", ");
    return <span>{names}</span>;
  }
  if (peer?.blockedByMe) return <span>Blocked</span>;
  return <span>{formatLastSeen(peer) || " "}</span>;
}

function PinnedBar({ conv, onJump }) {
  const pinned = useChatStore(
    useShallow((s) =>
      (s.messages[conv.id]?.items || [])
        .filter((m) => m.pinned && !m.deletedForEveryone)
        .map((m) => m.id)
    )
  );
  const items = useChatStore((s) => s.messages[conv.id]?.items);
  const [remote, setRemote] = useState([]);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    api(`/api/chats/${conv.id}/media?kind=pinned`).then(setRemote).catch(() => {});
  }, [conv.id, pinned.length]);
  const all = useMemo(() => {
    const map = new Map(remote.map((m) => [m.id, m]));
    for (const id of pinned) {
      const m = items?.find((x) => x.id === id);
      if (m) map.set(id, m);
    }
    return [...map.values()].filter((m) => (items?.find((x) => x.id === m.id)?.pinned ?? true) && !m.deletedForEveryone);
  }, [remote, pinned, items]);
  if (!all.length) return null;
  const current = all[idx % all.length];
  return (
    <button
      onClick={() => {
        onJump(current.id);
        setIdx((i) => i + 1);
      }}
      className="flex shrink-0 items-center gap-3 border-b border-zinc-200 bg-white px-4 py-2 text-left text-sm hover:bg-zinc-50 dark:border-ink-800 dark:bg-ink-900 dark:hover:bg-ink-850"
    >
      <Pin className="h-4 w-4 shrink-0 rotate-45 text-zinc-500" />
      <span className="min-w-0 flex-1 truncate text-zinc-700 dark:text-ink-200">{current.text || current.media?.name || "Pinned media"}</span>
      {all.length > 1 && <span className="text-xs text-zinc-400">{(idx % all.length) + 1}/{all.length}</span>}
    </button>
  );
}

export function ChatPanel() {
  const activeId = useChatStore((s) => s.activeId);
  const conv = useChatStore((s) => s.conversations[s.activeId]);
  const me = useChatStore((s) => s.me);
  const setActive = useChatStore((s) => s.setActive);
  const openRight = useChatStore((s) => s.openRight);
  const rightPanel = useChatStore((s) => s.rightPanel);
  const setReplyTo = useChatStore((s) => s.setReplyTo);
  const setEditing = useChatStore((s) => s.setEditing);
  const upsertUser = useChatStore((s) => s.upsertUser);
  const removeConversation = useChatStore((s) => s.removeConversation);
  const peer = useDirectPeer(conv);
  const composerRef = useRef(null);
  const jumpRef = useRef(null);
  const [forwardMsg, setForwardMsg] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [reactMsg, setReactMsg] = useState(null);
  const [report, setReport] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!activeId) return;
    const s = getSocket();
    s.emit("conversation:join", { conversationId: activeId }, () => {});
    return () => s.emit("conversation:leave", { conversationId: activeId }, () => {});
  }, [activeId]);

  const actions = useMemo(
    () => ({
      reply: (m) => setReplyTo(m.conversationId, m),
      edit: (m) => setEditing(m),
      forward: setForwardMsg,
      delete: (msg, canDeleteAll) => setDeleteTarget({ msg, canDeleteAll }),
      react: setReactMsg,
      report: (m) => setReport({ messageId: m.id, label: "message" }),
      openMedia: setViewer,
      jump: (id) => jumpRef.current?.(id),
    }),
    [setReplyTo, setEditing]
  );

  const onJump = useCallback((id) => jumpRef.current?.(id), []);

  if (!conv) return null;
  const { title, avatarUrl } = conversationTitle(conv, peer);
  const isGroup = conv.type === "group";
  const isAdmin = isGroup && conv.group?.adminIds.includes(me?.id);
  const adminsOnly = isGroup && conv.group?.settings.onlyAdminsCanSend && !isAdmin;
  const blocked = !isGroup && (peer?.blockedByMe || conv.blockedMe);
  const wallpaper = WALLPAPERS[me?.appearance?.wallpaper] || WALLPAPERS.default;

  const toggleBlock = async () => {
    try {
      if (peer.blockedByMe) await api(`/api/users/${peer.id}/block`, { method: "DELETE" });
      else await api(`/api/users/${peer.id}/block`, { method: "POST" });
      upsertUser({ ...peer, blockedByMe: !peer.blockedByMe });
      toast.success(peer.blockedByMe ? `Unblocked ${peer.fullName}` : `Blocked ${peer.fullName}`);
    } catch (e) {
      toast.error(e.message);
    }
  };

  const runConfirm = async () => {
    setBusy(true);
    try {
      if (confirm === "clear") await updateChat(conv.id, { clear: true }, "Chat cleared");
      if (confirm === "delete") {
        await api(`/api/chats/${conv.id}`, { method: "DELETE" });
        removeConversation(conv.id);
      }
      if (confirm === "leave") {
        await api(`/api/groups/${conv.id}/leave`, { method: "POST" });
        removeConversation(conv.id);
      }
      if (confirm === "block") await toggleBlock();
      setConfirm(null);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="relative flex h-full min-w-0 flex-1 flex-col"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes("Files")) {
          e.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={(e) => e.currentTarget === e.target && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f && !blocked && !adminsOnly && !conv.disabled) composerRef.current?.attach(f);
      }}
    >
      <header className="flex h-16 shrink-0 items-center gap-2 border-l border-zinc-200 bg-zinc-50 px-2 sm:px-4 dark:border-ink-800 dark:bg-ink-800">
        <IconButton label="Back" className="md:hidden" onClick={() => setActive(null)}>
          <ArrowLeft className="h-5 w-5" />
        </IconButton>
        <button onClick={() => openRight(rightPanel === "info" ? null : "info")} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <Avatar src={avatarUrl} name={title} group={isGroup} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-medium text-zinc-900 dark:text-ink-200">{title}</span>
            <span className="block truncate text-xs text-zinc-500 dark:text-ink-400">
              <Subtitle conv={conv} peer={peer} />
            </span>
          </span>
        </button>
        {!isGroup && !blocked && !conv.disabled && (
          <>
            <IconButton label="Video call" onClick={() => startCall({ conversationId: conv.id, peer, type: "video" })}>
              <Video className="h-5 w-5" />
            </IconButton>
            <IconButton label="Voice call" onClick={() => startCall({ conversationId: conv.id, peer, type: "audio" })}>
              <Phone className="h-5 w-5" />
            </IconButton>
          </>
        )}
        <IconButton label="Search in conversation" active={rightPanel === "search"} onClick={() => openRight(rightPanel === "search" ? null : "search")}>
          <Search className="h-5 w-5" />
        </IconButton>
        <Menu
          trigger={
            <IconButton label="More options">
              <MoreVertical className="h-5 w-5" />
            </IconButton>
          }
        >
          <MenuItem icon={Info} onSelect={() => openRight("info")}>
            {isGroup ? "Group info" : "Contact info"}
          </MenuItem>
          <MenuItem icon={conv.muted ? Volume2 : BellOff} onSelect={() => updateChat(conv.id, { muted: conv.muted ? false : "always" }, conv.muted ? "Notifications on" : "Chat muted")}>
            {conv.muted ? "Unmute notifications" : "Mute notifications"}
          </MenuItem>
          <MenuItem icon={conv.archived ? ArchiveRestore : Archive} onSelect={() => updateChat(conv.id, { archived: !conv.archived }, conv.archived ? "Unarchived" : "Archived")}>
            {conv.archived ? "Unarchive chat" : "Archive chat"}
          </MenuItem>
          <MenuItem icon={X} onSelect={() => setActive(null)}>
            Close chat
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={Eraser} onSelect={() => setConfirm("clear")}>
            Clear chat
          </MenuItem>
          {!isGroup && peer && (
            <MenuItem icon={Ban} danger={!peer.blockedByMe} onSelect={() => (peer.blockedByMe ? toggleBlock() : setConfirm("block"))}>
              {peer.blockedByMe ? "Unblock" : "Block"} {peer.fullName?.split(" ")[0]}
            </MenuItem>
          )}
          <MenuItem icon={Flag} danger onSelect={() => setReport(isGroup ? { groupId: conv.group.id, label: "group" } : { targetUserId: peer?.id, label: peer?.fullName })}>
            Report {isGroup ? "group" : "contact"}
          </MenuItem>
          {isGroup ? (
            !conv.disabled && (
              <MenuItem icon={LogOut} danger onSelect={() => setConfirm("leave")}>
                Exit group
              </MenuItem>
            )
          ) : (
            <MenuItem icon={Trash2} danger onSelect={() => setConfirm("delete")}>
              Delete chat
            </MenuItem>
          )}
        </Menu>
      </header>

      <PinnedBar conv={conv} onJump={onJump} />

      <div className={cn("flex min-h-0 flex-1 flex-col", wallpaper)}>
        <MessageList key={conv.id} conv={conv} actions={actions} jumpRef={jumpRef} />
      </div>

      {conv.disabled ? (
        <p className="bg-zinc-50 px-4 py-4 text-center text-sm text-zinc-500 dark:bg-ink-800 dark:text-ink-400">This conversation is no longer available.</p>
      ) : blocked ? (
        <div className="bg-zinc-50 px-4 py-4 text-center text-sm text-zinc-500 dark:bg-ink-800 dark:text-ink-400">
          {peer?.blockedByMe ? (
            <>
              You blocked this contact.{" "}
              <button onClick={toggleBlock} className="font-medium text-brand-600 hover:underline dark:text-brand-400">
                Tap to unblock
              </button>
            </>
          ) : (
            "You can't send messages to this chat."
          )}
        </div>
      ) : adminsOnly ? (
        <p className="bg-zinc-50 px-4 py-4 text-center text-sm text-zinc-500 dark:bg-ink-800 dark:text-ink-400">Only admins can send messages.</p>
      ) : (
        <Composer ref={composerRef} conv={conv} />
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center border-4 border-dashed border-brand-500 bg-brand-500/10 text-lg font-medium text-brand-700 dark:text-brand-300">
          Drop to attach
        </div>
      )}

      <ForwardModal msg={forwardMsg} onClose={() => setForwardMsg(null)} />
      <DeleteMessageModal target={deleteTarget} onClose={() => setDeleteTarget(null)} />
      <ReactionPickerModal msg={reactMsg} onClose={() => setReactMsg(null)} />
      <ReportModal target={report} onClose={() => setReport(null)} />
      <MediaViewer msg={viewer} onClose={() => setViewer(null)} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={{ clear: "Clear this chat?", delete: "Delete this chat?", leave: `Exit "${conv.group?.name}"?`, block: `Block ${peer?.fullName}?` }[confirm]}
        body={
          {
            clear: "Messages will be removed for you only. Others keep their copy.",
            delete: "The chat and its history will be removed for you.",
            leave: "You'll no longer receive messages from this group.",
            block: "Blocked contacts can't message or call you, and won't see your online status, profile photo or status updates.",
          }[confirm]
        }
        confirmLabel={{ clear: "Clear chat", delete: "Delete chat", leave: "Exit group", block: "Block" }[confirm]}
        danger
        loading={busy}
        onConfirm={runConfirm}
      />
    </div>
  );
}
