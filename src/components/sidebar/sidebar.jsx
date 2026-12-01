"use client";
import { useEffect, useMemo, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import {
  Archive,
  ArrowLeft,
  Bell,
  BellRing,
  CircleDashed,
  LogOut,
  MessageSquarePlus,
  MoreVertical,
  Phone,
  Search,
  Settings,
  Star,
  Users,
  UserPlus,
  X,
  Contact,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { IconButton } from "@/components/ui/button";
import { ConfirmDialog, Menu, MenuItem, MenuSeparator } from "@/components/ui/overlay";
import { EmptyState } from "@/components/ui/panel";
import { Spinner } from "@/components/ui/form-controls";
import { ChatListItem } from "./chat-list-item";
import { conversationTitle, useChatStore } from "@/store/use-chat-store.hook";
import { useDebounce } from "@/hooks/use-utils.hook";
import { api } from "@/lib/api-client.utility";
import { openDirectChat } from "@/lib/chat-actions.utility";
import { formatListDate } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

const FILTERS = [
  ["all", "All"],
  ["unread", "Unread"],
  ["groups", "Groups"],
];

function SearchResults({ q, conversations, onOpenConv }) {
  const debounced = useDebounce(q, 300);
  const [remote, setRemote] = useState({ users: [], messages: [] });
  const [loading, setLoading] = useState(false);
  const meId = useChatStore((s) => s.me?.id);
  const setJumpTo = useChatStore((s) => s.setJumpTo);
  const allUsers = useChatStore((s) => s.users);

  useEffect(() => {
    if (debounced.trim().length < 2) return setRemote({ users: [], messages: [] });
    const ctrl = new AbortController();
    setLoading(true);
    api(`/api/search?q=${encodeURIComponent(debounced.trim())}`, { signal: ctrl.signal })
      .then(setRemote)
      .catch((e) => e.name !== "AbortError" && toast.error(e.message))
      .finally(() => setLoading(false));
    return () => ctrl.abort();
  }, [debounced]);

  const term = q.trim().toLowerCase();
  const chats = conversations.filter((c) => {
    const peer = c.participants.find((p) => p.id !== meId);
    const { title } = conversationTitle(c, peer);
    return title.toLowerCase().includes(term) || peer?.username?.includes(term.replace(/^@/, ""));
  });
  const knownPeers = new Set(conversations.filter((c) => c.type === "direct").flatMap((c) => c.participants.map((p) => p.id)));
  const people = remote.users.filter((u) => !knownPeers.has(u.id));

  return (
    <div className="flex-1 overflow-y-auto">
      {chats.length > 0 && (
        <Group title="Chats & groups">
          {chats.map((c) => {
            const peer = c.participants.find((p) => p.id !== meId);
            const { title, avatarUrl } = conversationTitle(c, peer);
            return (
              <Row key={c.id} onClick={() => onOpenConv(c.id)} avatar={<Avatar src={avatarUrl} name={title} group={c.type === "group"} size="sm" />} title={title} sub={c.type === "group" ? `${c.participants.length} members` : `@${peer?.username || ""}`} />
            );
          })}
        </Group>
      )}
      {people.length > 0 && (
        <Group title="People">
          {people.map((u) => (
            <Row key={u.id} onClick={() => openDirectChat(u.id)} avatar={<Avatar src={u.avatarUrl} name={u.fullName} size="sm" />} title={u.fullName} sub={`@${u.username}`} />
          ))}
        </Group>
      )}
      {remote.messages.length > 0 && (
        <Group title="Messages">
          {remote.messages.map((m) => {
            const c = conversations.find((x) => x.id === m.conversationId);
            const peer = c?.participants.find((p) => p.id !== meId);
            const { title } = conversationTitle(c, peer);
            return (
              <Row
                key={m.id}
                onClick={() => {
                  setJumpTo({ conversationId: m.conversationId, messageId: m.id });
                  onOpenConv(m.conversationId);
                }}
                title={title || "Chat"}
                sub={`${m.senderId === meId ? "You" : allUsers[m.senderId]?.fullName || ""}: ${m.text}`}
                right={formatListDate(m.createdAt)}
              />
            );
          })}
        </Group>
      )}
      {loading && (
        <div className="flex justify-center py-6">
          <Spinner />
        </div>
      )}
      {!loading && debounced.trim().length >= 2 && !chats.length && !people.length && !remote.messages.length && (
        <EmptyState icon={Search} title="No results" body="Try a name, @username, a full phone number with country code, or words from a message." />
      )}
    </div>
  );
}

function Group({ title, children }) {
  return (
    <div className="py-2">
      <p className="px-4 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-brand-600 dark:text-brand-400">{title}</p>
      {children}
    </div>
  );
}
function Row({ avatar, title, sub, right, onClick }) {
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
      {avatar}
      <span className="min-w-0 flex-1">
        <span className="flex justify-between gap-2">
          <span className="truncate text-sm font-medium">{title}</span>
          {right && <span className="shrink-0 text-xs text-zinc-500">{right}</span>}
        </span>
        <span className="block truncate text-xs text-zinc-500 dark:text-ink-400">{sub}</span>
      </span>
    </button>
  );
}

/** Shown when the user has no chats yet: everyone they can talk to, one tap to start. */
function PeopleToChat() {
  const [people, setPeople] = useState(null);
  useEffect(() => {
    api("/api/users/directory?limit=100").then((d) => setPeople(d.items)).catch(() => setPeople([]));
  }, []);
  if (!people) return <div className="flex justify-center py-8"><Spinner /></div>;
  if (!people.length) {
    return <EmptyState icon={MessageSquarePlus} title="No one else here yet" body="Ask your administrator to create accounts for the people you want to chat with." />;
  }
  return (
    <div className="h-full overflow-y-auto">
      <p className="px-4 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-brand-600 dark:text-brand-400">Start a chat</p>
      {people.map((u) => (
        <Row key={u.id} onClick={() => openDirectChat(u.id)} avatar={<Avatar src={u.avatarUrl} name={u.fullName} size="sm" online={!!u.isOnline} />} title={u.fullName} sub={u.about || `@${u.username}`} />
      ))}
    </div>
  );
}

export function Sidebar({ onLogout }) {
  const me = useChatStore((s) => s.me);
  const conversationsMap = useChatStore((s) => s.conversations);
  const loaded = useChatStore((s) => s.conversationsLoaded);
  const activeId = useChatStore((s) => s.activeId);
  const filter = useChatStore((s) => s.chatFilter);
  const setFilter = useChatStore((s) => s.setChatFilter);
  const setActive = useChatStore((s) => s.setActive);
  const openLeft = useChatStore((s) => s.openLeft);
  const notifUnread = useChatStore((s) => s.notifications.unread);
  const removeConversation = useChatStore((s) => s.removeConversation);
  const [q, setQ] = useState("");
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notifPerm, setNotifPerm] = useState("granted");

  useEffect(() => {
    if (typeof Notification !== "undefined") setNotifPerm(Notification.permission);
  }, []);

  const all = useMemo(
    () => Object.values(conversationsMap).sort((a, b) => b.pinned - a.pinned || new Date(b.lastMessageAt) - new Date(a.lastMessageAt)),
    [conversationsMap]
  );
  const archivedCount = all.filter((c) => c.archived).length;
  const list = useMemo(() => {
    if (filter === "archived") return all.filter((c) => c.archived);
    const visible = all.filter((c) => !c.archived);
    if (filter === "unread") return visible.filter((c) => c.unread > 0);
    if (filter === "groups") return visible.filter((c) => c.type === "group");
    return visible;
  }, [all, filter]);

  const open = (id) => {
    setActive(id);
    setQ("");
  };

  const doConfirm = async () => {
    setBusy(true);
    try {
      if (confirm.kind === "delete") await api(`/api/chats/${confirm.conv.id}`, { method: "DELETE" });
      else await api(`/api/groups/${confirm.conv.id}/leave`, { method: "POST" });
      removeConversation(confirm.conv.id);
      toast.success(confirm.kind === "delete" ? "Chat deleted" : "You left the group");
      setConfirm(null);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <header className="flex h-16 shrink-0 items-center justify-between gap-2 bg-zinc-50 px-4 dark:bg-ink-800">
        <button onClick={() => openLeft("profile")} className="rounded-full" aria-label="Profile">
          <Avatar src={me?.avatarUrl} name={me?.fullName} size="sm" />
        </button>
        <div className="flex items-center gap-0.5">
          <IconButton label="Status" onClick={() => openLeft("status")}>
            <CircleDashed className="h-5 w-5" />
          </IconButton>
          <IconButton label="Notifications" onClick={() => openLeft("notifications")} className="relative">
            <Bell className="h-5 w-5" />
            {notifUnread > 0 && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-brand-500" />}
          </IconButton>
          <IconButton label="New chat" onClick={() => openLeft("new-chat")}>
            <MessageSquarePlus className="h-5 w-5" />
          </IconButton>
          <Menu
            trigger={
              <IconButton label="Menu">
                <MoreVertical className="h-5 w-5" />
              </IconButton>
            }
          >
            <MenuItem icon={Users} onSelect={() => openLeft("new-group")}>
              New group
            </MenuItem>
            <MenuItem icon={Contact} onSelect={() => openLeft("contacts")}>
              Contacts
            </MenuItem>
            <MenuItem icon={Star} onSelect={() => openLeft("starred")}>
              Starred messages
            </MenuItem>
            <MenuItem icon={Phone} onSelect={() => openLeft("calls")}>
              Calls
            </MenuItem>
            <MenuItem icon={Settings} onSelect={() => openLeft("settings")}>
              Settings
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={LogOut} danger onSelect={onLogout}>
              Log out
            </MenuItem>
          </Menu>
        </div>
      </header>

      {notifPerm === "default" && (
        <button
          onClick={async () => setNotifPerm(await Notification.requestPermission())}
          className="flex items-center gap-3 bg-sky-50 px-4 py-3 text-left text-sm hover:bg-sky-100 dark:bg-sky-500/10 dark:hover:bg-sky-500/15"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-500 text-white">
            <BellRing className="h-5 w-5" />
          </span>
          <span>
            <span className="block font-medium">Get notified of new messages</span>
            <span className="text-xs text-zinc-600 underline dark:text-ink-400">Turn on desktop notifications</span>
          </span>
        </button>
      )}

      <div className="flex shrink-0 items-center gap-2 px-3 py-2">
        <div className="relative flex-1">
          {q ? (
            <button onClick={() => setQ("")} className="absolute inset-y-0 left-3 flex items-center text-brand-600" aria-label="Clear search">
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          )}
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats, people or messages"
            className="h-9 w-full rounded-lg bg-zinc-100 pl-10 pr-8 text-sm placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30 dark:bg-ink-800 dark:placeholder:text-ink-400"
            aria-label="Search"
          />
          {q && (
            <button onClick={() => setQ("")} className="absolute inset-y-0 right-2 flex items-center text-zinc-400" aria-label="Clear">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {q.trim() ? (
        <SearchResults q={q} conversations={all} onOpenConv={open} />
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-2 px-3 pb-2">
            {filter === "archived" ? (
              <button onClick={() => setFilter("all")} className="flex items-center gap-2 text-sm font-medium text-brand-600 dark:text-brand-400">
                <ArrowLeft className="h-4 w-4" /> Archived
              </button>
            ) : (
              FILTERS.map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "rounded-full px-3 py-1 text-[13px] transition-colors",
                    filter === key ? "bg-brand-100 font-medium text-brand-800 dark:bg-brand-900 dark:text-brand-200" : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-ink-800 dark:text-ink-400 dark:hover:bg-ink-700"
                  )}
                >
                  {label}
                </button>
              ))
            )}
          </div>
          {filter !== "archived" && archivedCount > 0 && (
            <button onClick={() => setFilter("archived")} className="flex shrink-0 items-center gap-6 px-6 py-3 text-sm hover:bg-zinc-50 dark:hover:bg-ink-850">
              <Archive className="h-5 w-5 text-brand-600 dark:text-brand-400" />
              <span className="flex-1 text-left font-medium">Archived</span>
              <span className="text-xs text-brand-600 dark:text-brand-400">{archivedCount}</span>
            </button>
          )}
          <div className="min-h-0 flex-1">
            {!loaded ? (
              <div className="space-y-1 p-3">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="flex animate-pulse items-center gap-3 p-2">
                    <div className="h-12 w-12 rounded-full bg-zinc-200 dark:bg-ink-800" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/2 rounded bg-zinc-200 dark:bg-ink-800" />
                      <div className="h-3 w-3/4 rounded bg-zinc-100 dark:bg-ink-850" />
                    </div>
                  </div>
                ))}
              </div>
            ) : list.length === 0 ? (
              filter === "all" ? (
                <PeopleToChat />
              ) : (
                <EmptyState icon={filter === "archived" ? Archive : MessageSquarePlus} title={filter === "archived" ? "No archived chats" : "Nothing here"} />
              )
            ) : (
              <Virtuoso
                data={list}
                computeItemKey={(_, c) => c.id}
                itemContent={(_, c) => (
                  <ChatListItem conv={c} active={c.id === activeId} onOpen={open} onDelete={(conv) => setConfirm({ kind: "delete", conv })} onLeave={(conv) => setConfirm({ kind: "leave", conv })} />
                )}
              />
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === "delete" ? "Delete this chat?" : `Exit "${confirm?.conv.group?.name}"?`}
        body={confirm?.kind === "delete" ? "Messages will be removed from this device's view of the chat. The other person keeps their copy." : "You'll stop receiving messages from this group."}
        confirmLabel={confirm?.kind === "delete" ? "Delete chat" : "Exit group"}
        danger
        loading={busy}
        onConfirm={doConfirm}
      />
    </div>
  );
}
