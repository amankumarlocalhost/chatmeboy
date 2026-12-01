"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Ban, Bell, Camera, Check, Contact, MessageSquare, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Search, Star, UserMinus, UserPlus, Users, Video, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { Input, Spinner, Textarea } from "@/components/ui/form-controls";
import { EmptyState, PanelHeader, Section } from "@/components/ui/panel";
import { useChatStore } from "@/store/use-chat-store.hook";
import { useDebounce } from "@/hooks/use-utils.hook";
import { api, uploadFile } from "@/lib/api-client.utility";
import { openDirectChat } from "@/lib/chat-actions.utility";
import { startCall } from "@/lib/webrtc.utility";
import { getSocket } from "@/lib/socket-client.utility";
import { formatDuration, formatListDate, messagePreview } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

function UserRow({ u, onClick, right, sub }) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 hover:bg-zinc-50 dark:hover:bg-ink-850">
      <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <Avatar src={u.avatarUrl} name={u.fullName} />
        <span className="min-w-0">
          <span className="block truncate text-[15px]">{u.fullName}</span>
          <span className="block truncate text-xs text-zinc-500 dark:text-ink-400">{sub ?? (u.about || `@${u.username}`)}</span>
        </span>
      </button>
      {right}
    </div>
  );
}

/** Search people by @username / name / verified phone, plus the user's contacts. */
function usePeopleSearch() {
  const [q, setQ] = useState("");
  const dq = useDebounce(q, 300);
  const [results, setResults] = useState(null);
  const [contacts, setContacts] = useState(null);
  const [loading, setLoading] = useState(false);
  const [directory, setDirectory] = useState(null);
  const reloadContacts = () => api("/api/contacts").then(setContacts).catch(() => setContacts([]));
  useEffect(() => {
    reloadContacts();
    api("/api/users/directory?limit=100").then((d) => setDirectory(d.items)).catch(() => setDirectory([]));
  }, []);
  useEffect(() => {
    if (dq.trim().length < 2) return setResults(null);
    const ctrl = new AbortController();
    setLoading(true);
    api(`/api/users/search?q=${encodeURIComponent(dq.trim())}`, { signal: ctrl.signal })
      .then(setResults)
      .catch((e) => e.name !== "AbortError" && toast.error(e.message))
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [dq]);
  return { q, setQ, results, contacts, directory, loading, reloadContacts, setContacts };
}

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="relative px-3 py-2">
      <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
      <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-9 w-full rounded-lg bg-zinc-100 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:bg-ink-800" />
    </div>
  );
}

