"use client";
import { memo, useState } from "react";
import {
  Ban,
  ChevronDown,
  Copy,
  CornerUpLeft,
  Flag,
  Forward,
  Pencil,
  Pin,
  PinOff,
  RotateCw,
  SmilePlus,
  Star,
  StarOff,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { MessageStatus } from "./message-status";
import { AudioContent, DocumentContent, ImageContent, VideoContent } from "./media-content";
import { useChatStore } from "@/store/use-chat-store.hook";
import { cancelUpload, flagMessage, reactToMessage, retryMessage } from "@/lib/chat-actions.utility";
import { formatTime, systemText } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const NAME_COLORS = ["text-emerald-700", "text-sky-700", "text-violet-700", "text-amber-700", "text-rose-700", "text-teal-700", "text-indigo-700"];
const nameColor = (id = "") => NAME_COLORS[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % NAME_COLORS.length];

const URL_RE = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

/** Safe rich text: links (http/https only) and @mentions. React escapes everything else. */
function RichText({ text, mentionNames }) {
  const parts = text.split(URL_RE);
  return parts.map((part, i) => {
    if (i % 2 === 1) {
      return (
        <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-sky-600 underline dark:text-sky-400" onClick={(e) => e.stopPropagation()}>
          {part}
        </a>
      );
    }
    if (!mentionNames.length) return <span key={i}>{part}</span>;
    const re = new RegExp(`(@(?:${mentionNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))\\b`, "g");
    return part.split(re).map((seg, j) =>
      j % 2 === 1 ? (
        <span key={`${i}-${j}`} className="font-medium text-sky-600 dark:text-sky-400">
          {seg}
        </span>
      ) : (
        <span key={`${i}-${j}`}>{seg}</span>
      )
    );
  });
}

function ReplyQuote({ reply, onJump }) {
  const meId = useChatStore((s) => s.me?.id);
  const author = useChatStore((s) => s.users[reply.senderId]);
  const label = { image: "📷 Photo", video: "🎥 Video", voice: "🎤 Voice message", audio: "🎵 Audio", document: "📄 Document" }[reply.type];
  return (
    <button onClick={() => onJump(reply.id)} className="mb-1 flex w-full overflow-hidden rounded-md bg-black/5 text-left dark:bg-black/20">
      <span className="w-1 shrink-0 bg-brand-500" />
      <span className="min-w-0 px-2 py-1">
        <span className={cn("block text-xs font-medium", reply.senderId === meId ? "text-brand-700 dark:text-brand-400" : nameColor(reply.senderId))}>
          {reply.senderId === meId ? "You" : author?.fullName || "Unknown"}
        </span>
        <span className="line-clamp-2 text-xs opacity-80">{reply.deleted ? "This message was deleted" : reply.text || label || ""}</span>
      </span>
    </button>
  );
}

function Reactions({ reactions, mine, onToggle }) {
  const users = useChatStore((s) => s.users);
  const meId = useChatStore((s) => s.me?.id);
  if (!reactions?.length) return null;
  const grouped = reactions.reduce((acc, r) => ((acc[r.emoji] ||= []).push(r.userId), acc), {});
  return (
    <div className={cn("-mt-1.5 flex flex-wrap gap-1 px-2", mine ? "justify-end" : "justify-start")}>
      {Object.entries(grouped).map(([emoji, ids]) => (
        <button
          key={emoji}
          onClick={() => onToggle(ids.includes(meId) ? null : emoji)}
          title={ids.map((id) => (id === meId ? "You" : users[id]?.fullName || "Someone")).join(", ")}
          className={cn(
            "flex items-center gap-1 rounded-full border bg-white px-1.5 py-0.5 text-xs shadow-sm dark:bg-ink-800",
            ids.includes(meId) ? "border-brand-300 dark:border-brand-700" : "border-zinc-200 dark:border-ink-700"
          )}
        >
          <span>{emoji}</span>
          {ids.length > 1 && <span className="text-[11px] text-zinc-500">{ids.length}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * One message. `actions` = { reply, forward, edit, delete, report, openMedia, jump }.
 */
export const MessageBubble = memo(function MessageBubble({ msg, mine, isGroup, showName, highlight, canPin, mentionNames, actions }) {
  const sender = useChatStore((s) => s.users[msg.senderId]);
  const users = useChatStore((s) => s.users);
  const [hover, setHover] = useState(false);

  if (msg.type === "system") {
    return (
      <div className="flex justify-center py-1">
        <span className="rounded-lg bg-white/90 px-3 py-1 text-center text-xs text-zinc-600 shadow-sm dark:bg-ink-800 dark:text-ink-400">{systemText(msg, users)}</span>
      </div>
    );
  }

  const local = String(msg.id).startsWith("tmp_");
  const deleted = msg.deletedForEveryone;
  const ageMs = Date.now() - new Date(msg.createdAt).getTime();
  const canEdit = mine && !deleted && !local && ["text", "image", "video"].includes(msg.type) && ageMs < 15 * 60_000;
  const canDeleteAll = mine && !deleted && !local && ageMs < 48 * 3600_000;
  const media = !deleted && msg.media;
  const isVisual = media && (msg.type === "image" || msg.type === "video");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(msg.text || msg.media?.url || "");
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy");
    }
  };

  return (
    <div
      id={`msg-${msg.id}`}
      className={cn("group flex px-[4%] py-0.5 md:px-[6%]", mine ? "justify-end" : "justify-start", showName && "mt-1.5")}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className={cn("flex max-w-[85%] flex-col md:max-w-[65%]", mine ? "items-end" : "items-start")}>
        <div
          className={cn(
            "relative rounded-lg px-2 pb-1.5 pt-1.5 text-[14.2px] leading-[1.35] shadow-[0_1px_0.5px_rgba(11,20,26,0.13)] transition-colors",
            mine ? "bg-bubble-out text-zinc-900 dark:bg-bubble-out-dark dark:text-zinc-50" : "bg-white text-zinc-900 dark:bg-bubble-in-dark dark:text-ink-200",
            showName && (mine ? "rounded-tr-none" : "rounded-tl-none"),
            highlight && "ring-2 ring-amber-400",
            msg.status === "failed" && "ring-1 ring-red-400/70"
          )}
        >
          {/* hover menu */}
          {!local && (
            <div className={cn("absolute right-1 top-1 z-10 transition-opacity", hover ? "opacity-100" : "opacity-0 max-md:opacity-60")}>
              <Menu
                align={mine ? "end" : "start"}
                trigger={
                  <button className={cn("rounded-full p-0.5", isVisual ? "bg-black/30 text-white" : "bg-inherit text-zinc-500 dark:text-ink-400")} aria-label="Message options">
                    <ChevronDown className="h-4 w-4" />
                  </button>
                }
              >
                {!deleted && (
                  <div className="flex gap-1 border-b border-zinc-100 px-2 pb-1.5 dark:border-ink-700">
                    {QUICK_REACTIONS.map((e) => (
                      <button key={e} onClick={() => reactToMessage(msg, e)} className="rounded-full p-1 text-lg transition hover:scale-125 hover:bg-zinc-100 dark:hover:bg-ink-700" aria-label={`React ${e}`}>
                        {e}
                      </button>
                    ))}
                  </div>
                )}
                {!deleted && (
                  <MenuItem icon={CornerUpLeft} onSelect={() => actions.reply(msg)}>
                    Reply
                  </MenuItem>
                )}
                {!deleted && (
                  <MenuItem icon={SmilePlus} onSelect={() => actions.react(msg)}>
                    More reactions
                  </MenuItem>
                )}
                {!deleted && (msg.text || media) && (
                  <MenuItem icon={Copy} onSelect={copy}>
                    {msg.text ? "Copy text" : "Copy link"}
                  </MenuItem>
                )}
                {!deleted && (
                  <MenuItem icon={Forward} onSelect={() => actions.forward(msg)}>
                    Forward
                  </MenuItem>
                )}
                {!deleted && (
                  <MenuItem icon={msg.starred ? StarOff : Star} onSelect={() => flagMessage(msg, { starred: !msg.starred })}>
                    {msg.starred ? "Unstar" : "Star"}
                  </MenuItem>
                )}
                {!deleted && canPin && (
                  <MenuItem icon={msg.pinned ? PinOff : Pin} onSelect={() => flagMessage(msg, { pinned: !msg.pinned })}>
                    {msg.pinned ? "Unpin" : "Pin"}
                  </MenuItem>
                )}
                {canEdit && (
                  <MenuItem icon={Pencil} onSelect={() => actions.edit(msg)}>
                    Edit
                  </MenuItem>
                )}
                <MenuSeparator />
                {!mine && !deleted && (
                  <MenuItem icon={Flag} onSelect={() => actions.report(msg)}>
                    Report
                  </MenuItem>
                )}
                <MenuItem icon={Trash2} danger onSelect={() => actions.delete(msg, canDeleteAll)}>
                  Delete
                </MenuItem>
              </Menu>
            </div>
          )}

          {isGroup && !mine && showName && (
            <p className={cn("mb-0.5 pr-6 text-[12.5px] font-medium", nameColor(msg.senderId))}>{sender?.fullName || "Unknown"}</p>
          )}
          {msg.forwarded && !deleted && <p className="mb-0.5 flex items-center gap-1 text-[11.5px] italic opacity-60"><Forward className="h-3 w-3" />Forwarded</p>}
          {msg.replyTo && !deleted && <ReplyQuote reply={msg.replyTo} onJump={actions.jump} />}

          {deleted ? (
            <p className="flex items-center gap-1.5 pr-16 italic opacity-60">
              <Ban className="h-3.5 w-3.5" />
              {mine ? "You deleted this message" : "This message was deleted"}
            </p>
          ) : (
            <>
              {media && msg.type === "image" && <ImageContent msg={msg} onOpen={actions.openMedia} onCancel={() => cancelUpload(msg)} />}
              {media && msg.type === "video" && <VideoContent msg={msg} onOpen={actions.openMedia} onCancel={() => cancelUpload(msg)} />}
              {media && (msg.type === "voice" || msg.type === "audio") && <AudioContent msg={msg} mine={mine} />}
              {media && msg.type === "document" && <DocumentContent msg={msg} onCancel={() => cancelUpload(msg)} />}
              {msg.text && (
                <p className={cn("whitespace-pre-wrap break-words", media && "mt-1 max-w-[min(18rem,70vw)]")}>
                  <RichText text={msg.text} mentionNames={mentionNames} />
                  {/* spacer so the timestamp never overlaps text */}
                  <span className="inline-block w-[4.5rem]" aria-hidden />
                </p>
              )}
            </>
          )}

          <span
            className={cn(
              "float-right -mb-0.5 ml-2 mt-[-0.9rem] flex items-center gap-1 text-[11px] leading-none",
              isVisual && !msg.text ? "absolute bottom-2.5 right-3 mt-0 rounded bg-black/40 px-1 py-0.5 text-white" : "relative text-zinc-500 dark:text-ink-400"
            )}
          >
            {msg.starred && <Star className="h-3 w-3 fill-current" />}
            {msg.pinned && <Pin className="h-3 w-3" />}
            {msg.edited && !deleted && <span>Edited</span>}
            <span>{formatTime(msg.createdAt)}</span>
            {mine && !deleted && <MessageStatus status={msg.status} />}
          </span>
        </div>
        {msg.status === "failed" && (
          <button onClick={() => retryMessage(msg)} className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline dark:text-red-400">
            <RotateCw className="h-3 w-3" /> {msg.error || "Not sent"} — tap to retry
          </button>
        )}
        <Reactions reactions={msg.reactions} mine={mine} onToggle={(emoji) => reactToMessage(msg, emoji)} />
      </div>
    </div>
  );
});
