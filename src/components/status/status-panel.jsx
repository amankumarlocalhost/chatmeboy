"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CircleDashed, Eye, Image as ImageIcon, Pause, Play, Plus, Send, Trash2, Type, X } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button, IconButton } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlay";
import { Select, Spinner } from "@/components/ui/form-controls";
import { EmptyState, PanelHeader } from "@/components/ui/panel";
import { useChatStore } from "@/store/use-chat-store.hook";
import { api, uploadFile } from "@/lib/api-client.utility";
import { formatListDate, formatTime } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

const COLORS = ["#0f766e", "#7c3aed", "#be123c", "#1d4ed8", "#b45309", "#334155", "#15803d", "#c026d3"];
const IMAGE_MS = 5000;

/** Segmented ring showing how many updates (and which are unseen). */
function StatusRing({ items, children }) {
  const n = items.length;
  const r = 26;
  const c = 2 * Math.PI * r;
  const gap = n > 1 ? 4 : 0;
  const seg = c / n - gap;
  return (
    <span className="relative inline-flex h-14 w-14 items-center justify-center">
      <svg className="absolute inset-0 -rotate-90" viewBox="0 0 56 56">
        {items.map((it, i) => (
          <circle key={it.id} cx="28" cy="28" r={r} fill="none" strokeWidth="2.5" strokeLinecap="round" className={it.viewed ? "stroke-zinc-300 dark:stroke-ink-600" : "stroke-brand-500"} strokeDasharray={`${seg} ${c - seg}`} strokeDashoffset={-i * (seg + gap)} />
        ))}
      </svg>
      {children}
    </span>
  );
}