export function NewChatPanel({ onBack }) {
  const openLeft = useChatStore((s) => s.openLeft);
  const { q, setQ, results, contacts, directory, loading, reloadContacts } = usePeopleSearch();
  const add = async (u) => {
    try {
      await api("/api/contacts", { method: "POST", body: { userId: u.id } });
      toast.success(`${u.fullName} added to contacts`);
      reloadContacts();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const contactIds = new Set((contacts || []).map((c) => c.id));
  const others = (directory || []).filter((u) => !contactIds.has(u.id));
  const row = (u) => (
    <UserRow key={u.id} u={u} onClick={() => openDirectChat(u.id)} right={!u.isContact && !contactIds.has(u.id) && (
      <IconButton label="Add to contacts" size="icon-sm" onClick={() => add(u)}><UserPlus className="h-4 w-4" /></IconButton>
    )} />
  );
  const heading = (t) => <p className="px-4 pb-1 pt-4 text-xs font-medium uppercase tracking-wide text-brand-600 dark:text-brand-400">{t}</p>;
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="New chat" onBack={onBack} />
      <SearchBox value={q} onChange={setQ} placeholder="Search name, @username or +phone" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {results ? (
          <>
            {heading("Search results")}
            {loading ? <div className="flex justify-center py-8"><Spinner /></div> : results.length ? results.map(row) : <EmptyState icon={Search} title="No one found" />}
          </>
        ) : (
          <>
            <button onClick={() => openLeft("new-group")} className="flex w-full items-center gap-4 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-ink-850">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-500 text-white"><Users className="h-5 w-5" /></span>
              <span className="text-[15px]">New group</span>
            </button>
            {contacts?.length > 0 && <>{heading("Contacts")}{contacts.map(row)}</>}
            {heading("All people")}
            {!directory ? <div className="flex justify-center py-8"><Spinner /></div> : others.length ? others.map(row) : (
              <EmptyState icon={Users} title={contacts?.length ? "Everyone is already in your contacts" : "No one else here yet"} body="Ask your administrator to create accounts for the people you want to chat with." />
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function NewGroupPanel({ onBack }) {
  const upsertConversation = useChatStore((s) => s.upsertConversation);
  const setActive = useChatStore((s) => s.setActive);
  const openLeft = useChatStore((s) => s.openLeft);
  const { q, setQ, results, directory } = usePeopleSearch();
  const [picked, setPicked] = useState([]);
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const list = results ?? directory ?? [];
  const toggle = (u) => setPicked((p) => (p.some((x) => x.id === u.id) ? p.filter((x) => x.id !== u.id) : [...p, u]));

  const create = async () => {
    setBusy(true);
    try {
      let avatarUploadId;
      if (photo) avatarUploadId = (await uploadFile(photo, "avatar")).id;
      const conv = await api("/api/groups", { method: "POST", body: { name: name.trim(), description: description.trim() || undefined, members: picked.map((u) => u.id), avatarUploadId } });
      upsertConversation(conv);
      getSocket().emit("conversation:join", { conversationId: conv.id }, () => {});
      setActive(conv.id);
      openLeft(null);
      toast.success("Group created");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (step === 2) {
    return (
      <div className="flex h-full flex-col bg-zinc-100 dark:bg-ink-950">
        <PanelHeader title="New group" onBack={() => setStep(1)} />
        <Section className="flex flex-col items-center gap-5">
          <button onClick={() => fileRef.current?.click()} className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full bg-zinc-200 text-zinc-500 hover:bg-zinc-300 dark:bg-ink-800" aria-label="Group photo">
            {photo ? <img src={URL.createObjectURL(photo)} alt="" className="h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-1 text-xs"><Camera className="h-7 w-7" />Add group icon</span>}
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => setPhoto(e.target.files?.[0] || null)} />
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={64} placeholder="Group name (required)" autoFocus />
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={512} placeholder="Description (optional)" />
          <p className="self-start text-xs text-zinc-500">{picked.length} participant{picked.length > 1 ? "s" : ""}: {picked.map((u) => u.fullName).join(", ")}</p>
        </Section>
        <div className="flex justify-center py-6">
          <Button size="icon" className="h-14 w-14" disabled={!name.trim()} loading={busy} onClick={create} aria-label="Create group"><Check className="h-6 w-6" /></Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Add group participants" onBack={onBack} />
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pt-3">
          {picked.map((u) => (
            <button key={u.id} onClick={() => toggle(u)} className="flex items-center gap-1.5 rounded-full bg-zinc-100 py-0.5 pl-0.5 pr-2 text-xs dark:bg-ink-800">
              <Avatar src={u.avatarUrl} name={u.fullName} size="xs" />{u.fullName}<X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}
      <SearchBox value={q} onChange={setQ} placeholder="Search name, @username or +phone" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.map((u) => {
          const on = picked.some((x) => x.id === u.id);
          return <UserRow key={u.id} u={u} onClick={() => toggle(u)} right={<span className={cn("flex h-5 w-5 items-center justify-center rounded-full border", on ? "border-brand-500 bg-brand-500 text-white" : "border-zinc-300 dark:border-ink-600")}>{on && <Check className="h-3 w-3" />}</span>} />;
        })}
        {!list.length && <EmptyState icon={Users} title="Find people to add" body="Search by name, @username or verified phone number." />}
      </div>
      {picked.length > 0 && (
        <div className="flex justify-center py-5">
          <Button size="icon" className="h-14 w-14" onClick={() => setStep(2)} aria-label="Next"><ArrowRight className="h-6 w-6" /></Button>
        </div>
      )}
    </div>
  );
}

export function ContactsPanel({ onBack }) {
  const { q, setQ, results, contacts, loading, reloadContacts, setContacts } = usePeopleSearch();
  const [blocked, setBlocked] = useState([]);
  useEffect(() => {
    api("/api/users/blocked").then(setBlocked).catch(() => {});
  }, []);
  const remove = async (u) => {
    try {
      await api(`/api/contacts/${u.id}`, { method: "DELETE" });
      setContacts((c) => c.filter((x) => x.id !== u.id));
      toast.success("Contact removed");
    } catch (e) {
      toast.error(e.message);
    }
  };
  const add = async (u) => {
    try {
      await api("/api/contacts", { method: "POST", body: { userId: u.id } });
      toast.success("Contact added");
      reloadContacts();
      setQ("");
    } catch (e) {
      toast.error(e.message);
    }
  };
  const block = async (u, on) => {
    try {
      await api(`/api/users/${u.id}/block`, { method: on ? "POST" : "DELETE" });
      setBlocked(await api("/api/users/blocked"));
      toast.success(on ? "Blocked" : "Unblocked");
    } catch (e) {
      toast.error(e.message);
    }
  };
  const list = results ?? contacts;
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Contacts" onBack={onBack} />
      <SearchBox value={q} onChange={setQ} placeholder="Find people to add" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading || !list ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : !list.length ? (
          <EmptyState icon={Contact} title={results ? "No one found" : "No contacts yet"} />
        ) : (
          list.map((u) => (
            <UserRow key={u.id} u={u} onClick={() => openDirectChat(u.id)} right={
              <span className="flex">
                <IconButton label="Message" size="icon-sm" onClick={() => openDirectChat(u.id)}><MessageSquare className="h-4 w-4" /></IconButton>
                {u.isContact ? (
                  <IconButton label="Remove contact" size="icon-sm" onClick={() => remove(u)}><UserMinus className="h-4 w-4" /></IconButton>
                ) : (
                  <IconButton label="Add contact" size="icon-sm" onClick={() => add(u)}><UserPlus className="h-4 w-4" /></IconButton>
                )}
                {!u.blockedByMe && !blocked.some((b) => b.id === u.id) && <IconButton label="Block" size="icon-sm" onClick={() => block(u, true)}><Ban className="h-4 w-4" /></IconButton>}
              </span>
            } />
          ))
        )}
        {blocked.length > 0 && !results && (
          <>
            <p className="px-4 pb-1 pt-5 text-xs font-medium uppercase tracking-wide text-red-600">Blocked</p>
            {blocked.map((u) => (
              <UserRow key={u.id} u={u} sub={`@${u.username}`} right={<Button size="sm" variant="outline" onClick={() => block(u, false)}>Unblock</Button>} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

export function StarredPanel({ onBack }) {
  const users = useChatStore((s) => s.users);
  const meId = useChatStore((s) => s.me?.id);
  const setActive = useChatStore((s) => s.setActive);
  const setJumpTo = useChatStore((s) => s.setJumpTo);
  const openLeft = useChatStore((s) => s.openLeft);
  const [items, setItems] = useState(null);
  useEffect(() => {
    api("/api/messages/starred").then(setItems).catch((e) => {
      setItems([]);
      toast.error(e.message);
    });
  }, []);
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Starred messages" onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!items ? <div className="flex justify-center py-8"><Spinner /></div> : !items.length ? (
          <EmptyState icon={Star} title="No starred messages" body="Tap the menu on any message and choose Star to find it here later." />
        ) : items.map((m) => (
          <button key={m.id} onClick={() => { setJumpTo({ conversationId: m.conversationId, messageId: m.id }); setActive(m.conversationId); openLeft(null); }} className="block w-full border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50 dark:border-ink-800 dark:hover:bg-ink-850">
            <span className="flex justify-between text-xs text-zinc-500"><span>{m.senderId === meId ? "You" : users[m.senderId]?.fullName || "Someone"}</span><span>{formatListDate(m.createdAt)}</span></span>
            <span className="mt-1 line-clamp-3 text-sm">{messagePreview(m, users)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CallsPanel({ onBack }) {
  const [calls, setCalls] = useState(null);
  useEffect(() => {
    api("/api/calls").then(setCalls).catch((e) => {
      setCalls([]);
      toast.error(e.message);
    });
  }, []);
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Calls" onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!calls ? <div className="flex justify-center py-8"><Spinner /></div> : !calls.length ? (
          <EmptyState icon={Phone} title="No calls yet" body="Start a voice or video call from any one-to-one chat." />
        ) : calls.map((c) => {
          const missed = c.status === "missed" || c.status === "rejected";
          const Icon = c.direction === "outgoing" ? PhoneOutgoing : missed ? PhoneMissed : PhoneIncoming;
          return (
            <UserRow key={c.id} u={c.peer} onClick={() => openDirectChat(c.peer.id)} sub={
              <span className={cn("flex items-center gap-1", missed && c.direction === "incoming" && "text-red-600")}>
                <Icon className="h-3.5 w-3.5" />{formatListDate(c.createdAt)}{c.duration ? ` · ${formatDuration(c.duration)}` : ""}
              </span>
            } right={
              <IconButton label={`${c.type} call`} size="icon-sm" onClick={() => startCall({ conversationId: c.conversationId, peer: c.peer, type: c.type })}>
                {c.type === "video" ? <Video className="h-4 w-4" /> : <Phone className="h-4 w-4" />}
              </IconButton>
            } />
          );
        })}
      </div>
    </div>
  );
}

export function NotificationsPanel({ onBack }) {
  const notifications = useChatStore((s) => s.notifications);
  const setNotifications = useChatStore((s) => s.setNotifications);
  const setActive = useChatStore((s) => s.setActive);
  const openLeft = useChatStore((s) => s.openLeft);
  useEffect(() => {
    api("/api/notifications").then(setNotifications).catch(() => {});
  }, [setNotifications]);
  const markAll = () => {
    getSocket().emit("notification:read", { ids: "all" }, () => {});
    setNotifications({ items: notifications.items.map((n) => ({ ...n, read: true })), unread: 0 });
  };
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Notifications" onBack={onBack}>
        {notifications.unread > 0 && <button onClick={markAll} className="text-xs font-medium underline">Mark all read</button>}
      </PanelHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!notifications.items.length ? <EmptyState icon={Bell} title="You're all caught up" body="Mentions, group invites and missed calls appear here." /> : notifications.items.map((n) => (
          <button key={n.id} onClick={() => {
            if (!n.read && /^[a-f0-9]{24}$/.test(n.id)) getSocket().emit("notification:read", { ids: [n.id] }, () => {});
            setNotifications({ items: notifications.items.map((x) => (x.id === n.id ? { ...x, read: true } : x)), unread: Math.max(0, notifications.unread - (n.read ? 0 : 1)) });
            if (n.data?.conversationId) { setActive(n.data.conversationId); openLeft(null); }
          }} className={cn("flex w-full gap-3 border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50 dark:border-ink-800 dark:hover:bg-ink-850", !n.read && "bg-brand-50/60 dark:bg-brand-900/20")}>
            <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand-500")} />
            <span className="min-w-0 flex-1">
              <span className="flex justify-between gap-2 text-sm font-medium"><span className="truncate">{n.title}</span><span className="shrink-0 text-xs font-normal text-zinc-500">{formatListDate(n.createdAt)}</span></span>
              <span className="block text-xs text-zinc-600 dark:text-ink-400">{n.body}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
