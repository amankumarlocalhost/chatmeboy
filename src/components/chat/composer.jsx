"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import * as Popover from "@radix-ui/react-popover";
import { FileText, Headphones, Image as ImageIcon, Mic, Paperclip, Pencil, Send, Smile, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlay";
import { Button, IconButton } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Spinner } from "@/components/ui/form-controls";
import { useChatStore } from "@/store/use-chat-store.hook";
import { useVoiceRecorder } from "@/hooks/use-utils.hook";
import { getSocket } from "@/lib/socket-client.utility";
import { editMessage, sendMessage } from "@/lib/chat-actions.utility";
import { formatBytes, formatDuration } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

const EmojiPicker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[380px] w-[320px] items-center justify-center">
      <Spinner />
    </div>
  ),
});

const ACCEPT = {
  media: "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime",
  document: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,application/pdf",
  audio: "audio/*",
};

function kindOf(file) {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("video/")) return "video";
  if (file.type.startsWith("audio/")) return "audio";
  return "document";
}

function ReplyBar({ msg, onClose }) {
  const meId = useChatStore((s) => s.me?.id);
  const author = useChatStore((s) => s.users[msg.senderId]);
  const label = { image: "📷 Photo", video: "🎥 Video", voice: "🎤 Voice message", audio: "🎵 Audio", document: `📄 ${msg.media?.name || "Document"}` }[msg.type];
  return (
    <div className="flex items-center gap-2 px-3 pt-2 animate-fade">
      <div className="flex min-w-0 flex-1 overflow-hidden rounded-lg bg-zinc-100 dark:bg-ink-850">
        <span className="w-1 shrink-0 bg-brand-500" />
        <div className="min-w-0 px-3 py-2">
          <p className="text-xs font-medium text-brand-700 dark:text-brand-400">{msg.senderId === meId ? "You" : author?.fullName}</p>
          <p className="truncate text-xs text-zinc-600 dark:text-ink-400">{msg.text || label}</p>
        </div>
      </div>
      <IconButton label="Cancel reply" size="icon-sm" onClick={onClose}>
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}

export const Composer = forwardRef(function Composer({ conv }, ref) {
  const meId = useChatStore((s) => s.me?.id);
  const limits = useChatStore((s) => s.config.limits);
  const replyTo = useChatStore((s) => s.replyTo[conv.id]);
  const editing = useChatStore((s) => (s.editing?.conversationId === conv.id ? s.editing : null));
  const setReplyTo = useChatStore((s) => s.setReplyTo);
  const setEditing = useChatStore((s) => s.setEditing);
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [caption, setCaption] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState(null);
  const [mentionIds, setMentionIds] = useState([]);
  const taRef = useRef(null);
  const fileRefs = { media: useRef(null), document: useRef(null), audio: useRef(null) };
  const typingRef = useRef({ active: false, timer: null, last: 0 });
  const recorder = useVoiceRecorder();
  const drafts = useRef({});

  const isGroup = conv.type === "group";
  const members = useMemo(() => conv.participants.filter((p) => p.id !== meId), [conv.participants, meId]);

  /* -------- drafts per conversation -------- */
  useEffect(() => {
    setText(drafts.current[conv.id] || "");
    setMentionIds([]);
    return () => stopTyping();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conv.id]);
  useEffect(() => {
    drafts.current[conv.id] = text;
  }, [text, conv.id]);

  useEffect(() => {
    if (editing) {
      setText(editing.text);
      taRef.current?.focus();
    }
  }, [editing]);
  useEffect(() => {
    if (replyTo) taRef.current?.focus();
  }, [replyTo]);

  /* -------- autosize -------- */
  useEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [text]);

  /* -------- typing indicator -------- */
  const stopTyping = useCallback(() => {
    const t = typingRef.current;
    clearTimeout(t.timer);
    if (t.active) getSocket().emit("typing:stop", { conversationId: conv.id }, () => {});
    t.active = false;
  }, [conv.id]);

  const onTyping = () => {
    const t = typingRef.current;
    const now = Date.now();
    if (!t.active || now - t.last > 3000) {
      getSocket().emit("typing:start", { conversationId: conv.id }, () => {});
      t.active = true;
      t.last = now;
    }
    clearTimeout(t.timer);
    t.timer = setTimeout(stopTyping, 3500);
  };

  /* -------- attachments -------- */
  const attach = useCallback(
    (file) => {
      if (!file) return;
      const kind = kindOf(file);
      const maxMb = { image: limits.imageMB, video: limits.videoMB, audio: limits.audioMB, document: limits.documentMB }[kind];
      if (maxMb && file.size > maxMb * 1048576) return toast.error(`File is too large. Max ${maxMb} MB for ${kind}s.`);
      if (/\.(exe|msi|bat|cmd|scr|ps1|sh|js|jar|apk|dll|html?|svg)$/i.test(file.name)) return toast.error("This file type isn't allowed");
      setAttachment({ file, kind, url: kind === "document" ? null : URL.createObjectURL(file) });
      setCaption(text);
    },
    [limits, text]
  );
  useImperativeHandle(ref, () => ({ attach }), [attach]);

  const onPick = (e) => {
    attach(e.target.files?.[0]);
    e.target.value = "";
  };

  const onPaste = (e) => {
    const file = [...(e.clipboardData?.files || [])][0];
    if (file) {
      e.preventDefault();
      attach(file);
    }
  };

  const sendAttachment = () => {
    const { file, kind } = attachment;
    sendMessage({ conversationId: conv.id, type: kind, text: caption.trim(), file, kind, replyTo });
    setAttachment(null);
    setCaption("");
    setText("");
  };

  /* -------- mentions -------- */
  const onChange = (e) => {
    const v = e.target.value;
    setText(v);
    onTyping();
    if (isGroup) {
      const caret = e.target.selectionStart;
      const m = /(^|\s)@([a-z0-9_.]{0,24})$/i.exec(v.slice(0, caret));
      setMentionQuery(m ? m[2].toLowerCase() : null);
    }
  };
  const mentionMatches = mentionQuery === null ? [] : members.filter((p) => p.username.includes(mentionQuery) || p.fullName.toLowerCase().includes(mentionQuery)).slice(0, 6);
  const pickMention = (p) => {
    const ta = taRef.current;
    const caret = ta.selectionStart;
    const before = text.slice(0, caret).replace(/@([a-z0-9_.]{0,24})$/i, `@${p.username} `);
    setText(before + text.slice(caret));
    setMentionIds((ids) => [...new Set([...ids, p.id])]);
    setMentionQuery(null);
    setTimeout(() => ta.focus(), 0);
  };

  /* -------- send -------- */
  const submit = () => {
    const body = text.trim();
    if (!body) return;
    stopTyping();
    if (editing) {
      if (body !== editing.text) editMessage(editing, body);
      setEditing(null);
      setText("");
      return;
    }
    const mentions = mentionIds.filter((id) => members.some((m) => m.id === id && body.includes(`@${m.username}`)));
    sendMessage({ conversationId: conv.id, type: "text", text: body, replyTo, mentions });
    setText("");
    setMentionIds([]);
  };

  const onKeyDown = (e) => {
    if (mentionMatches.length && (e.key === "Enter" || e.key === "Tab")) {
      e.preventDefault();
      return pickMention(mentionMatches[0]);
    }
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
    if (e.key === "Escape") {
      if (editing) {
        setEditing(null);
        setText("");
      } else if (replyTo) setReplyTo(conv.id, null);
    }
  };

  /* -------- voice -------- */
  const startRecording = async () => {
    try {
      await recorder.start();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const sendRecording = async () => {
    const res = await recorder.stop();
    if (!res || res.duration < 1) return;
    const ext = res.blob.type.includes("ogg") ? "ogg" : res.blob.type.includes("mp4") ? "m4a" : "webm";
    const file = new File([res.blob], `voice-${Date.now()}.${ext}`, { type: res.blob.type });
    sendMessage({ conversationId: conv.id, type: "voice", file, kind: "voice", duration: res.duration, waveform: res.waveform, replyTo });
  };

  if (recorder.state === "recording") {
    return (
      <div className="flex items-center gap-3 bg-zinc-50 px-4 py-3 dark:bg-ink-800">
        <IconButton label="Discard recording" onClick={recorder.cancel} className="text-red-500 dark:text-red-400">
          <Trash2 className="h-5 w-5" />
        </IconButton>
        <span className="flex items-center gap-2 text-sm tabular-nums text-red-600 dark:text-red-400">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500" />
          {formatDuration(recorder.seconds)}
        </span>
        <div className="flex h-8 flex-1 items-center justify-end gap-[2px] overflow-hidden">
          {recorder.levels.map((l, i) => (
            <span key={i} className="w-[3px] shrink-0 rounded-full bg-brand-500" style={{ height: `${Math.max(10, l * 100)}%` }} />
          ))}
        </div>
        <Button size="icon" onClick={sendRecording} aria-label="Send voice message">
          <Send className="h-5 w-5" />
        </Button>
      </div>
    );
  }

  return (
    <div className="relative bg-zinc-50 dark:bg-ink-800">
      {editing && (
        <div className="flex items-center gap-2 px-4 pt-2 text-xs text-brand-700 dark:text-brand-400">
          <Pencil className="h-3.5 w-3.5" />
          <span className="flex-1 truncate">Editing message</span>
          <button
            onClick={() => {
              setEditing(null);
              setText("");
            }}
            className="rounded-full p-1 hover:bg-zinc-200 dark:hover:bg-ink-700"
            aria-label="Cancel edit"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {replyTo && !editing && <ReplyBar msg={replyTo} onClose={() => setReplyTo(conv.id, null)} />}

      {mentionMatches.length > 0 && (
        <div className="absolute bottom-full left-3 right-3 mb-1 max-h-60 overflow-y-auto rounded-xl border border-zinc-100 bg-white py-1 shadow-xl dark:border-ink-700 dark:bg-ink-800">
          {mentionMatches.map((p) => (
            <button key={p.id} onMouseDown={(e) => e.preventDefault()} onClick={() => pickMention(p)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-ink-700">
              <Avatar src={p.avatarUrl} name={p.fullName} size="xs" />
              <span className="text-sm">{p.fullName}</span>
              <span className="text-xs text-zinc-500">@{p.username}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex items-end gap-1 px-2 py-2 sm:px-3">
        <Popover.Root open={emojiOpen} onOpenChange={setEmojiOpen}>
          <Popover.Trigger asChild>
            <IconButton label="Emoji" active={emojiOpen}>
              <Smile className="h-6 w-6" />
            </IconButton>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content side="top" align="start" sideOffset={8} className="z-50 animate-pop">
              <EmojiPicker
                theme={typeof document !== "undefined" && document.documentElement.classList.contains("dark") ? "dark" : "light"}
                lazyLoadEmojis
                previewConfig={{ showPreview: false }}
                width={320}
                height={380}
                onEmojiClick={(e) => {
                  const ta = taRef.current;
                  const pos = ta?.selectionStart ?? text.length;
                  setText(text.slice(0, pos) + e.emoji + text.slice(pos));
                  setTimeout(() => {
                    ta?.focus();
                    ta?.setSelectionRange(pos + e.emoji.length, pos + e.emoji.length);
                  }, 0);
                }}
              />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        {!editing && (
          <Popover.Root>
            <Popover.Trigger asChild>
              <IconButton label="Attach">
                <Paperclip className="h-5 w-5" />
              </IconButton>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content side="top" align="start" sideOffset={8} className="z-50 w-52 animate-pop rounded-xl border border-zinc-100 bg-white py-2 shadow-xl dark:border-ink-700 dark:bg-ink-800">
                {[
                  ["media", ImageIcon, "Photos & videos", "text-sky-500"],
                  ["document", FileText, "Document", "text-violet-500"],
                  ["audio", Headphones, "Audio", "text-orange-500"],
                ].map(([k, Icon, label, color]) => (
                  <Popover.Close asChild key={k}>
                    <button onClick={() => fileRefs[k].current?.click()} className="flex w-full items-center gap-3 px-4 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-ink-700">
                      <Icon className={cn("h-5 w-5", color)} />
                      {label}
                    </button>
                  </Popover.Close>
                ))}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
        )}
        <input ref={fileRefs.media} type="file" accept={ACCEPT.media} className="hidden" onChange={onPick} />
        <input ref={fileRefs.document} type="file" accept={ACCEPT.document} className="hidden" onChange={onPick} />
        <input ref={fileRefs.audio} type="file" accept={ACCEPT.audio} className="hidden" onChange={onPick} />

        <textarea
          ref={taRef}
          rows={1}
          value={text}
          onChange={onChange}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onBlur={() => setTimeout(() => setMentionQuery(null), 150)}
          placeholder="Type a message"
          aria-label="Message"
          maxLength={4096}
          className="mx-1 max-h-[140px] min-h-10 flex-1 resize-none rounded-lg bg-white px-3 py-2.5 text-[15px] leading-5 placeholder:text-zinc-500 focus:outline-none dark:bg-ink-700 dark:placeholder:text-ink-400"
        />

        {text.trim() ? (
          <Button size="icon" onClick={submit} aria-label={editing ? "Save edit" : "Send"}>
            <Send className="h-5 w-5" />
          </Button>
        ) : (
          <IconButton label="Record voice message" onClick={startRecording}>
            <Mic className="h-6 w-6" />
          </IconButton>
        )}
      </div>

      <Dialog open={!!attachment} onOpenChange={(o) => !o && setAttachment(null)} title={attachment ? `Send ${attachment.kind}` : ""}>
        {attachment && (
          <div className="space-y-4 p-5">
            <div className="flex max-h-[50dvh] items-center justify-center overflow-hidden rounded-xl bg-zinc-100 dark:bg-ink-850">
              {attachment.kind === "image" && <img src={attachment.url} alt="" className="max-h-[50dvh] object-contain" />}
              {attachment.kind === "video" && <video src={attachment.url} controls className="max-h-[50dvh] w-full" />}
              {attachment.kind === "audio" && <audio src={attachment.url} controls className="w-full p-4" />}
              {attachment.kind === "document" && (
                <div className="flex flex-col items-center gap-2 p-8 text-center">
                  <FileText className="h-12 w-12 text-brand-600" />
                  <p className="break-all text-sm font-medium">{attachment.file.name}</p>
                  <p className="text-xs text-zinc-500">{formatBytes(attachment.file.size)}</p>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <input
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendAttachment()}
                placeholder="Add a caption…"
                maxLength={1024}
                className="h-11 flex-1 rounded-lg bg-zinc-100 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:bg-ink-800"
                autoFocus
              />
              <Button size="icon" onClick={sendAttachment} aria-label="Send attachment">
                <Send className="h-5 w-5" />
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
});
