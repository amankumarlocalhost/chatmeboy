"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Activity, BadgeCheck, Ban, ChevronLeft, ChevronRight, Flag, Image as ImageIcon, MessageSquare, MessagesSquare, RefreshCw, Search, ShieldAlert, Trash2, UserCheck, UserPlus, KeyRound, Users, UsersRound, Wifi } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, ConfirmDialog } from "@/components/ui/overlay";
import { Field, Input, PasswordInput, Select, Spinner, Textarea } from "@/components/ui/form-controls";
import { useAdmin } from "./admin-shell";
import { api } from "@/lib/api-client.utility";
import { useDebounce } from "@/hooks/use-utils.hook";
import { adminChangeOwnPasswordSchema, adminCreateSchema, adminCreateUserSchema, adminPasswordSchema } from "@/validations/schemas.utility";
import { cn } from "@/lib/cn.utility";

/** Admin fetch: on 401 go to the admin login. */
function useAdminApi() {
  const router = useRouter();
  return useCallback(
    async (path, opts = {}) => {
      try {
        return await api(path, { ...opts, admin: true });
      } catch (e) {
        if (e.status === 401) router.replace("/admin/login");
        throw e;
      }
    },
    [router]
  );
}

function useList(path, deps) {
  const call = useAdminApi();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => {
    setError(null);
    call(path).then(setData).catch((e) => setError(e.message));
  }, [call, path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    load();
  }, [load, ...(deps || [])]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: load, setData };
}

function PageTitle({ title, sub, children }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">{title}</h1>{sub && <p className="mt-1 text-sm text-zinc-500">{sub}</p>}</div>
      {children}
    </div>
  );
}

function Card({ className, children }) {
  return <div className={cn("rounded-xl border border-zinc-200 bg-white dark:border-ink-800 dark:bg-ink-900", className)}>{children}</div>;
}

function Loading({ error, onRetry }) {
  if (error) return <Card className="p-8 text-center text-sm"><p className="text-red-600">{error}</p><Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>Retry</Button></Card>;
  return <div className="flex justify-center py-16"><Spinner className="h-7 w-7" /></div>;
}

function Pager({ page, pages, onPage }) {
  if (!pages || pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 border-t border-zinc-100 px-4 py-3 text-sm dark:border-ink-800">
      <span className="text-zinc-500">Page {page} of {pages}</span>
      <Button variant="outline" size="icon-sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /></Button>
      <Button variant="outline" size="icon-sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page"><ChevronRight className="h-4 w-4" /></Button>
    </div>
  );
}

function Badge({ tone = "zinc", children }) {
  const tones = {
    zinc: "bg-zinc-100 text-zinc-700 dark:bg-ink-800 dark:text-ink-200",
    green: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
    red: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
    amber: "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300",
    sky: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", tones[tone])}>{children}</span>;
}

const fmt = (iso) => (iso ? new Date(iso).toLocaleString() : "—");
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString() : "—");

