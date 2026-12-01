"use client";
import { useState } from "react";
import { Users, User } from "lucide-react";
import { cn } from "@/lib/cn.utility";
import { initials } from "@/lib/format.utility";

const COLORS = ["bg-emerald-600", "bg-sky-600", "bg-violet-600", "bg-amber-600", "bg-rose-600", "bg-teal-600", "bg-indigo-600", "bg-orange-600"];
const sizes = { xs: "h-7 w-7 text-[10px]", sm: "h-9 w-9 text-xs", md: "h-12 w-12 text-sm", lg: "h-20 w-20 text-xl", xl: "h-36 w-36 text-4xl" };

function colorFor(seed = "") {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function Avatar({ src, name, size = "md", group = false, online = false, ring = false, className }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cn("relative inline-flex shrink-0", className)}>
      <span
        className={cn(
          "inline-flex items-center justify-center overflow-hidden rounded-full font-semibold text-white",
          sizes[size],
          !src || failed ? colorFor(name) : "bg-zinc-200 dark:bg-ink-700",
          ring && "ring-2 ring-brand-500 ring-offset-2 ring-offset-white dark:ring-offset-ink-900"
        )}
      >
        {src && !failed ? (
          <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setFailed(true)} />
        ) : name ? (
          initials(name) || (group ? <Users className="h-1/2 w-1/2" /> : <User className="h-1/2 w-1/2" />)
        ) : group ? (
          <Users className="h-1/2 w-1/2" />
        ) : (
          <User className="h-1/2 w-1/2" />
        )}
      </span>
      {online && (
        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-brand-500 dark:border-ink-900" aria-label="online" />
      )}
    </span>
  );
}
