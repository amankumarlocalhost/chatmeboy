"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Laptop, Lock, MessageCircle, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Sidebar } from "@/components/sidebar/sidebar";
import { CallsPanel, ContactsPanel, NewChatPanel, NewGroupPanel, NotificationsPanel, StarredPanel } from "@/components/sidebar/left-panels";
import { ProfilePanel, SettingsPanel } from "@/components/settings/settings-panels";
import { StatusPanel } from "@/components/status/status-panel";
import { ChatPanel } from "@/components/chat/chat-panel";
import { InfoPanel, SearchPanel } from "@/components/chat/info-panels";
import { CallOverlay } from "@/components/calls/call-overlay";
import { Spinner } from "@/components/ui/form-controls";
import { useChatStore } from "@/store/use-chat-store.hook";
import { usePollingFallback, useSocketEvents } from "@/hooks/use-socket-events.hook";
import { useTheme } from "@/hooks/use-utils.hook";
import { api, setSessionLostHandler } from "@/lib/api-client.utility";
import { disconnectSocket } from "@/lib/socket-client.utility";
import { unlockAudio } from "@/lib/sound.utility";
import { cn } from "@/lib/cn.utility";

function Welcome() {
  return (
    <div className="hidden h-full flex-1 flex-col items-center justify-center border-l border-zinc-200 bg-zinc-50 px-8 text-center md:flex dark:border-ink-800 dark:bg-ink-850">
      <div className="relative mb-8">
        <div className="flex h-28 w-28 items-center justify-center rounded-[2rem] bg-brand-500/10 text-brand-600 dark:text-brand-400">
          <MessageCircle className="h-14 w-14" strokeWidth={1.4} />
        </div>
        <Laptop className="absolute -bottom-3 -right-6 h-12 w-12 rounded-xl bg-white p-2 text-zinc-500 shadow-md dark:bg-ink-800" />
      </div>
      <h1 className="text-3xl font-light tracking-tight text-zinc-800 dark:text-ink-200">ChatWave for the web</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-500 dark:text-ink-400">
        Send and receive messages in real time, share photos, voice notes and documents, and make calls — right from your browser.
      </p>
      <p className="mt-10 flex items-center gap-1.5 text-xs text-zinc-400"><Lock className="h-3 w-3" />Encrypted in transit · not end-to-end encrypted</p>
    </div>
  );
}

function ConnectionBanner() {
  const connection = useChatStore((s) => s.connection);
  const polling = useChatStore((s) => s.polling);
  if (polling && connection !== "offline") {
    return (
      <div className="flex items-center justify-center gap-2 bg-sky-600 px-4 py-1 text-xs font-medium text-white" role="status">
        Live connection unavailable on this server — messages sync every few seconds. Typing indicators and calls need a WebSocket host.
      </div>
    );
  }
  if (connection === "online" || connection === "connecting") return null;
  return (
    <div className={cn("flex items-center justify-center gap-2 px-4 py-1.5 text-xs font-medium text-white", connection === "offline" ? "bg-red-600" : "bg-amber-500")} role="status">
      {connection === "offline" ? <><WifiOff className="h-3.5 w-3.5" />You&apos;re offline. Messages will send when you reconnect.</> : <><Spinner className="h-3 w-3 border-white/40 border-t-white" />Reconnecting…</>}
    </div>
  );
}

export function ChatApp() {
  const router = useRouter();
  const params = useSearchParams();
  const me = useChatStore((s) => s.me);
  const activeId = useChatStore((s) => s.activeId);
  const leftPanel = useChatStore((s) => s.leftPanel);
  const rightPanel = useChatStore((s) => s.rightPanel);
  const openLeft = useChatStore((s) => s.openLeft);
  const [error, setError] = useState(null);

  useSocketEvents();
  usePollingFallback();
  useTheme(me?.appearance?.theme);

  const logout = useCallback(async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch {
      /* clear locally regardless */
    }
    disconnectSocket();
    useChatStore.getState().reset();
    router.replace("/login");
    router.refresh();
  }, [router]);

  useEffect(() => {
    let handled = false;
    const lost = async (e) => {
      if (handled) return;
      handled = true;
      if (e?.detail?.suspended) toast.error("Your account has been suspended.");
      disconnectSocket();
      // Clear HTTP-only cookies server-side, otherwise middleware would bounce /login → /chat.
      await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
      useChatStore.getState().reset();
      router.replace(e?.detail?.suspended ? "/login?suspended=1" : "/login");
      router.refresh();
    };
    setSessionLostHandler(() => lost());
    window.addEventListener("cw:session-lost", lost);
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => {
      window.removeEventListener("cw:session-lost", lost);
      window.removeEventListener("pointerdown", unlock);
    };
  }, [router]);

  useEffect(() => {
    const s = useChatStore.getState();
    Promise.all([api("/api/auth/me"), api("/api/chats"), api("/api/auth/config"), api("/api/notifications").catch(() => ({ items: [], unread: 0 }))])
      .then(([{ user }, chats, config, notifications]) => {
        s.setMe(user);
        s.setConfig(config);
        s.setConversations(chats);
        s.setNotifications(notifications);
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    const panel = params.get("panel");
    if (panel) openLeft(panel);
  }, [params, openLeft]);

  // Browser tab title with unread count.
  const unread = useChatStore((s) => Object.values(s.conversations).reduce((n, c) => n + (c.muted ? 0 : c.unread ? 1 : 0), 0));
  useEffect(() => {
    document.title = unread ? `(${unread}) ChatWave` : "ChatWave";
  }, [unread]);

  if (error) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-zinc-600 dark:text-ink-400">{error}</p>
        <button onClick={() => location.reload()} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white">Try again</button>
      </div>
    );
  }
  if (!me) {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4">
        <img src="/icon.svg" alt="" className="h-14 w-14 animate-pulse" />
        <p className="text-sm text-zinc-500">Loading your chats…</p>
      </div>
    );
  }

  const back = () => openLeft(null);
  const LEFT = {
    "new-chat": <NewChatPanel onBack={back} />,
    "new-group": <NewGroupPanel onBack={back} />,
    profile: <ProfilePanel onBack={back} />,
    settings: <SettingsPanel onBack={back} onLogout={logout} />,
    status: <StatusPanel onBack={back} />,
    calls: <CallsPanel onBack={back} />,
    starred: <StarredPanel onBack={back} />,
    contacts: <ContactsPanel onBack={back} />,
    notifications: <NotificationsPanel onBack={back} />,
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <ConnectionBanner />
      <div className="mx-auto flex min-h-0 w-full max-w-[1700px] flex-1 overflow-hidden bg-white shadow-sm 2xl:my-4 2xl:rounded-lg dark:bg-ink-900">
        <aside className={cn("h-full w-full shrink-0 border-r border-zinc-200 md:w-[340px] lg:w-[400px] dark:border-ink-800", activeId && "hidden md:block")}>
          <div key={leftPanel || "list"} className="h-full animate-slide-in">{LEFT[leftPanel] || <Sidebar onLogout={logout} />}</div>
        </aside>
        <main className={cn("h-full min-w-0 flex-1", !activeId && "hidden md:flex")}>{activeId ? <ChatPanel /> : <Welcome />}</main>
        {activeId && rightPanel && (
          <aside className="fixed inset-0 z-40 h-full w-full border-l border-zinc-200 animate-slide-in xl:static xl:z-auto xl:w-[380px] xl:shrink-0 dark:border-ink-800">
            {rightPanel === "info" ? <InfoPanel /> : <SearchPanel />}
          </aside>
        )}
      </div>
      <CallOverlay />
    </div>
  );
}
