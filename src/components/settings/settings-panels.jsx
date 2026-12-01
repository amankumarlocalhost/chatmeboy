"use client";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Bell, Camera, Check, ChevronRight, KeyRound, Lock, LogOut, Moon, Palette, Pencil, ShieldCheck, ShieldAlert, Trash2, UserX, Info } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Input, PasswordInput, Select, Spinner, Switch } from "@/components/ui/form-controls";
import { PanelHeader, Section, EmptyState } from "@/components/ui/panel";
import { useChatStore } from "@/store/use-chat-store.hook";
import { api, uploadFile } from "@/lib/api-client.utility";
import { changePasswordSchema } from "@/validations/schemas.utility";
import { WALLPAPERS } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

function EditableField({ label, value, maxLength, onSave, hint }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  useEffect(() => setDraft(value), [value]);
  const save = async () => {
    setBusy(true);
    await onSave(draft.trim());
    setBusy(false);
    setEditing(false);
  };
  return (
    <Section title={label} className="mt-2">
      {editing ? (
        <div className="flex items-center gap-2">
          <Input value={draft} maxLength={maxLength} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} autoFocus />
          <Button size="icon" onClick={save} loading={busy} disabled={label === "Your name" && !draft.trim()} aria-label="Save"><Check className="h-4 w-4" /></Button>
        </div>
      ) : (
        <button onClick={() => setEditing(true)} className="flex w-full items-center justify-between gap-3 text-left text-[15px]">
          <span className="break-words">{value || <span className="text-zinc-400">Not set</span>}</span>
          <Pencil className="h-4 w-4 shrink-0 text-zinc-400" />
        </button>
      )}
      {hint && <p className="mt-2 text-xs text-zinc-500">{hint}</p>}
    </Section>
  );
}

export function ProfilePanel({ onBack }) {
  const me = useChatStore((s) => s.me);
  const setMe = useChatStore((s) => s.setMe);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const save = async (body, msg) => {
    try {
      setMe(await api("/api/users/profile", { method: "PATCH", body }));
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
      await save({ avatarUploadId: up.id }, "Profile photo updated");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setUploading(false);
    }
  };
  if (!me) return null;
  return (
    <div className="flex h-full flex-col bg-zinc-100 dark:bg-ink-950">
      <PanelHeader title="Profile" onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        <Section className="flex flex-col items-center py-7">
          <button onClick={() => fileRef.current?.click()} className="group relative rounded-full" aria-label="Change profile photo">
            <Avatar src={me.avatarUrl} name={me.fullName} size="xl" />
            <span className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/45 text-xs text-white opacity-0 transition group-hover:opacity-100">
              {uploading ? <Spinner className="border-white/40 border-t-white" /> : <><Camera className="mb-1 h-6 w-6" />Change photo</>}
            </span>
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onPhoto} />
          {me.avatarUrl && <button onClick={() => save({ avatarUploadId: null }, "Photo removed")} className="mt-3 flex items-center gap-1 text-xs text-red-600 hover:underline"><Trash2 className="h-3 w-3" />Remove photo</button>}
        </Section>
        <EditableField label="Your name" value={me.fullName} maxLength={60} onSave={(v) => save({ fullName: v }, "Name updated")} hint="This name is visible to the people you chat with." />
        <EditableField label="About" value={me.about} maxLength={140} onSave={(v) => save({ about: v }, "About updated")} />
        <Section title="Username" className="mt-2"><p className="text-[15px]">@{me.username}</p></Section>
        <EditableField
          label="Phone number (optional)"
          value={me.phone || ""}
          maxLength={20}
          onSave={(v) => save({ phone: v.replace(/[\s()-]/g, "") }, v ? "Phone number saved" : "Phone number removed")}
          hint="Include the country code, e.g. +91 98765 43210. Leave empty to remove. Your number is only shown to people you've saved as contacts."
        />
        {me.phone && (
          <Section className="py-3">
            {me.phoneVerified ? (
              <span className="inline-flex items-center gap-1 rounded bg-brand-50 px-1.5 py-0.5 text-[11px] text-brand-700 dark:bg-ink-800 dark:text-brand-400"><ShieldCheck className="h-3 w-3" />Verified — others can find you by this number</span>
            ) : (
              <a href={`/verify?phone=${encodeURIComponent(me.phone)}`} className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800 hover:underline dark:bg-amber-500/10 dark:text-amber-300"><ShieldAlert className="h-3 w-3" />Not verified — verify by SMS</a>
            )}
          </Section>
        )}
      </div>
    </div>
  );
}

