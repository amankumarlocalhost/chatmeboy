"use client";
import { useEffect, useRef, useState } from "react";
import { Ban, Camera, Check, ChevronRight, FileText, Flag, LogOut, Pencil, Search, Shield, ShieldOff, Trash2, UserMinus, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, ConfirmDialog, Dialog } from "@/components/ui/overlay";
import { PanelHeader, Section, EmptyState } from "@/components/ui/panel";
import { Input, Spinner, Switch, Textarea } from "@/components/ui/form-controls";
import { thumb, downloadFile } from "@/components/messages/media-content";
import { MediaViewer, ReportModal } from "@/components/modals/message-modals";
import { conversationTitle, useChatStore, useDirectPeer } from "@/store/use-chat-store.hook";
import { api, uploadFile } from "@/lib/api-client.utility";
import { openDirectChat, updateChat } from "@/lib/chat-actions.utility";
import { useDebounce } from "@/hooks/use-utils.hook";
import { formatBytes, formatLastSeen, formatListDate } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

function SharedMedia({ convId }) {
  const [tab, setTab] = useState("media");
  const [items, setItems] = useState(null);
  const [viewer, setViewer] = useState(null);
  useEffect(() => {
    setItems(null);
    api(`/api/chats/${convId}/media?kind=${tab}`).then(setItems).catch((e) => {
      setItems([]);
      toast.error(e.message);
    });
  }, [convId, tab]);
  return (
    <Section>
      <div className="mb-3 flex gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-ink-800">
        {[["media", "Media"], ["docs", "Docs"], ["audio", "Audio"]].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex-1 rounded-md py-1.5 text-xs font-medium", tab === k ? "bg-white shadow-sm dark:bg-ink-700" : "text-zinc-500")}>
            {l}
          </button>
        ))}
      </div>
      {!items ? (
        <div className="flex justify-center py-6"><Spinner /></div>
      ) : !items.length ? (
        <p className="py-6 text-center text-xs text-zinc-500">Nothing shared yet</p>
      ) : tab === "media" ? (
        <div className="grid grid-cols-3 gap-1">
          {items.map((m) => (
            <button key={m.id} onClick={() => setViewer(m)} className="relative aspect-square overflow-hidden rounded-md bg-zinc-200 dark:bg-ink-800">
              <img src={thumb(m.type === "video" ? m.media.thumbnailUrl : m.media.url, 240)} alt="" loading="lazy" className="h-full w-full object-cover" />
              {m.type === "video" && <span className="absolute bottom-1 left-1 rounded bg-black/50 px-1 text-[10px] text-white">▶</span>}
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-1">
          {items.map((m) => (
            <button key={m.id} onClick={() => downloadFile(m.media.url, m.media.name)} className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
              <FileText className="h-5 w-5 shrink-0 text-brand-600" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{m.media.name || (m.type === "voice" ? "Voice message" : "File")}</span>
                <span className="text-xs text-zinc-500">{formatBytes(m.media.size)} · {formatListDate(m.createdAt)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <MediaViewer msg={viewer} onClose={() => setViewer(null)} />
    </Section>
  );
}

function ActionRow({ icon: Icon, children, danger, onClick }) {
  return (
    <button onClick={onClick} className={cn("flex w-full items-center gap-5 px-6 py-3.5 text-left text-sm hover:bg-zinc-50 dark:hover:bg-ink-850", danger ? "text-red-600 dark:text-red-400" : "")}>
      <Icon className="h-5 w-5" />
      {children}
    </button>
  );
}

function AddMembersDialog({ conv, open, onClose }) {
  const [q, setQ] = useState("");
  const dq = useDebounce(q);
  const [results, setResults] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) api("/api/contacts").then(setContacts).catch(() => {});
  }, [open]);
  useEffect(() => {
    if (dq.trim().length < 2) return setResults([]);
    api(`/api/users/search?q=${encodeURIComponent(dq)}`).then(setResults).catch(() => {});
  }, [dq]);
  const existing = new Set(conv.participants.map((p) => p.id));
  const list = (dq.trim().length >= 2 ? results : contacts).filter((u) => !existing.has(u.id));
  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/groups/${conv.id}/members`, { method: "POST", body: { userIds: picked.map((u) => u.id) } });
      toast.success("Participants added");
      setPicked([]);
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Add participants">
      <div className="flex max-h-[70dvh] flex-col">
        <div className="px-4 py-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, @username or phone" />
          {picked.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {picked.map((u) => (
                <button key={u.id} onClick={() => setPicked((p) => p.filter((x) => x.id !== u.id))} className="flex items-center gap-1 rounded-full bg-brand-50 px-2 py-1 text-xs text-brand-800 dark:bg-ink-800 dark:text-brand-300">
                  {u.fullName} <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.map((u) => {
            const on = picked.some((p) => p.id === u.id);
            return (
              <button key={u.id} onClick={() => setPicked((p) => (on ? p.filter((x) => x.id !== u.id) : [...p, u]))} className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
                <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm">{u.fullName}</span><span className="text-xs text-zinc-500">@{u.username}</span></span>
                {on && <Check className="h-4 w-4 text-brand-600" />}
              </button>
            );
          })}
          {!list.length && <p className="p-6 text-center text-xs text-zinc-500">Search for people to add</p>}
        </div>
        <div className="flex justify-end border-t border-zinc-100 px-4 py-3 dark:border-ink-800">
          <Button disabled={!picked.length} loading={busy} onClick={submit}>Add {picked.length || ""}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function GroupInfo({ conv }) {
  const meId = useChatStore((s) => s.me?.id);
  const users = useChatStore((s) => s.users);
  const removeConversation = useChatStore((s) => s.removeConversation);
  const g = conv.group;
  const isAdmin = g.adminIds.includes(meId);
  const canEdit = isAdmin || !g.settings.onlyAdminsCanEditInfo;
  const canAdd = isAdmin || !g.settings.onlyAdminsCanAdd;
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [report, setReport] = useState(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);

  const patch = async (body, msg) => {
    try {
      await api(`/api/groups/${conv.id}`, { method: "PATCH", body });
      if (msg) toast.success(msg);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const onPhoto = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setUploading(true);
    try {
      const up = await uploadFile(f, "avatar");
      await patch({ avatarUploadId: up.id }, "Group photo updated");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };
  const memberAction = async (kind, u) => {
    try {
      if (kind === "remove") await api(`/api/groups/${conv.id}/members/${u.id}`, { method: "DELETE" });
      else await api(`/api/groups/${conv.id}/members/${u.id}`, { method: "PATCH", body: { role: kind } });
      toast.success(kind === "remove" ? `Removed ${u.fullName}` : kind === "admin" ? `${u.fullName} is now an admin` : `${u.fullName} is no longer an admin`);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const members = [...conv.participants].sort((a, b) => (b.id === meId) - (a.id === meId) || g.adminIds.includes(b.id) - g.adminIds.includes(a.id) || a.fullName.localeCompare(b.fullName));

  return (
    <>
      <Section className="flex flex-col items-center text-center">
        <button disabled={!canEdit} onClick={() => fileRef.current?.click()} className="group relative rounded-full" aria-label="Change group photo">
          <Avatar src={g.avatarUrl} name={g.name} group size="xl" />
          {canEdit && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/40 text-white opacity-0 transition group-hover:opacity-100">{uploading ? <Spinner className="border-white/40 border-t-white" /> : <Camera className="h-7 w-7" />}</span>}
        </button>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onPhoto} />
        {editing === "name" ? (
          <div className="mt-4 flex w-full gap-2"><Input value={draft} maxLength={64} onChange={(e) => setDraft(e.target.value)} autoFocus /><Button size="icon" onClick={() => { patch({ name: draft.trim() }, "Name updated"); setEditing(null); }} disabled={!draft.trim()}><Check className="h-4 w-4" /></Button></div>
        ) : (
          <h3 className="mt-4 flex items-center gap-2 text-xl font-medium">{g.name}{canEdit && <button onClick={() => { setDraft(g.name); setEditing("name"); }} aria-label="Edit name"><Pencil className="h-4 w-4 text-zinc-400" /></button>}</h3>
        )}
        <p className="mt-1 text-sm text-zinc-500">Group · {conv.participants.length} members</p>
      </Section>
      <Section title="Description" className="mt-2">
        {editing === "desc" ? (
          <div className="space-y-2"><Textarea value={draft} maxLength={512} onChange={(e) => setDraft(e.target.value)} autoFocus /><div className="flex justify-end gap-2"><Button variant="ghost" size="sm" onClick={() => setEditing(null)}>Cancel</Button><Button size="sm" onClick={() => { patch({ description: draft.trim() }, "Description updated"); setEditing(null); }}>Save</Button></div></div>
        ) : (
          <button disabled={!canEdit} onClick={() => { setDraft(g.description); setEditing("desc"); }} className="w-full whitespace-pre-wrap text-left text-sm text-zinc-700 dark:text-ink-200">
            {g.description || <span className="text-zinc-400">{canEdit ? "Add group description" : "No description"}</span>}
          </button>
        )}
        <p className="mt-3 text-xs text-zinc-500">Created {new Date(g.createdAt).toLocaleDateString()}</p>
      </Section>
      {isAdmin && (
        <Section title="Group permissions" className="mt-2 space-y-3">
          {[["onlyAdminsCanSend", "Only admins can send messages"], ["onlyAdminsCanEditInfo", "Only admins can edit group info & pin"], ["onlyAdminsCanAdd", "Only admins can add participants"]].map(([k, l]) => (
            <label key={k} className="flex items-center justify-between gap-4 text-sm">{l}<Switch checked={g.settings[k]} onCheckedChange={(v) => patch({ settings: { [k]: v } }, "Permissions updated")} label={l} /></label>
          ))}
        </Section>
      )}
      <SharedMedia convId={conv.id} />
      <Section title={`${conv.participants.length} members`} className="mt-2 px-0">
        {canAdd && !conv.disabled && <ActionRow icon={UserPlus} onClick={() => setAddOpen(true)}><span className="font-medium text-brand-700 dark:text-brand-400">Add participants</span></ActionRow>}
        {members.map((p) => {
          const live = { ...p, ...users[p.id] };
          const pAdmin = g.adminIds.includes(p.id);
          return (
            <div key={p.id} className="flex items-center gap-3 px-5 py-2.5 hover:bg-zinc-50 dark:hover:bg-ink-850">
              <Avatar src={live.avatarUrl} name={live.fullName} size="sm" online={!!live.isOnline} />
              <button className="min-w-0 flex-1 text-left" onClick={() => p.id !== meId && openDirectChat(p.id)}>
                <span className="block truncate text-sm">{p.id === meId ? "You" : live.fullName}</span>
                <span className="block truncate text-xs text-zinc-500">{live.about || `@${live.username}`}</span>
              </button>
              {pAdmin && <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] text-brand-700 dark:bg-ink-800 dark:text-brand-400">{p.id === g.ownerId ? "Owner" : "Admin"}</span>}
              {isAdmin && p.id !== meId && p.id !== g.ownerId && (
                <Menu trigger={<button className="rounded p-1 text-zinc-400 hover:text-zinc-700" aria-label="Member options"><ChevronRight className="h-4 w-4" /></button>}>
                  {pAdmin ? <MenuItem icon={ShieldOff} onSelect={() => memberAction("member", live)}>Dismiss as admin</MenuItem> : <MenuItem icon={Shield} onSelect={() => memberAction("admin", live)}>Make group admin</MenuItem>}
                  <MenuItem icon={UserMinus} danger onSelect={() => memberAction("remove", live)}>Remove from group</MenuItem>
                </Menu>
              )}
            </div>
          );
        })}
      </Section>
      <Section className="mt-2 px-0">
        <ActionRow icon={Flag} danger onClick={() => setReport({ groupId: g.id, label: "group" })}>Report group</ActionRow>
        {!conv.disabled && <ActionRow icon={LogOut} danger onClick={() => setConfirm(true)}>Exit group</ActionRow>}
      </Section>
      <AddMembersDialog conv={conv} open={addOpen} onClose={() => setAddOpen(false)} />
      <ReportModal target={report} onClose={() => setReport(null)} />
      <ConfirmDialog open={!!confirm} onOpenChange={setConfirm} title={`Exit "${g.name}"?`} danger confirmLabel="Exit group" onConfirm={async () => {
        try { await api(`/api/groups/${conv.id}/leave`, { method: "POST" }); removeConversation(conv.id); } catch (e) { toast.error(e.message); }
        setConfirm(null);
      }} />
    </>
  );
}

function ContactInfo({ conv }) {
  const peer = useDirectPeer(conv);
  const upsertUser = useChatStore((s) => s.upsertUser);
  const [profile, setProfile] = useState(null);
  const [report, setReport] = useState(null);
  const [confirm, setConfirm] = useState(null);
  useEffect(() => {
    if (peer?.id) api(`/api/users/${peer.id}`).then(setProfile).catch(() => {});
  }, [peer?.id]);
  if (!peer) return null;
  const p = { ...profile, ...peer, commonGroups: profile?.commonGroups || [] };
  const toggleContact = async () => {
    try {
      if (p.isContact) await api(`/api/contacts/${p.id}`, { method: "DELETE" });
      else await api("/api/contacts", { method: "POST", body: { userId: p.id } });
      upsertUser({ id: p.id, isContact: !p.isContact });
      toast.success(p.isContact ? "Removed from contacts" : "Added to contacts");
    } catch (e) {
      toast.error(e.message);
    }
  };
  const toggleBlock = async () => {
    try {
      await api(`/api/users/${p.id}/block`, { method: p.blockedByMe ? "DELETE" : "POST" });
      upsertUser({ id: p.id, blockedByMe: !p.blockedByMe });
      toast.success(p.blockedByMe ? "Unblocked" : "Blocked");
    } catch (e) {
      toast.error(e.message);
    }
    setConfirm(null);
  };
  return (
    <>
      <Section className="flex flex-col items-center text-center">
        <Avatar src={p.avatarUrl} name={p.fullName} size="xl" />
        <h3 className="mt-4 flex items-center gap-1.5 text-xl font-medium">{p.fullName}{p.verifiedBadge && <Check className="h-4 w-4 rounded-full bg-brand-500 p-0.5 text-white" />}</h3>
        <p className="text-sm text-zinc-500">@{p.username}</p>
        {p.phone && <p className="mt-1 text-sm text-zinc-600 dark:text-ink-400">{p.phone}</p>}
        <p className="mt-1 text-xs text-zinc-500">{formatLastSeen(p)}</p>
        <Button variant="outline" size="sm" className="mt-4" onClick={toggleContact}>{p.isContact ? <><UserMinus className="h-4 w-4" />Remove contact</> : <><UserPlus className="h-4 w-4" />Add to contacts</>}</Button>
      </Section>
      {p.about && <Section title="About" className="mt-2"><p className="text-sm">{p.about}</p></Section>}
      <Section className="mt-2 px-0 py-1">
        <ActionRow icon={conv.muted ? Check : Ban} onClick={() => updateChat(conv.id, { muted: conv.muted ? false : "always" }, conv.muted ? "Unmuted" : "Muted")}>{conv.muted ? "Unmute notifications" : "Mute notifications"}</ActionRow>
      </Section>
      <SharedMedia convId={conv.id} />
      {p.commonGroups.length > 0 && (
        <Section title={`${p.commonGroups.length} groups in common`} className="mt-2 px-0">
          {p.commonGroups.map((g) => (
            <button key={g.conversationId} onClick={() => useChatStore.getState().setActive(g.conversationId)} className="flex w-full items-center gap-3 px-5 py-2 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
              <Avatar src={g.avatarUrl} name={g.name} group size="sm" /><span className="text-sm">{g.name}</span>
            </button>
          ))}
        </Section>
      )}
      <Section className="mt-2 px-0">
        <ActionRow icon={Ban} danger={!p.blockedByMe} onClick={() => (p.blockedByMe ? toggleBlock() : setConfirm(true))}>{p.blockedByMe ? "Unblock" : "Block"} {p.fullName}</ActionRow>
        <ActionRow icon={Flag} danger onClick={() => setReport({ targetUserId: p.id, label: p.fullName })}>Report {p.fullName}</ActionRow>
        <ActionRow icon={Trash2} danger onClick={() => updateChat(conv.id, { clear: true }, "Chat cleared")}>Clear chat</ActionRow>
      </Section>
      <ReportModal target={report} onClose={() => setReport(null)} />
      <ConfirmDialog open={!!confirm} onOpenChange={setConfirm} title={`Block ${p.fullName}?`} body="They won't be able to message or call you, or see your presence and profile updates." danger confirmLabel="Block" onConfirm={toggleBlock} />
    </>
  );
}

export function InfoPanel() {
  const conv = useChatStore((s) => s.conversations[s.activeId]);
  const openRight = useChatStore((s) => s.openRight);
  if (!conv) return null;
  return (
    <div className="flex h-full flex-col bg-zinc-100 dark:bg-ink-950">
      <PanelHeader title={conv.type === "group" ? "Group info" : "Contact info"} onClose={() => openRight(null)} className="bg-zinc-50 text-zinc-900 dark:bg-ink-800" />
      <div className="min-h-0 flex-1 overflow-y-auto">{conv.type === "group" && conv.group ? <GroupInfo conv={conv} /> : <ContactInfo conv={conv} />}</div>
    </div>
  );
}

export function SearchPanel() {
  const conv = useChatStore((s) => s.conversations[s.activeId]);
  const users = useChatStore((s) => s.users);
  const meId = useChatStore((s) => s.me?.id);
  const openRight = useChatStore((s) => s.openRight);
  const [q, setQ] = useState("");
  const dq = useDebounce(q, 300);
  const [results, setResults] = useState(null);
  const jumpRef = useRef(null);
  useEffect(() => {
    if (!conv || dq.trim().length < 2) return setResults(null);
    const ctrl = new AbortController();
    api(`/api/messages/search?q=${encodeURIComponent(dq.trim())}&conversationId=${conv.id}`, { signal: ctrl.signal }).then(setResults).catch((e) => e.name !== "AbortError" && toast.error(e.message));
    return () => ctrl.abort();
  }, [dq, conv]);
  void jumpRef;
  if (!conv) return null;
  const { title } = conversationTitle(conv, conv.participants.find((p) => p.id !== meId));
  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Search messages" onClose={() => openRight(null)} className="bg-zinc-50 text-zinc-900 dark:bg-ink-800" />
      <div className="relative p-3">
        <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search in ${title}`} className="h-9 w-full rounded-lg bg-zinc-100 pl-9 pr-3 text-sm focus:outline-none dark:bg-ink-800" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {results === null ? (
          <EmptyState icon={Search} title="Search this chat" body="Type at least 2 characters." />
        ) : !results.length ? (
          <EmptyState icon={Search} title="No messages found" />
        ) : (
          results.map((m) => (
            <button key={m.id} onClick={() => useChatStore.getState().setJumpTo({ conversationId: conv.id, messageId: m.id }) || window.dispatchEvent(new CustomEvent("cw:jump", { detail: m.id }))} className="block w-full border-b border-zinc-100 px-4 py-3 text-left hover:bg-zinc-50 dark:border-ink-800 dark:hover:bg-ink-850">
              <span className="flex justify-between text-xs text-zinc-500"><span>{m.senderId === meId ? "You" : users[m.senderId]?.fullName}</span><span>{formatListDate(m.createdAt)}</span></span>
              <span className="mt-0.5 line-clamp-2 text-sm">{m.text}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
