"use client";
import { useEffect, useRef, useState } from "react";
import { Download, FileArchive, FileSpreadsheet, FileText, File as FileIcon, Mic, Pause, Play, X } from "lucide-react";
import { formatBytes, formatDuration } from "@/lib/format.utility";
import { cn } from "@/lib/cn.utility";

/** Download a (cross-origin Cloudinary) file with its original name. */
export async function downloadFile(url, name = "download") {
  try {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error();
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** Cloudinary on-the-fly resize for thumbnails (keeps bandwidth low). */
export function thumb(url, w = 480) {
  if (!url || !url.includes("res.cloudinary.com") || !url.includes("/upload/")) return url;
  return url.replace("/upload/", `/upload/c_limit,w_${w},q_auto,f_auto/`);
}

function UploadOverlay({ msg, onCancel }) {
  if (msg.status !== "uploading") return null;
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black/40">
      <div className="relative flex h-14 w-14 items-center justify-center">
        <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="3" />
          <circle cx="18" cy="18" r="16" fill="none" stroke="white" strokeWidth="3" strokeDasharray={`${(msg.progress || 0) * 1.005} 100.5`} />
        </svg>
        <button onClick={onCancel} className="rounded-full p-1 text-white" aria-label="Cancel upload">
          <X className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

export function ImageContent({ msg, onOpen, onCancel }) {
  const m = msg.media;
  const ratio = m.width && m.height ? m.height / m.width : 0.75;
  return (
    <button onClick={() => msg.status !== "uploading" && onOpen?.(msg)} className="relative block w-[min(18rem,70vw)] overflow-hidden rounded-lg bg-black/5" aria-label="Open image">
      <div style={{ paddingTop: `${Math.min(Math.max(ratio, 0.5), 1.4) * 100}%` }} />
      <img src={msg.localPreview || thumb(m.url, 640)} alt={m.name || "Image"} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
      <UploadOverlay msg={msg} onCancel={onCancel} />
    </button>
  );
}

export function VideoContent({ msg, onOpen, onCancel }) {
  const m = msg.media;
  return (
    <div className="relative w-[min(18rem,70vw)] overflow-hidden rounded-lg bg-black">
      {msg.localPreview ? (
        <video src={msg.localPreview} className="aspect-video w-full object-cover" muted />
      ) : m.thumbnailUrl ? (
        <img src={thumb(m.thumbnailUrl, 640)} alt="" loading="lazy" className="aspect-video w-full object-cover" />
      ) : (
        <div className="aspect-video w-full" />
      )}
      {msg.status !== "uploading" && (
        <button onClick={() => onOpen?.(msg)} className="absolute inset-0 flex items-center justify-center" aria-label="Play video">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white">
            <Play className="ml-0.5 h-6 w-6 fill-white" />
          </span>
        </button>
      )}
      {m.duration ? <span className="absolute bottom-1.5 left-2 rounded bg-black/50 px-1.5 text-[11px] text-white">{formatDuration(m.duration)}</span> : null}
      <UploadOverlay msg={msg} onCancel={onCancel} />
    </div>
  );
}

const docIcon = (mime = "", name = "") => {
  if (/sheet|excel|csv/.test(mime) || /\.(xlsx?|csv)$/i.test(name)) return FileSpreadsheet;
  if (/zip/.test(mime)) return FileArchive;
  if (/pdf|word|text/.test(mime)) return FileText;
  return FileIcon;
};

export function DocumentContent({ msg, onCancel }) {
  const m = msg.media;
  const Icon = docIcon(m.mimeType, m.name);
  const ext = (m.name?.split(".").pop() || m.mimeType?.split("/").pop() || "").toUpperCase().slice(0, 5);
  return (
    <div className="flex w-[min(18rem,70vw)] items-center gap-3 rounded-lg bg-black/5 p-2.5 dark:bg-white/5">
      <span className="flex h-11 w-9 shrink-0 items-center justify-center rounded bg-white text-brand-600 shadow-sm dark:bg-ink-700 dark:text-brand-400">
        <Icon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{m.name || "Document"}</p>
        <p className="text-[11px] opacity-70">
          {ext} · {formatBytes(m.size)}
          {msg.status === "uploading" && ` · ${msg.progress || 0}%`}
        </p>
      </div>
      {msg.status === "uploading" ? (
        <button onClick={onCancel} className="rounded-full p-1.5 hover:bg-black/10" aria-label="Cancel upload">
          <X className="h-4 w-4" />
        </button>
      ) : (
        <button onClick={() => downloadFile(m.url, m.name)} className="rounded-full p-1.5 hover:bg-black/10 dark:hover:bg-white/10" aria-label="Download">
          <Download className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

let currentAudio = null;

/** Voice note / audio player with waveform bars and seek. */
export function AudioContent({ msg, mine }) {
  const m = msg.media;
  const ref = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(m.duration || 0);
  const bars = m.waveform?.length ? m.waveform : Array.from({ length: 40 }, (_, i) => 0.25 + 0.5 * Math.abs(Math.sin(i * 1.7)));

  useEffect(() => {
    const a = ref.current;
    if (!a) return;
    const onTime = () => setPos(a.currentTime);
    const onEnd = () => {
      setPlaying(false);
      setPos(0);
    };
    const onMeta = () => Number.isFinite(a.duration) && setDur(a.duration);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("ended", onEnd);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("pause", () => setPlaying(false));
    a.addEventListener("play", () => setPlaying(true));
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("ended", onEnd);
      a.removeEventListener("loadedmetadata", onMeta);
    };
  }, []);

  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) {
      if (currentAudio && currentAudio !== a) currentAudio.pause();
      currentAudio = a;
      a.play().catch(() => {});
    } else a.pause();
  };
  const seek = (e) => {
    const a = ref.current;
    if (!a || !dur) return;
    const rect = e.currentTarget.getBoundingClientRect();
    a.currentTime = ((e.clientX - rect.left) / rect.width) * dur;
  };
  const progress = dur ? pos / dur : 0;

  return (
    <div className="flex w-[min(17rem,68vw)] items-center gap-2.5 py-1">
      <audio ref={ref} src={msg.localPreview || m.url} preload="metadata" />
      <button
        onClick={toggle}
        disabled={msg.status === "uploading"}
        className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", mine ? "bg-brand-600 text-white dark:bg-brand-400 dark:text-ink-950" : "bg-zinc-500 text-white dark:bg-ink-600")}
        aria-label={playing ? "Pause" : "Play"}
      >
        {playing ? <Pause className="h-4 w-4 fill-current" /> : <Play className="ml-0.5 h-4 w-4 fill-current" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex h-8 cursor-pointer items-center gap-[2px]" onClick={seek} role="slider" aria-label="Seek" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          {bars.map((b, i) => (
            <span
              key={i}
              className={cn("w-[3px] shrink-0 rounded-full transition-colors", i / bars.length <= progress ? (mine ? "bg-brand-600 dark:bg-brand-300" : "bg-sky-500") : "bg-zinc-400/60 dark:bg-white/25")}
              style={{ height: `${Math.max(12, b * 100)}%` }}
            />
          ))}
        </div>
        <div className="flex items-center justify-between text-[11px] opacity-70">
          <span>{formatDuration(playing || pos ? pos : dur)}</span>
          {msg.type === "voice" && <Mic className="h-3 w-3" />}
          {msg.type === "audio" && <span className="truncate pl-2">{m.name}</span>}
        </div>
      </div>
    </div>
  );
}
