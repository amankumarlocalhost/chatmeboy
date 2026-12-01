"use client";
import { createContext, useContext, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Flag, LayoutDashboard, LogOut, Menu as MenuIcon, ScrollText, Settings, ShieldCheck, Users, UsersRound, X } from "lucide-react";
import { api } from "@/lib/api-client.utility";
import { cn } from "@/lib/cn.utility";

const AdminCtx = createContext(null);
export const useAdmin = () => useContext(AdminCtx);

const NAV = [
  ["/admin/dashboard", "Dashboard", LayoutDashboard, "moderator"],
  ["/admin/users", "Users", Users, "moderator"],
  ["/admin/groups", "Groups", UsersRound, "moderator"],
  ["/admin/reports", "Reports", Flag, "moderator"],
  ["/admin/admins", "Admins", ShieldCheck, "admin"],
  ["/admin/logs", "Activity log", ScrollText, "admin"],
  ["/admin/settings", "Account", Settings, "moderator"],
];
const RANK = { moderator: 1, admin: 2, superadmin: 3 };

export function AdminShell({ admin, children }) {
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const logout = async () => {
    await api("/api/admin/logout", { method: "POST", admin: true }).catch(() => {});
    router.replace("/admin/login");
    router.refresh();
  };
  const nav = (
    <nav className="flex flex-1 flex-col gap-1 p-3">
      {NAV.filter(([, , , min]) => RANK[admin.role] >= RANK[min]).map(([href, label, Icon]) => (
        <Link key={href} href={href} onClick={() => setOpen(false)} className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors", path.startsWith(href) ? "bg-brand-500/15 font-medium text-brand-300" : "text-ink-400 hover:bg-ink-800 hover:text-ink-200")}>
          <Icon className="h-4 w-4" />{label}
        </Link>
      ))}
      <button onClick={logout} className="mt-auto flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink-400 hover:bg-ink-800 hover:text-red-400"><LogOut className="h-4 w-4" />Sign out</button>
    </nav>
  );
  return (
    <AdminCtx.Provider value={admin}>
      <div className="flex min-h-dvh bg-zinc-50 dark:bg-ink-950">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-ink-800 bg-ink-900 lg:flex">
          <div className="flex h-16 items-center gap-2.5 border-b border-ink-800 px-5 text-white"><img src="/icon.svg" alt="" className="h-7 w-7" /><span className="font-semibold">ChatWave Admin</span></div>
          {nav}
          <div className="border-t border-ink-800 p-4 text-xs text-ink-400"><p className="truncate font-medium text-ink-200">{admin.username}</p><p className="capitalize">{admin.role}</p></div>
        </aside>
        {open && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="flex w-64 flex-col bg-ink-900">
              <div className="flex h-14 items-center justify-between px-4 text-white"><span className="font-semibold">ChatWave Admin</span><button onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button></div>
              {nav}
            </div>
            <div className="flex-1 bg-black/50" onClick={() => setOpen(false)} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <header className="flex h-14 items-center gap-3 border-b border-zinc-200 bg-white px-4 lg:hidden">
            <button onClick={() => setOpen(true)} aria-label="Open menu"><MenuIcon className="h-5 w-5" /></button>
            <span className="font-semibold">Admin</span>
          </header>
          <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">{children}</div>
        </div>
      </div>
    </AdminCtx.Provider>
  );
}