/* --------------------------------- Dashboard -------------------------------- */
export function AdminDashboard() {
  const { data, error, reload } = useList("/api/admin/dashboard");
  if (!data) return <Loading error={error} onRetry={reload} />;
  const stats = [
    ["Registered users", data.totalUsers, Users, `+${data.newUsers7d} this week`],
    ["Active users (30d)", data.activeUsers, Activity],
    ["Online now", data.onlineUsers, Wifi],
    ["Conversations", data.totalConversations, MessagesSquare],
    ["Messages", data.totalMessages, MessageSquare, `${data.messages24h} in last 24h`],
    ["Groups", data.totalGroups, UsersRound],
    ["Media uploads", data.mediaUploads, ImageIcon],
    ["Suspended users", data.suspendedUsers, Ban],
    ["Reported users", data.reportedUsers, ShieldAlert],
    ["Open reports", data.openReports, Flag],
  ];
  const max = Math.max(1, ...data.signups.map((s) => s.count));
  return (
    <>
      <PageTitle title="Dashboard" sub="Platform overview"><Button variant="outline" size="sm" onClick={reload}><RefreshCw className="h-4 w-4" />Refresh</Button></PageTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stats.map(([label, value, Icon, sub]) => (
          <Card key={label} className="p-4">
            <div className="flex items-center justify-between text-zinc-500"><span className="text-xs font-medium">{label}</span><Icon className="h-4 w-4" /></div>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{Number(value).toLocaleString()}</p>
            {sub && <p className="mt-0.5 text-xs text-zinc-500">{sub}</p>}
          </Card>
        ))}
      </div>
      <Card className="mt-6 p-5">
        <h2 className="text-sm font-medium">New sign-ups · last 14 days</h2>
        {!data.signups.length ? <p className="py-10 text-center text-sm text-zinc-500">No sign-ups in this period</p> : (
          <div className="mt-4 flex h-44 items-end gap-1.5">
            {data.signups.map((s) => (
              <div key={s.date} className="flex flex-1 flex-col items-center gap-1" title={`${s.date}: ${s.count}`}>
                <span className="text-[10px] tabular-nums text-zinc-500">{s.count}</span>
                <div className="w-full rounded-t bg-brand-500" style={{ height: `${(s.count / max) * 100}%`, minHeight: 2 }} />
                <span className="text-[10px] text-zinc-400">{s.date.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}

/* ----------------------------------- Users ---------------------------------- */
function UserDetail({ id, onClose, onChanged }) {
  const call = useAdminApi();
  const admin = useAdmin();
  const [u, setU] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState("");
  const [newPw, setNewPw] = useState("");
  const setPassword = async () => {
    setBusy(true);
    try {
      await call(`/api/admin/users/${id}/password`, { method: "POST", body: { password: newPw } });
      toast.success("Password updated. The user was signed out of all devices.");
      setNewPw("");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (id) call(`/api/admin/users/${id}`).then(setU).catch((e) => toast.error(e.message));
    else setU(null);
  }, [id, call]);
  const update = async (body, msg) => {
    setBusy(true);
    try {
      setU(await call(`/api/admin/users/${id}/status`, { method: "PATCH", body }));
      toast.success(msg);
      onChanged();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await call(`/api/admin/users/${id}`, { method: "DELETE" });
      toast.success("Account permanently deleted");
      onChanged();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && onClose()} title="User details" wide>
      {!u ? <div className="flex justify-center py-12"><Spinner /></div> : (
        <div className="space-y-5 p-5">
          <div className="flex items-center gap-4">
            <Avatar src={u.avatarUrl} name={u.fullName} size="lg" />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-lg font-medium">{u.fullName}{u.verifiedBadge && <BadgeCheck className="h-4 w-4 text-sky-500" />}</p>
              <p className="text-sm text-zinc-500">@{u.username}{u.phone ? ` · ${u.phone}` : " · no phone"}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge tone={u.status === "active" ? "green" : "red"}>{u.status}</Badge>
                <Badge tone={u.phoneVerified ? "sky" : "amber"}>{u.phoneVerified ? "phone verified" : "phone unverified"}</Badge>
                {u.isOnline && <Badge tone="green">online</Badge>}
              </div>
            </div>
          </div>
          {u.suspendedReason && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300">Suspended: {u.suspendedReason}</p>}
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {[["Registered", fmtDate(u.createdAt)], ["Last seen", fmt(u.lastSeen)], ["Messages sent", u.stats.messages], ["Conversations", u.stats.conversations], ["Groups", u.stats.groups], ["Active sessions", u.stats.activeSessions], ["Reports against", u.stats.reportsAgainst], ["Reports filed", u.stats.reportsFiled]].map(([k, v]) => (
              <div key={k} className="rounded-lg bg-zinc-50 p-3 dark:bg-ink-850"><p className="text-xs text-zinc-500">{k}</p><p className="font-medium">{v}</p></div>
            ))}
          </div>
          {u.about && <p className="text-sm"><span className="text-zinc-500">About: </span>{u.about}</p>}
          <div className="space-y-3 border-t border-zinc-100 pt-4 dark:border-ink-800">
            {u.status === "active" ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for suspension" maxLength={300} />
                <Button variant="danger" loading={busy} onClick={() => update({ status: "suspended", reason: reason || undefined }, "User suspended and signed out")}><Ban className="h-4 w-4" />Suspend</Button>
              </div>
            ) : (
              <Button loading={busy} onClick={() => update({ status: "active" }, "User reactivated")}><UserCheck className="h-4 w-4" />Reactivate</Button>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => update({ phoneVerified: !u.phoneVerified }, u.phoneVerified ? "Marked phone unverified" : "Phone marked verified")}>{u.phoneVerified ? "Mark phone unverified" : "Verify account (phone)"}</Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => update({ verifiedBadge: !u.verifiedBadge }, "Badge updated")}><BadgeCheck className="h-4 w-4" />{u.verifiedBadge ? "Remove verified badge" : "Give verified badge"}</Button>
              {admin.role !== "moderator" && <Button variant="danger-ghost" size="sm" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" />Delete permanently</Button>}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <PasswordInput value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="New password for this user" autoComplete="new-password" />
              <Button variant="outline" disabled={!newPw || busy} onClick={setPassword}><KeyRound className="h-4 w-4" />Set password</Button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title="Permanently delete this account?" danger confirmLabel="Delete forever" loading={busy} onConfirm={() => (typed === u?.username ? remove() : toast.error("Type the username to confirm"))}
        body="This removes the profile, sessions, contacts, statuses and uploaded media. Messages already delivered to others remain, shown as from a deleted account. This cannot be undone.">
        <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={`Type ${u?.username} to confirm`} />
      </ConfirmDialog>
    </Dialog>
  );
}

function CreateUserDialog({ open, onClose, onCreated }) {
  const call = useAdminApi();
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(adminCreateUserSchema),
    defaultValues: { fullName: "", username: "", password: "", phone: "" },
  });
  const submit = async (v) => {
    try {
      const u = await call("/api/admin/users", { method: "POST", body: v });
      toast.success(`User @${u.username} created. Share the username and password with them.`);
      reset();
      onCreated();
      onClose();
    } catch (e) {
      if (e.status === 409) setError(/phone/i.test(e.message) ? "phone" : "username", { message: e.message });
      else toast.error(e.message);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Create user" description="Users can't sign up themselves. They sign in with this username and password.">
      <form onSubmit={handleSubmit(submit)} className="space-y-3 p-5" noValidate>
        <Field label="Full name" error={errors.fullName?.message}><Input autoComplete="off" {...register("fullName")} /></Field>
        <Field label="Username" error={errors.username?.message} hint="Letters, numbers, underscore or dot (3–24)">
          <div className="relative"><span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-zinc-400">@</span><Input autoComplete="off" autoCapitalize="none" className="pl-7" {...register("username")} /></div>
        </Field>
        <Field label="Password" error={errors.password?.message}><PasswordInput autoComplete="new-password" {...register("password")} /></Field>
        <Field label={<span>Phone <span className="font-normal text-zinc-400">(optional)</span></span>} error={errors.phone?.message} hint="With country code, e.g. +91 98765 43210"><Input type="tel" autoComplete="off" {...register("phone")} /></Field>
        <div className="flex justify-end gap-2 pt-2"><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={isSubmitting}><UserPlus className="h-4 w-4" />Create user</Button></div>
      </form>
    </Dialog>
  );
}

export function AdminUsers() {
  const [q, setQ] = useState("");
  const dq = useDebounce(q, 350);
  const [status, setStatus] = useState("");
  const [verified, setVerified] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => setPage(1), [dq, status, verified]);
  const { data, error, reload } = useList(`/api/admin/users?q=${encodeURIComponent(dq)}&status=${status}&verified=${verified}&page=${page}`, []);
  return (
    <>
      <PageTitle title="Users" sub={data ? `${data.total.toLocaleString()} matching · accounts are created by admins` : ""}>
        <Button onClick={() => setCreating(true)}><UserPlus className="h-4 w-4" />Create user</Button>
      </PageTitle>
      <Card>
        <div className="flex flex-col gap-2 border-b border-zinc-100 p-3 sm:flex-row dark:border-ink-800">
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, username or phone" className="pl-9" /></div>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} className="sm:w-40"><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="online">Online now</option></Select>
          <Select value={verified} onChange={(e) => setVerified(e.target.value)} className="sm:w-44"><option value="">Any verification</option><option value="yes">Phone verified</option><option value="no">Unverified</option></Select>
        </div>
        {!data ? <Loading error={error} onRetry={reload} /> : !data.items.length ? <p className="p-10 text-center text-sm text-zinc-500">No users found</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-ink-850"><tr><th className="px-4 py-2.5">User</th><th className="px-4 py-2.5">Phone</th><th className="px-4 py-2.5">Status</th><th className="hidden px-4 py-2.5 md:table-cell">Registered</th><th className="hidden px-4 py-2.5 lg:table-cell">Last seen</th></tr></thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id} onClick={() => setSelected(u.id)} className="cursor-pointer border-t border-zinc-100 hover:bg-zinc-50 dark:border-ink-800 dark:hover:bg-ink-850">
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar src={u.avatarUrl} name={u.fullName} size="sm" online={u.isOnline} /><div className="min-w-0"><p className="flex items-center gap-1 truncate font-medium">{u.fullName}{u.verifiedBadge && <BadgeCheck className="h-3.5 w-3.5 text-sky-500" />}</p><p className="text-xs text-zinc-500">@{u.username}</p></div></div></td>
                    <td className="px-4 py-3 tabular-nums">{u.phone || <span className="text-zinc-400">—</span>} {u.phoneVerified && <BadgeCheck className="inline h-3.5 w-3.5 text-emerald-500" />}</td>
                    <td className="px-4 py-3"><Badge tone={u.status === "active" ? "green" : "red"}>{u.status}</Badge></td>
                    <td className="hidden px-4 py-3 text-zinc-500 md:table-cell">{fmtDate(u.createdAt)}</td>
                    <td className="hidden px-4 py-3 text-zinc-500 lg:table-cell">{u.isOnline ? "Online" : fmt(u.lastSeen)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
      </Card>
      <UserDetail id={selected} onClose={() => setSelected(null)} onChanged={reload} />
      <CreateUserDialog open={creating} onClose={() => setCreating(false)} onCreated={reload} />
    </>
  );
}

/* ---------------------------------- Groups ---------------------------------- */
export function AdminGroups() {
  const call = useAdminApi();
  const [q, setQ] = useState("");
  const dq = useDebounce(q, 350);
  const [page, setPage] = useState(1);
  const [showRemoved, setShowRemoved] = useState(false);
  const [detail, setDetail] = useState(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setPage(1), [dq, showRemoved]);
  const { data, error, reload } = useList(`/api/admin/groups?q=${encodeURIComponent(dq)}&page=${page}&removed=${showRemoved ? 1 : 0}`, []);
  const open = async (id) => {
    setDetail({ loading: true });
    try {
      setDetail(await call(`/api/admin/groups/${id}`));
    } catch (e) {
      toast.error(e.message);
      setDetail(null);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await call(`/api/admin/groups/${detail.id}?reason=${encodeURIComponent(reason)}`, { method: "DELETE" });
      toast.success("Group removed");
      setDetail(null);
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageTitle title="Groups" sub={data ? `${data.total.toLocaleString()} groups` : ""} />
      <Card>
        <div className="flex flex-col gap-2 border-b border-zinc-100 p-3 sm:flex-row sm:items-center dark:border-ink-800">
          <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search group name" className="pl-9" /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showRemoved} onChange={(e) => setShowRemoved(e.target.checked)} className="accent-brand-500" />Include removed</label>
        </div>
        {!data ? <Loading error={error} onRetry={reload} /> : !data.items.length ? <p className="p-10 text-center text-sm text-zinc-500">No groups found</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-ink-850"><tr><th className="px-4 py-2.5">Group</th><th className="px-4 py-2.5">Owner</th><th className="px-4 py-2.5">Members</th><th className="hidden px-4 py-2.5 md:table-cell">Last activity</th><th className="px-4 py-2.5">Status</th></tr></thead>
              <tbody>
                {data.items.map((g) => (
                  <tr key={g.id} onClick={() => open(g.id)} className="cursor-pointer border-t border-zinc-100 hover:bg-zinc-50 dark:border-ink-800 dark:hover:bg-ink-850">
                    <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar src={g.avatarUrl} name={g.name} group size="sm" /><span className="font-medium">{g.name}</span></div></td>
                    <td className="px-4 py-3 text-zinc-600">{g.owner ? `@${g.owner.username}` : "—"}</td>
                    <td className="px-4 py-3 tabular-nums">{g.memberCount}</td>
                    <td className="hidden px-4 py-3 text-zinc-500 md:table-cell">{fmt(g.lastActivity)}</td>
                    <td className="px-4 py-3">{g.removed ? <Badge tone="red">removed</Badge> : <Badge tone="green">active</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
      </Card>
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)} title="Group details" wide>
        {!detail || detail.loading ? <div className="flex justify-center py-12"><Spinner /></div> : (
          <div className="space-y-4 p-5">
            <div className="flex items-center gap-4"><Avatar src={detail.avatarUrl} name={detail.name} group size="lg" /><div><p className="text-lg font-medium">{detail.name}</p><p className="text-sm text-zinc-500">Created {fmtDate(detail.createdAt)} by {detail.owner ? `@${detail.owner.username}` : "—"}</p><div className="mt-1 flex gap-1.5"><Badge>{detail.members.length} members</Badge><Badge>{detail.messages} messages</Badge>{detail.reports > 0 && <Badge tone="amber">{detail.reports} reports</Badge>}{detail.removed && <Badge tone="red">removed</Badge>}</div></div></div>
            {detail.description && <p className="whitespace-pre-wrap rounded-lg bg-zinc-50 p-3 text-sm dark:bg-ink-850">{detail.description}</p>}
            <div className="max-h-60 overflow-y-auto rounded-lg border border-zinc-100 dark:border-ink-800">
              {detail.members.map((m) => <div key={m.id} className="flex items-center gap-3 px-3 py-2 text-sm"><Avatar src={m.avatarUrl} name={m.fullName} size="xs" /><span className="flex-1">{m.fullName} <span className="text-zinc-500">@{m.username}</span></span>{m.isAdmin && <Badge tone="sky">admin</Badge>}</div>)}
            </div>
            {!detail.removed && (
              <div className="flex flex-col gap-2 border-t border-zinc-100 pt-4 sm:flex-row dark:border-ink-800">
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (logged)" maxLength={300} />
                <Button variant="danger" loading={busy} onClick={remove}><Trash2 className="h-4 w-4" />Remove group</Button>
              </div>
            )}
          </div>
        )}
      </Dialog>
    </>
  );
}

/* --------------------------------- Reports ---------------------------------- */
function ReportCard({ r, onDone }) {
  const call = useAdminApi();
  const [action, setAction] = useState("none");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (status) => {
    setBusy(true);
    try {
      await call(`/api/admin/reports/${r.id}`, { method: "PATCH", body: { status, action, note: note || undefined } });
      toast.success(`Report ${status}`);
      onDone();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const tone = { open: "amber", reviewing: "sky", resolved: "green", dismissed: "zinc" }[r.status];
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={tone}>{r.status}</Badge><Badge tone="red">{r.reason}</Badge>
        <span className="text-zinc-500">{fmt(r.createdAt)}</span>
        <span className="ml-auto text-xs text-zinc-500">by {r.reporter ? `@${r.reporter.username}` : "deleted user"}</span>
      </div>
      <div className="mt-3 space-y-1 text-sm">
        {r.targetUser && <p>User: <strong>{r.targetUser.fullName}</strong> <span className="text-zinc-500">@{r.targetUser.username}</span> {r.targetUser.status === "suspended" && <Badge tone="red">suspended</Badge>}</p>}
        {r.group && <p>Group: <strong>{r.group.name}</strong> {r.group.removed && <Badge tone="red">removed</Badge>}</p>}
        {r.details && <p className="text-zinc-600 dark:text-ink-400">&ldquo;{r.details}&rdquo;</p>}
      </div>
      {r.messageSnapshot && (
        <div className="mt-3 rounded-lg border-l-4 border-red-400 bg-zinc-50 p-3 text-sm dark:bg-ink-850">
          <p className="mb-1 text-xs text-zinc-500">Reported {r.messageSnapshot.messageType} message · {fmt(r.messageSnapshot.sentAt)}</p>
          {r.messageSnapshot.text && <p className="whitespace-pre-wrap break-words">{r.messageSnapshot.text}</p>}
          {r.messageSnapshot.mediaUrl && (r.messageSnapshot.messageType === "image" ? <img src={r.messageSnapshot.mediaUrl} alt="Reported media" className="mt-2 max-h-48 rounded" /> : <a href={r.messageSnapshot.mediaUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-sky-600 underline">Open attachment</a>)}
        </div>
      )}
      {r.resolution && <p className="mt-3 text-xs text-zinc-500">Action taken: {r.resolution.action}{r.resolution.note && ` — ${r.resolution.note}`}</p>}
      {(r.status === "open" || r.status === "reviewing") && (
        <div className="mt-4 flex flex-col gap-2 border-t border-zinc-100 pt-3 lg:flex-row dark:border-ink-800">
          <Select value={action} onChange={(e) => setAction(e.target.value)} className="lg:w-52">
            <option value="none">No action</option><option value="warn">Warn (log only)</option>
            {r.messageId && <option value="delete_message">Delete message</option>}
            {r.targetUser && <option value="suspend_user">Suspend user</option>}
            {r.group && <option value="remove_group">Remove group</option>}
          </Select>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Moderator note" maxLength={500} />
          <div className="flex gap-2">
            {r.status === "open" && <Button variant="outline" disabled={busy} onClick={() => submit("reviewing")}>Reviewing</Button>}
            <Button variant="secondary" disabled={busy} onClick={() => submit("dismissed")}>Dismiss</Button>
            <Button loading={busy} onClick={() => submit("resolved")}>Resolve</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export function AdminReports() {
  const [status, setStatus] = useState("open");
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [status]);
  const { data, error, reload } = useList(`/api/admin/reports?status=${status}&page=${page}`, []);
  return (
    <>
      <PageTitle title="Reports" sub="Review user and message reports" />
      <div className="mb-4 flex flex-wrap gap-2">
        {["open", "reviewing", "resolved", "dismissed", "all"].map((s) => <Button key={s} size="sm" variant={status === s ? "primary" : "outline"} onClick={() => setStatus(s)} className="capitalize">{s}</Button>)}
      </div>
      {!data ? <Loading error={error} onRetry={reload} /> : !data.items.length ? <Card className="p-10 text-center text-sm text-zinc-500">No {status !== "all" ? status : ""} reports</Card> : (
        <div className="space-y-3">{data.items.map((r) => <ReportCard key={r.id} r={r} onDone={reload} />)}</div>
      )}
      {data && <Card className="mt-3"><Pager page={data.page} pages={data.pages} onPage={setPage} /></Card>}
    </>
  );
}

/* ---------------------------------- Admins ---------------------------------- */
export function AdminAdmins() {
  const me = useAdmin();
  const call = useAdminApi();
  const { data, error, reload } = useList("/api/admin/admins");
  const [resetFor, setResetFor] = useState(null);
  const [deleteFor, setDeleteFor] = useState(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(adminCreateSchema), defaultValues: { username: "", email: "", password: "", role: "moderator" } });
  const create = async (v) => {
    try {
      await call("/api/admin/create", { method: "POST", body: v });
      toast.success("Admin account created. Share the credentials securely.");
      reset();
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  const doReset = async () => {
    const parsed = adminPasswordSchema.safeParse(pw);
    if (!parsed.success) return toast.error(parsed.error.issues[0].message);
    setBusy(true);
    try {
      await call(`/api/admin/admins/${resetFor.id}/password`, { method: "POST", body: { password: pw } });
      toast.success("Password reset");
      setResetFor(null);
      setPw("");
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const doDelete = async () => {
    setBusy(true);
    try {
      await call(`/api/admin/admins/${deleteFor.id}`, { method: "DELETE" });
      toast.success(`Deleted admin "${deleteFor.username}"`);
      setDeleteFor(null);
      reload();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  const toggleActive = async (a) => {
    try {
      await call(`/api/admin/admins/${a.id}`, { method: "PATCH", body: { active: !a.active } });
      toast.success(a.active ? "Admin deactivated" : "Admin activated");
      reload();
    } catch (e) {
      toast.error(e.message);
    }
  };
  return (
    <>
      <PageTitle title="Admin accounts" sub="There is no public admin registration — accounts are created here." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          {!data ? <Loading error={error} onRetry={reload} /> : (
            <div className="divide-y divide-zinc-100 dark:divide-ink-800">
              {data.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 p-4">
                  <Avatar name={a.username} size="sm" />
                  <div className="min-w-0 flex-1"><p className="font-medium">{a.username} {a.id === me.id && <span className="text-xs text-zinc-500">(you)</span>}</p><p className="text-xs text-zinc-500">{a.email || "no email"} · last login {fmt(a.lastLoginAt)}</p></div>
                  <Badge tone={a.role === "superadmin" ? "sky" : "zinc"}>{a.role}</Badge>
                  {!a.active && <Badge tone="red">inactive</Badge>}
                  {me.role === "superadmin" && a.id !== me.id && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setResetFor(a)}>Reset password</Button>
                      {a.role !== "superadmin" && <Button size="sm" variant={a.active ? "danger-ghost" : "outline"} onClick={() => toggleActive(a)}>{a.active ? "Deactivate" : "Activate"}</Button>}
                      {a.role !== "superadmin" && <Button size="sm" variant="danger" onClick={() => setDeleteFor(a)} aria-label={`Delete ${a.username}`}><Trash2 className="h-4 w-4" />Delete</Button>}
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card className="h-fit p-5">
          <h2 className="mb-4 font-medium">Create admin account</h2>
          <form onSubmit={handleSubmit(create)} className="space-y-3" noValidate>
            <Field label="Username" error={errors.username?.message}><Input autoComplete="off" {...register("username")} /></Field>
            <Field label={<span>Email <span className="font-normal text-zinc-400">(optional)</span></span>} error={errors.email?.message} hint="They sign in with the username"><Input type="email" autoComplete="off" {...register("email")} /></Field>
            <Field label="Temporary password" error={errors.password?.message}><PasswordInput autoComplete="new-password" {...register("password")} /></Field>
            <Field label="Role">
              <Select {...register("role")}>
                <option value="moderator">Moderator — users, groups, reports</option>
                {me.role === "superadmin" && <option value="admin">Admin — also delete users, create moderators, logs</option>}
              </Select>
            </Field>
            <Button type="submit" className="w-full" loading={isSubmitting}>Create account</Button>
          </form>
        </Card>
      </div>
      <Dialog open={!!resetFor} onOpenChange={(o) => !o && setResetFor(null)} title={`Reset password for ${resetFor?.username}`} description="They'll be signed out of all sessions.">
        <div className="space-y-4 p-5">
          <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" autoComplete="new-password" />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setResetFor(null)}>Cancel</Button><Button loading={busy} onClick={doReset}>Reset password</Button></div>
        </div>
      </Dialog>
      <ConfirmDialog
        open={!!deleteFor}
        onOpenChange={(o) => !o && setDeleteFor(null)}
        title={`Delete admin "${deleteFor?.username}"?`}
        body="This permanently removes the admin account and signs it out. Their past actions stay in the activity log."
        confirmLabel="Delete admin"
        danger
        loading={busy}
        onConfirm={doDelete}
      />
    </>
  );
}

/* ----------------------------------- Logs ----------------------------------- */
export function AdminLogs() {
  const [q, setQ] = useState("");
  const dq = useDebounce(q, 350);
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [dq]);
  const { data, error, reload } = useList(`/api/admin/logs?q=${encodeURIComponent(dq)}&page=${page}`, []);
  return (
    <>
      <PageTitle title="Activity log" sub="Every sensitive admin action is recorded" />
      <Card>
        <div className="border-b border-zinc-100 p-3 dark:border-ink-800"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by action or admin" className="pl-9" /></div></div>
        {!data ? <Loading error={error} onRetry={reload} /> : !data.items.length ? <p className="p-10 text-center text-sm text-zinc-500">No entries</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-xs uppercase tracking-wide text-zinc-500 dark:bg-ink-850"><tr><th className="px-4 py-2.5">Time</th><th className="px-4 py-2.5">Admin</th><th className="px-4 py-2.5">Action</th><th className="px-4 py-2.5">Details</th><th className="hidden px-4 py-2.5 md:table-cell">IP</th></tr></thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id} className="border-t border-zinc-100 align-top dark:border-ink-800">
                    <td className="whitespace-nowrap px-4 py-2.5 text-zinc-500">{fmt(l.createdAt)}</td>
                    <td className="px-4 py-2.5">{l.adminUsername}</td>
                    <td className="px-4 py-2.5"><Badge tone={/failed|delete|remove|suspend/.test(l.action) ? "red" : "zinc"}>{l.action}</Badge></td>
                    <td className="max-w-md break-words px-4 py-2.5 text-zinc-600 dark:text-ink-400">{l.details || (l.targetType ? `${l.targetType} ${l.targetId}` : "")}</td>
                    <td className="hidden px-4 py-2.5 text-zinc-500 md:table-cell">{l.ip}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
      </Card>
    </>
  );
}

/* --------------------------------- Settings --------------------------------- */
export function AdminSettings() {
  const me = useAdmin();
  const call = useAdminApi();
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(adminChangeOwnPasswordSchema), defaultValues: { currentPassword: "", newPassword: "" } });
  const submit = async (v) => {
    try {
      await call("/api/admin/password", { method: "POST", body: v });
      toast.success("Password changed. Other sessions were signed out.");
      reset();
    } catch (e) {
      setError("currentPassword", { message: e.message });
    }
  };
  return (
    <>
      <PageTitle title="Account" sub={[me.username, me.email, me.role].filter(Boolean).join(" · ")} />
      <Card className="max-w-md p-5">
        <h2 className="mb-4 font-medium">Change password</h2>
        <form onSubmit={handleSubmit(submit)} className="space-y-3" noValidate>
          <Field label="Current password" error={errors.currentPassword?.message}><PasswordInput autoComplete="current-password" {...register("currentPassword")} /></Field>
          <Field label="New password" error={errors.newPassword?.message}><PasswordInput autoComplete="new-password" {...register("newPassword")} /></Field>
          <Button type="submit" loading={isSubmitting}>Update password</Button>
        </form>
      </Card>
    </>
  );
}

export { Textarea };
