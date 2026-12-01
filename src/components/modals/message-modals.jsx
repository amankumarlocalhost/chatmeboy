"use client";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Check, Download, Search, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/overlay";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Field, Select, Spinner, Textarea } from "@/components/ui/form-controls";
import { downloadFile } from "@/components/messages/media-content";
import { conversationTitle, useChatStore } from "@/store/use-chat-store.hook";
import { api } from "@/lib/api-client.utility";
import { deleteMessage, reactToMessage } from "@/lib/chat-actions.utility";
import { cn } from "@/lib/cn.utility";

const EmojiPicker = dynamic(() => import("emoji-picker-react"), { ssr: false, loading: () => <div className="flex h-[400px] items-center justify-center"><Spinner /></div> });

export function ForwardModal({ msg, onClose }) {
  const meId = useChatStore((s) => s.me?.id);
  const conversations = useChatStore((s) => s.conversations);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const list = useMemo(
    () =>
      Object.values(conversations)
        .filter((c) => !c.disabled)
        .map((c) => ({ c, ...conversationTitle(c, c.participants.find((p) => p.id !== meId)) }))
        .filter((x) => x.title.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => new Date(b.c.lastMessageAt) - new Date(a.c.lastMessageAt)),
    [conversations, q, meId]
  );
  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 5 ? (toast.error("You can forward to up to 5 chats"), p) : [...p, id]));
  const send = async () => {
    setBusy(true);
    try {
      await api("/api/messages/forward", { method: "POST", body: { messageId: msg.id, conversationIds: picked } });
      toast.success(`Forwarded to ${picked.length} chat${picked.length > 1 ? "s" : ""}`);
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!msg} onOpenChange={(o) => !o && onClose()} title="Forward message to">
      <div className="flex max-h-[70dvh] flex-col">
        <div className="relative px-4 py-3">
          <Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-9 w-full rounded-lg bg-zinc-100 pl-9 pr-3 text-sm focus:outline-none dark:bg-ink-800" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.map(({ c, title, avatarUrl }) => (
            <button key={c.id} onClick={() => toggle(c.id)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
              <span className={cn("flex h-5 w-5 items-center justify-center rounded border", picked.includes(c.id) ? "border-brand-500 bg-brand-500 text-white" : "border-zinc-300 dark:border-ink-600")}>
                {picked.includes(c.id) && <Check className="h-3.5 w-3.5" />}
              </span>
              <Avatar src={avatarUrl} name={title} group={c.type === "group"} size="sm" />
              <span className="truncate text-sm">{title}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between border-t border-zinc-100 px-4 py-3 dark:border-ink-800">
          <span className="text-xs text-zinc-500">{picked.length} selected</span>
          <Button onClick={send} disabled={!picked.length} loading={busy}>
            <Send className="h-4 w-4" /> Forward
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function DeleteMessageModal({ target, onClose }) {
  const [busy, setBusy] = useState(false);
  if (!target) return null;
  const run = async (scope) => {
    setBusy(true);
    await deleteMessage(target.msg, scope);
    setBusy(false);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title="Delete message?">
      <div className="flex flex-col items-end gap-1 p-4">
        {target.canDeleteAll && (
          <Button variant="ghost" className="text-brand-700 dark:text-brand-400" disabled={busy} onClick={() => run("everyone")}>
            Delete for everyone
          </Button>
        )}
        <Button variant="ghost" className="text-brand-700 dark:text-brand-400" disabled={busy} onClick={() => run("me")}>
          Delete for me
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </Dialog>
  );
}

export function ReactionPickerModal({ msg, onClose }) {
  return (
    <Dialog open={!!msg} onOpenChange={(o) => !o && onClose()} title="React">
      <div className="flex justify-center p-2">
        <EmojiPicker
          theme={typeof document !== "undefined" && document.documentElement.classList.contains("dark") ? "dark" : "light"}
          lazyLoadEmojis
          previewConfig={{ showPreview: false }}
          width="100%"
          height={400}
          onEmojiClick={(e) => {
            reactToMessage(msg, e.emoji);
            onClose();
          }}
        />
      </div>
    </Dialog>
  );
}

const REASONS = [
  ["spam", "Spam"],
  ["harassment", "Harassment or bullying"],
  ["hate", "Hate speech"],
  ["violence", "Violence or threats"],
  ["nudity", "Nudity or sexual content"],
  ["scam", "Scam or fraud"],
  ["impersonation", "Impersonation"],
  ["other", "Something else"],
];

/** target: { messageId?, targetUserId?, groupId?, label } */
export function ReportModal({ target, onClose, onReported }) {
  const [reason, setReason] = useState("spam");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason("spam");
    setDetails("");
  }, [target]);
  const submit = async () => {
    setBusy(true);
    try {
      const { label: _label, ...ids } = target;
      void _label;
      await api("/api/reports", { method: "POST", body: { ...ids, reason, details: details || undefined } });
      toast.success("Report sent. Thanks for helping keep ChatWave safe.");
      onReported?.();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()} title={`Report ${target?.label || ""}`} description="Moderators will review the report. The person isn't notified.">
      <div className="space-y-4 p-5">
        <Field label="Reason" htmlFor="reason">
          <Select id="reason" value={reason} onChange={(e) => setReason(e.target.value)}>
            {REASONS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Details (optional)" htmlFor="details">
          <Textarea id="details" maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Tell us what happened" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={submit} loading={busy}>
            Report
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Full-screen image/video viewer with download. */
export function MediaViewer({ msg, onClose }) {
  const sender = useChatStore((s) => (msg ? s.users[msg.senderId] : null));
  useEffect(() => {
    if (!msg) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [msg, onClose]);
  if (!msg?.media) return null;
  const m = msg.media;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-black/95 animate-fade" role="dialog" aria-modal="true" aria-label="Media viewer">
      <div className="flex items-center gap-3 px-4 py-3 text-white">
        <Avatar src={sender?.avatarUrl} name={sender?.fullName} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{sender?.fullName}</p>
          <p className="text-xs text-white/60">{new Date(msg.createdAt).toLocaleString()}</p>
        </div>
        <button onClick={() => downloadFile(m.url, m.name || `chatwave-${msg.id}`)} className="rounded-full p-2 hover:bg-white/10" aria-label="Download">
          <Download className="h-5 w-5" />
        </button>
        <button onClick={onClose} className="rounded-full p-2 hover:bg-white/10" aria-label="Close">
          <X className="h-6 w-6" />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-4" onClick={onClose}>
        {msg.type === "image" ? (
          <img src={m.url} alt={m.name || ""} className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
        ) : (
          <video src={m.url} controls autoPlay className="max-h-full max-w-full" onClick={(e) => e.stopPropagation()} />
        )}
      </div>
      {msg.text && <p className="px-6 pb-6 text-center text-sm text-white/90">{msg.text}</p>}
    </div>
  );
}