function Row({ icon: Icon, title, sub, onClick, right, danger }) {
  return (
    <button onClick={onClick} className={cn("flex w-full items-center gap-5 px-5 py-4 text-left hover:bg-zinc-50 dark:hover:bg-ink-850", danger && "text-red-600 dark:text-red-400")}>
      <Icon className={cn("h-5 w-5 shrink-0", !danger && "text-zinc-500 dark:text-ink-400")} />
      <span className="min-w-0 flex-1 border-b border-zinc-100 pb-4 -mb-4 dark:border-ink-800">
        <span className="block text-[15px]">{title}</span>
        {sub && <span className="block truncate text-xs text-zinc-500 dark:text-ink-400">{sub}</span>}
      </span>
      {right ?? (!danger && <ChevronRight className="h-4 w-4 text-zinc-400" />)}
    </button>
  );
}

const PRIVACY_LABEL = { everyone: "Everyone", contacts: "My contacts", nobody: "Nobody" };

function PrivacySettings({ me, save }) {
  const [blocked, setBlocked] = useState(null);
  useEffect(() => {
    api("/api/users/blocked").then(setBlocked).catch(() => setBlocked([]));
  }, []);
  const unblock = async (u) => {
    try {
      await api(`/api/users/${u.id}/block`, { method: "DELETE" });
      setBlocked((b) => b.filter((x) => x.id !== u.id));
      useChatStore.getState().upsertUser({ id: u.id, blockedByMe: false });
      toast.success(`Unblocked ${u.fullName}`);
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <>
      <Section title="Who can see my personal info" className="space-y-4">
        {[["lastSeen", "Last seen & online"], ["profilePhoto", "Profile photo"], ["about", "About"]].map(([k, l]) => (
          <Field key={k} label={l} htmlFor={`p-${k}`}>
            <Select id={`p-${k}`} value={me.privacy[k]} onChange={(e) => save({ privacy: { [k]: e.target.value } })}>
              {Object.entries(PRIVACY_LABEL).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </Select>
          </Field>
        ))}
        <p className="text-xs text-zinc-500">&quot;My contacts&quot; means people you&apos;ve added to your contacts. These rules are enforced by the server.</p>
      </Section>
      <Section className="mt-2">
        <label className="flex items-start justify-between gap-4">
          <span><span className="block text-[15px]">Read receipts</span><span className="text-xs text-zinc-500">If turned off, you won&apos;t send or see read receipts in one-to-one chats. Group chats always send them.</span></span>
          <Switch checked={me.privacy.readReceipts} onCheckedChange={(v) => save({ privacy: { readReceipts: v } })} label="Read receipts" />
        </label>
      </Section>
      <Section title={`Blocked contacts${blocked ? ` (${blocked.length})` : ""}`} className="mt-2 px-0">
        {!blocked ? <div className="flex justify-center py-4"><Spinner /></div> : !blocked.length ? <p className="px-5 text-sm text-zinc-500">No blocked contacts</p> : blocked.map((u) => (
          <div key={u.id} className="flex items-center gap-3 px-5 py-2">
            <Avatar src={u.avatarUrl} name={u.fullName} size="sm" />
            <span className="min-w-0 flex-1 truncate text-sm">{u.fullName}</span>
            <Button size="sm" variant="outline" onClick={() => unblock(u)}>Unblock</Button>
          </div>
        ))}
      </Section>
    </>
  );
}

function NotificationSettings({ me, save }) {
  const [perm, setPerm] = useState(typeof Notification !== "undefined" ? Notification.permission : "unsupported");
  const items = [["messages", "Message notifications", "Show notifications for new messages"], ["groups", "Group notifications", "Show notifications for group messages (mentions always notify)"], ["calls", "Incoming calls", "Ring for incoming calls. If off, calls are declined automatically."], ["status", "Status updates", "Notify when contacts post a status"], ["sounds", "Sounds", "Play a sound for incoming messages"], ["previews", "Show previews", "Show message text inside notifications"]];
  return (
    <>
      <Section title="Browser notifications">
        {perm === "granted" ? <p className="text-sm text-brand-700 dark:text-brand-400">Desktop notifications are enabled for this browser.</p>
          : perm === "denied" ? <p className="text-sm text-zinc-600">Notifications are blocked. Allow them in your browser&apos;s site settings.</p>
          : perm === "unsupported" ? <p className="text-sm text-zinc-600">This browser doesn&apos;t support notifications.</p>
          : <Button size="sm" onClick={async () => setPerm(await Notification.requestPermission())}><Bell className="h-4 w-4" />Enable desktop notifications</Button>}
      </Section>
      <Section className="mt-2 space-y-5">
        {items.map(([k, title, sub]) => (
          <label key={k} className="flex items-start justify-between gap-4">
            <span><span className="block text-[15px]">{title}</span><span className="text-xs text-zinc-500">{sub}</span></span>
            <Switch checked={me.notifications[k]} onCheckedChange={(v) => save({ notifications: { [k]: v } })} label={title} />
          </label>
        ))}
        <p className="text-xs text-zinc-500">Muted chats never notify.</p>
      </Section>
    </>
  );
}

function AppearanceSettings({ me, save }) {
  return (
    <>
      <Section title="Theme">
        <div className="grid grid-cols-3 gap-2">
          {[["light", "Light"], ["dark", "Dark"], ["system", "System"]].map(([v, l]) => (
            <button key={v} onClick={() => save({ appearance: { theme: v } })} className={cn("rounded-lg border px-3 py-2.5 text-sm", me.appearance.theme === v ? "border-brand-500 bg-brand-50 font-medium text-brand-800 dark:bg-brand-900/30 dark:text-brand-300" : "border-zinc-200 hover:bg-zinc-50 dark:border-ink-700 dark:hover:bg-ink-850")}>{l}</button>
          ))}
        </div>
      </Section>
      <Section title="Chat wallpaper" className="mt-2">
        <div className="grid grid-cols-4 gap-2">
          {Object.entries(WALLPAPERS).map(([k, cls]) => (
            <button key={k} onClick={() => save({ appearance: { wallpaper: k } })} className={cn("relative aspect-[3/4] rounded-lg border-2", cls, me.appearance.wallpaper === k ? "border-brand-500" : "border-transparent")} aria-label={`${k} wallpaper`} title={k}>
              {me.appearance.wallpaper === k && <Check className="absolute right-1 top-1 h-4 w-4 rounded-full bg-brand-500 p-0.5 text-white" />}
              <span className="absolute bottom-1 left-1 rounded bg-white/80 px-1 text-[10px] capitalize text-zinc-700">{k}</span>
            </button>
          ))}
        </div>
      </Section>
    </>
  );
}

function PasswordSettings() {
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" } });
  const onSubmit = async (v) => {
    try {
      await api("/api/auth/change-password", { method: "POST", body: v });
      toast.success("Password changed. Other devices were signed out.");
      reset();
    } catch (e) {
      setError("currentPassword", { message: e.message });
    }
  };
  return (
    <Section title="Change password">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
        <Field label="Current password" error={errors.currentPassword?.message}><PasswordInput autoComplete="current-password" {...register("currentPassword")} /></Field>
        <Field label="New password" error={errors.newPassword?.message}><PasswordInput autoComplete="new-password" {...register("newPassword")} /></Field>
        <Field label="Confirm new password" error={errors.confirmPassword?.message}><PasswordInput autoComplete="new-password" {...register("confirmPassword")} /></Field>
        <Button type="submit" loading={isSubmitting}>Update password</Button>
      </form>
    </Section>
  );
}

export function SettingsPanel({ onBack, onLogout }) {
  const me = useChatStore((s) => s.me);
  const setMe = useChatStore((s) => s.setMe);
  const openLeft = useChatStore((s) => s.openLeft);
  const [page, setPage] = useState(null);
  const save = async (body) => {
    const prev = me;
    // Optimistic: apply locally, roll back on failure.
    setMe({ ...me, privacy: { ...me.privacy, ...body.privacy }, notifications: { ...me.notifications, ...body.notifications }, appearance: { ...me.appearance, ...body.appearance } });
    try {
      setMe(await api("/api/users/settings", { method: "PATCH", body }));
    } catch (e) {
      setMe(prev);
      toast.error(e.message);
    }
  };
  if (!me) return null;
  const pages = {
    privacy: ["Privacy", <PrivacySettings key="p" me={me} save={save} />],
    notifications: ["Notifications", <NotificationSettings key="n" me={me} save={save} />],
    appearance: ["Chats", <AppearanceSettings key="a" me={me} save={save} />],
    account: ["Account", <PasswordSettings key="pw" />],
    about: ["Security & about", (
      <Section key="ab" className="space-y-3 text-sm leading-relaxed text-zinc-700 dark:text-ink-200">
        <p className="flex gap-2"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />Connections use HTTPS/WSS when deployed behind TLS, so messages are encrypted in transit. Messages and media are stored on ChatWave&apos;s servers (MongoDB and Cloudinary).</p>
        <p className="flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span><strong>ChatWave is not end-to-end encrypted.</strong> Server operators with database access can technically read stored messages.</span></p>
        <p className="text-xs text-zinc-500">Calls use WebRTC, which encrypts media between participants (DTLS-SRTP).</p>
      </Section>
    )],
  };
  if (page) {
    return (
      <div className="flex h-full flex-col bg-zinc-100 dark:bg-ink-950">
        <PanelHeader title={pages[page][0]} onBack={() => setPage(null)} />
        <div className="min-h-0 flex-1 overflow-y-auto pb-6">{pages[page][1]}</div>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col bg-zinc-100 dark:bg-ink-950">
      <PanelHeader title="Settings" onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <button onClick={() => openLeft("profile")} className="flex w-full items-center gap-4 bg-white px-5 py-5 text-left hover:bg-zinc-50 dark:bg-ink-900 dark:hover:bg-ink-850">
          <Avatar src={me.avatarUrl} name={me.fullName} size="lg" />
          <span className="min-w-0"><span className="block truncate text-lg">{me.fullName}</span><span className="block truncate text-sm text-zinc-500">{me.about}</span></span>
        </button>
        <div className="mt-2 bg-white dark:bg-ink-900">
          <Row icon={KeyRound} title="Account" sub="Change password" onClick={() => setPage("account")} />
          <Row icon={Lock} title="Privacy" sub="Last seen, profile photo, read receipts, blocked" onClick={() => setPage("privacy")} />
          <Row icon={Bell} title="Notifications" sub="Messages, groups, calls, sounds" onClick={() => setPage("notifications")} />
          <Row icon={me.appearance.theme === "dark" ? Moon : Palette} title="Chats" sub="Theme, wallpaper" onClick={() => setPage("appearance")} />
          <Row icon={UserX} title="Blocked contacts" onClick={() => setPage("privacy")} />
          <Row icon={Info} title="Security & about" sub="How your data is protected" onClick={() => setPage("about")} />
        </div>
        <div className="mt-2 bg-white dark:bg-ink-900">
          <Row icon={LogOut} title="Log out" danger onClick={onLogout} />
        </div>
        <EmptyState className="py-6" title="ChatWave" body={`Member since ${new Date(me.createdAt).toLocaleDateString()}`} />
      </div>
    </div>
  );
}
