"use client";
import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { Archive, ArchiveRestore, BellOff, ChevronDown, LogOut, MailCheck, Pin, PinOff, Trash2, Volume2 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { MessageStatus } from "@/components/messages/message-status";
import { conversationTitle, useChatStore, useDirectPeer } from "@/store/use-chat-store.hook";
import { formatListDate, messagePreview } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";
import { markRead, updateChat } from "@/lib/chat-actions.utility";

function TypingLabel({ convId, isGroup }) {
  const typers = useChatStore(useShallow((s) => Object.keys(s.typing[convId] || {})));
  const users = useChatStore((s) => s.users);
  if (!typers.length) return null;
  const label = isGroup ? `${users[typers[0]]?.fullName?.split(" ")[0] || "Someone"} is typing…` : "typing…";
  return <span className="truncate text-brand-600 dark:text-brand-400">{label}</span>;
}

export const ChatListItem = memo(function ChatListItem({ conv, active, onOpen, onDelete, onLeave }) {
  const meId = useChatStore((s) => s.me?.id);
  const users = useChatStore((s) => s.users);
  const hasTyping = useChatStore((s) => Object.keys(s.typing[conv.id] || {}).length > 0);
  const peer = useDirectPeer(conv);
  const { title, avatarUrl } = conversationTitle(conv, peer);
  const lm = conv.lastMessage;
  const mine = lm && lm.senderId === meId && lm.type !== "system";
  const senderPrefix = conv.type === "group" && lm && !mine && lm.type !== "system" ? `${users[lm.senderId]?.fullName?.split(" ")[0] || ""}: ` : "";

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(conv.id)}
      onKeyDown={(e) => e.key === "Enter" && onOpen(conv.id)}
      className={cn(
        "group relative flex cursor-pointer items-center gap-3 px-3 py-2.5 outline-none transition-colors hover:bg-zinc-50 focus-visible:bg-zinc-100 dark:hover:bg-ink-850",
        active && "bg-zinc-100 hover:bg-zinc-100 dark:bg-ink-800 dark:hover:bg-ink-800"
      )}
    >
      <Avatar src={avatarUrl} name={title} group={conv.type === "group"} online={!!peer?.isOnline} />
      <div className="min-w-0 flex-1 border-b border-zinc-100 pb-2.5 group-last:border-0 dark:border-ink-800">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[15px] font-medium text-zinc-900 dark:text-ink-200">{title}</span>
          <span className={cn("shrink-0 text-xs", conv.unread ? "font-medium text-brand-600 dark:text-brand-400" : "text-zinc-500 dark:text-ink-400")}>
            {formatListDate(lm?.createdAt || conv.lastMessageAt)}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-zinc-500 dark:text-ink-400">
          {hasTyping ? (
            <TypingLabel convId={conv.id} isGroup={conv.type === "group"} />
          ) : (
            <>
              {mine && !lm.deletedForEveryone && <MessageStatus status={lm.status} />}
              <span className={cn("truncate", lm?.deletedForEveryone && "italic")}>
                {conv.disabled ? "This conversation is no longer available" : lm ? senderPrefix + messagePreview(lm, users) : conv.type === "group" ? "Group created" : "Start the conversation"}
              </span>
            </>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            {conv.muted && <BellOff className="h-3.5 w-3.5" aria-label="Muted" />}
            {conv.pinned && <Pin className="h-3.5 w-3.5 rotate-45" aria-label="Pinned" />}
            {conv.unread > 0 && (
              <span className={cn("flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold text-white dark:text-ink-950", conv.muted ? "bg-zinc-400" : "bg-brand-500")}>
                {conv.unread > 99 ? "99+" : conv.unread}
              </span>
            )}
            <span onClick={(e) => e.stopPropagation()} className="w-0 overflow-hidden transition-all group-hover:w-5 group-focus-within:w-5 max-md:w-5">
              <Menu
                trigger={
                  <button className="rounded p-0.5 text-zinc-500 hover:text-zinc-800 dark:hover:text-ink-200" aria-label="Chat options">
                    <ChevronDown className="h-4 w-4" />
                  </button>
                }
              >
                <MenuItem icon={conv.archived ? ArchiveRestore : Archive} onSelect={() => updateChat(conv.id, { archived: !conv.archived }, conv.archived ? "Chat unarchived" : "Chat archived")}>
                  {conv.archived ? "Unarchive chat" : "Archive chat"}
                </MenuItem>
                <MenuItem icon={conv.muted ? Volume2 : BellOff} onSelect={() => updateChat(conv.id, { muted: conv.muted ? false : "always" }, conv.muted ? "Notifications on" : "Muted")}>
                  {conv.muted ? "Unmute notifications" : "Mute notifications"}
                </MenuItem>
                <MenuItem icon={conv.pinned ? PinOff : Pin} onSelect={() => updateChat(conv.id, { pinned: !conv.pinned })}>
                  {conv.pinned ? "Unpin chat" : "Pin chat"}
                </MenuItem>
                {conv.unread > 0 && (
                  <MenuItem icon={MailCheck} onSelect={() => markRead(conv.id)}>
                    Mark as read
                  </MenuItem>
                )}
                <MenuSeparator />
                {conv.type === "group" && !conv.disabled ? (
                  <MenuItem icon={LogOut} danger onSelect={() => onLeave(conv)}>
                    Exit group
                  </MenuItem>
                ) : (
                  conv.type === "direct" && (
                    <MenuItem icon={Trash2} danger onSelect={() => onDelete(conv)}>
                      Delete chat
                    </MenuItem>
                  )
                )}
              </Menu>
            </span>
          </span>
        </div>
      </div>
    </div>
  );
});