function Composer({ open, onClose, onPosted }) {
  const [mode, setMode] = useState("text");
  const [text, setText] = useState("");
  const [color, setColor] = useState(COLORS[0]);
  const [file, setFile] = useState(null);
  const [caption, setCaption] = useState("");
  const [audience, setAudience] = useState("contacts");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const fileRef = useRef(null);
  useEffect(() => {
    if (!open) {
      setText("");
      setFile(null);
      setCaption("");
      setMode("text");
      setProgress(0);
    }
  }, [open]);
  const pick = (e) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!/^(image|video)\//.test(f.type)) return toast.error("Choose a photo or video");
    setFile(f);
    setMode("media");
  };
  const post = async () => {
    setBusy(true);
    try {
      let body;
      if (mode === "text") body = { type: "text", text: text.trim(), background: color, audience };
      else {
        const kind = file.type.startsWith("video/") ? "video" : "image";
        const up = await uploadFile(file, kind, { onProgress: setProgress });
        body = { type: kind, uploadId: up.id, caption: caption.trim() || undefined, audience };
      }
      await api("/api/status", { method: "POST", body });
      toast.success("Status posted · visible for 24 hours");
      onPosted();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="New status">
      <div className="space-y-4 p-5">
        <div className="flex gap-2">
          <Button variant={mode === "text" ? "primary" : "secondary"} size="sm" onClick={() => setMode("text")}><Type className="h-4 w-4" />Text</Button>
          <Button variant={mode === "media" ? "primary" : "secondary"} size="sm" onClick={() => fileRef.current?.click()}><ImageIcon className="h-4 w-4" />Photo / video</Button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm" hidden onChange={pick} />
        </div>
        {mode === "text" ? (
          <>
            <div className="flex aspect-[4/5] max-h-[45dvh] w-full items-center justify-center rounded-xl p-6" style={{ background: color }}>
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={700} placeholder="Type a status" autoFocus className="w-full resize-none bg-transparent text-center text-2xl font-medium text-white placeholder:text-white/60 focus:outline-none" rows={5} />
            </div>
            <div className="flex gap-2">
              {COLORS.map((c) => <button key={c} onClick={() => setColor(c)} className={cn("h-7 w-7 rounded-full ring-offset-2 dark:ring-offset-ink-900", color === c && "ring-2 ring-brand-500")} style={{ background: c }} aria-label={`Color ${c}`} />)}
            </div>
          </>
        ) : file ? (
          <>
            <div className="flex max-h-[45dvh] items-center justify-center overflow-hidden rounded-xl bg-black">
              {file.type.startsWith("video/") ? <video src={URL.createObjectURL(file)} controls className="max-h-[45dvh]" /> : <img src={URL.createObjectURL(file)} alt="" className="max-h-[45dvh] object-contain" />}
            </div>
            <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={700} placeholder="Add a caption…" className="h-10 w-full rounded-lg bg-zinc-100 px-3 text-sm focus:outline-none dark:bg-ink-800" />
          </>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-ink-400">Visible to
            <Select value={audience} onChange={(e) => setAudience(e.target.value)} className="h-8 w-auto text-xs">
              <option value="contacts">My contacts</option>
              <option value="everyone">Contacts & chats</option>
            </Select>
          </label>
          <Button onClick={post} loading={busy} disabled={mode === "text" ? !text.trim() : !file}>
            <Send className="h-4 w-4" />{busy && progress && progress < 100 ? `${progress}%` : "Post"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Full-screen story viewer. groups: [{user, items}], start at groupIndex. */
function StatusViewer({ groups, startGroup, isMine, onClose, onChanged }) {
  const [gi, setGi] = useState(startGroup);
  const [ii, setIi] = useState(() => Math.max(0, groups[startGroup]?.items.findIndex((i) => !i.viewed)));
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [viewers, setViewers] = useState(null);
  const videoRef = useRef(null);
  const group = groups[gi];
  const item = group?.items[ii];

  const next = useCallback(() => {
    setProgress(0);
    if (ii + 1 < group.items.length) setIi(ii + 1);
    else if (gi + 1 < groups.length) {
      setGi(gi + 1);
      setIi(0);
    } else onClose();
  }, [ii, gi, group, groups.length, onClose]);
  const prev = () => {
    setProgress(0);
    if (ii > 0) setIi(ii - 1);
    else if (gi > 0) {
      setGi(gi - 1);
      setIi(0);
    }
  };

  useEffect(() => {
    if (!item) return;
    setViewers(null);
    if (!isMine && !item.viewed) api(`/api/status/${item.id}/view`, { method: "POST" }).then(onChanged).catch(() => {});
  }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!item || paused || item.media?.resourceType === "video") return;
    const started = Date.now() - progress * IMAGE_MS;
    const t = setInterval(() => {
      const p = (Date.now() - started) / IMAGE_MS;
      if (p >= 1) {
        clearInterval(t);
        next();
      } else setProgress(p);
    }, 50);
    return () => clearInterval(t);
  }, [item, paused, next]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [paused, item]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") next();
      if (e.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const showViewers = async () => {
    setPaused(true);
    try {
      setViewers((await api(`/api/status/${item.id}`)).viewers || []);
    } catch (e) {
      toast.error(e.message);
    }
  };
  const remove = async () => {
    try {
      await api(`/api/status/${item.id}`, { method: "DELETE" });
      toast.success("Status deleted");
      onChanged();
      onClose();
    } catch (e) {
      toast.error(e.message);
    }
  };

  if (!item) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black animate-fade" role="dialog" aria-modal="true" aria-label="Status viewer">
      <div className="relative flex h-full w-full max-w-md flex-col">
        <div className="absolute inset-x-0 top-0 z-10 space-y-3 bg-gradient-to-b from-black/60 to-transparent p-3">
          <div className="flex gap-1">
            {group.items.map((it, i) => (
              <span key={it.id} className="h-0.5 flex-1 overflow-hidden rounded bg-white/30">
                <span className="block h-full bg-white" style={{ width: `${i < ii ? 100 : i === ii ? progress * 100 : 0}%` }} />
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 text-white">
            <Avatar src={group.user.avatarUrl} name={group.user.fullName} size="sm" />
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{isMine ? "My status" : group.user.fullName}</p><p className="text-xs text-white/70">{formatListDate(item.createdAt)} {formatTime(item.createdAt)}</p></div>
            <button onClick={() => setPaused((p) => !p)} className="rounded-full p-1.5 hover:bg-white/10" aria-label={paused ? "Play" : "Pause"}>{paused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}</button>
            {isMine && <button onClick={remove} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Delete status"><Trash2 className="h-5 w-5" /></button>}
            <button onClick={onClose} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Close"><X className="h-6 w-6" /></button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center" onPointerDown={() => setPaused(true)} onPointerUp={() => setPaused(false)}>
          {item.type === "text" ? (
            <div className="flex h-full w-full items-center justify-center p-10" style={{ background: item.background }}>
              <p className="whitespace-pre-wrap break-words text-center text-2xl font-medium text-white">{item.text}</p>
            </div>
          ) : item.media.resourceType === "video" ? (
            <video ref={videoRef} key={item.id} src={item.media.url} autoPlay playsInline className="max-h-full w-full" onTimeUpdate={(e) => setProgress(e.currentTarget.currentTime / (e.currentTarget.duration || 1))} onEnded={next} />
          ) : (
            <img src={item.media.url} alt="" className="max-h-full w-full object-contain" />
          )}
        </div>
        {item.caption && <p className="absolute inset-x-0 bottom-16 bg-black/40 px-6 py-3 text-center text-sm text-white">{item.caption}</p>}

        <button onClick={prev} className="absolute left-0 top-20 bottom-20 w-1/4" aria-label="Previous"><ChevronLeft className="ml-2 hidden h-8 w-8 text-white/70 md:block" /></button>
        <button onClick={next} className="absolute right-0 top-20 bottom-20 flex w-1/4 justify-end" aria-label="Next"><ChevronRight className="mr-2 hidden h-8 w-8 self-center text-white/70 md:block" /></button>

        {isMine && (
          <button onClick={showViewers} className="absolute inset-x-0 bottom-4 mx-auto flex w-fit items-center gap-1.5 rounded-full bg-black/40 px-3 py-1.5 text-sm text-white"><Eye className="h-4 w-4" />{item.viewerCount ?? 0} views</button>
        )}
        {viewers && (
          <div className="absolute inset-x-0 bottom-0 z-20 max-h-[50%] overflow-y-auto rounded-t-2xl bg-white p-4 dark:bg-ink-900">
            <div className="mb-2 flex items-center justify-between"><p className="text-sm font-medium">Viewed by {viewers.length}</p><IconButton label="Close" size="icon-sm" onClick={() => { setViewers(null); setPaused(false); }}><X className="h-4 w-4" /></IconButton></div>
            {!viewers.length ? <p className="py-4 text-center text-xs text-zinc-500">No views yet</p> : viewers.map((v) => (
              <div key={v.user.id} className="flex items-center gap-3 py-2"><Avatar src={v.user.avatarUrl} name={v.user.fullName} size="sm" /><span className="flex-1 text-sm">{v.user.fullName}</span><span className="text-xs text-zinc-500">{formatTime(v.at)}</span></div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function StatusPanel({ onBack }) {
  const me = useChatStore((s) => s.me);
  const [feed, setFeed] = useState(null);
  const [composer, setComposer] = useState(false);
  const [viewer, setViewer] = useState(null);
  const load = useCallback(() => api("/api/status").then(setFeed).catch((e) => toast.error(e.message)), []);
  useEffect(() => {
    load();
    const fn = () => load();
    window.addEventListener("cw:status-changed", fn);
    return () => window.removeEventListener("cw:status-changed", fn);
  }, [load]);

  const myGroup = feed && me ? [{ user: { ...me }, items: feed.mine }] : [];
  const recent = feed?.others.filter((g) => !g.allViewed) || [];
  const viewed = feed?.others.filter((g) => g.allViewed) || [];

  const Item = ({ g, onClick, sub }) => (
    <button onClick={onClick} className="flex w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-ink-850">
      <StatusRing items={g.items}><Avatar src={g.user.avatarUrl} name={g.user.fullName} size="md" /></StatusRing>
      <span className="min-w-0"><span className="block truncate text-[15px]">{g.user.fullName}</span><span className="text-xs text-zinc-500">{sub}</span></span>
    </button>
  );

  return (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900">
      <PanelHeader title="Status" onBack={onBack} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!feed ? <div className="flex justify-center py-8"><Spinner /></div> : (
          <>
            <div className="flex items-center gap-4 px-4 py-3">
              <button onClick={() => (feed.mine.length ? setViewer({ groups: myGroup, start: 0, mine: true }) : setComposer(true))} className="relative">
                {feed.mine.length ? <StatusRing items={feed.mine}><Avatar src={me.avatarUrl} name={me.fullName} /></StatusRing> : <Avatar src={me.avatarUrl} name={me.fullName} />}
              </button>
              <button onClick={() => (feed.mine.length ? setViewer({ groups: myGroup, start: 0, mine: true }) : setComposer(true))} className="min-w-0 flex-1 text-left">
                <span className="block text-[15px]">My status</span>
                <span className="text-xs text-zinc-500">{feed.mine.length ? `${feed.mine.length} update${feed.mine.length > 1 ? "s" : ""} · ${formatListDate(feed.mine.at(-1).createdAt)}` : "Tap to add a status update"}</span>
              </button>
              <IconButton label="Add status" onClick={() => setComposer(true)} className="bg-brand-500 text-white hover:bg-brand-600 dark:text-ink-950"><Plus className="h-5 w-5" /></IconButton>
            </div>
            {recent.length > 0 && <p className="px-4 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-brand-600 dark:text-brand-400">Recent updates</p>}
            {recent.map((g) => <Item key={g.user.id} g={g} sub={formatListDate(g.items.at(-1).createdAt)} onClick={() => setViewer({ groups: feed.others, start: feed.others.indexOf(g) })} />)}
            {viewed.length > 0 && <p className="px-4 pb-1 pt-3 text-xs font-medium uppercase tracking-wide text-zinc-500">Viewed updates</p>}
            {viewed.map((g) => <Item key={g.user.id} g={g} sub={formatListDate(g.items.at(-1).createdAt)} onClick={() => setViewer({ groups: feed.others, start: feed.others.indexOf(g) })} />)}
            {!feed.others.length && <EmptyState icon={CircleDashed} title="No updates from contacts" body="Status updates disappear after 24 hours." />}
          </>
        )}
      </div>
      <Composer open={composer} onClose={() => setComposer(false)} onPosted={load} />
      {viewer && <StatusViewer groups={viewer.groups} startGroup={viewer.start} isMine={!!viewer.mine} onClose={() => { setViewer(null); load(); }} onChanged={() => {}} />}
    </div>
  );
}
