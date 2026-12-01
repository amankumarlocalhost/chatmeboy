"use client";
import { ArrowLeft, X } from "lucide-react";
import { cn } from "@/lib/cn.utility";

/** Slide-in side panel header (WhatsApp-style drawers in the sidebar / right pane). */
export function PanelHeader({ title, onBack, onClose, children, className }) {
  return (
    <div className={cn("flex h-16 shrink-0 items-center gap-4 bg-brand-600 px-4 text-white dark:bg-ink-800 dark:text-ink-200", className)}>
      {onBack && (
        <button onClick={onBack} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </button>
      )}
      {onClose && (
        <button onClick={onClose} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
      )}
      <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2>
      {children}
    </div>
  );
}

export function Section({ title, children, className }) {
  return (
    <section className={cn("bg-white px-5 py-4 dark:bg-ink-900", className)}>
      {title && <h3 className="mb-3 text-[13px] font-medium text-brand-600 dark:text-brand-400">{title}</h3>}
      {children}
    </section>
  );
}

export function EmptyState({ icon: Icon, title, body, action, className }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-8 py-12 text-center", className)}>
      {Icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-600 dark:bg-ink-800 dark:text-brand-400">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <p className="text-sm font-medium text-zinc-800 dark:text-ink-200">{title}</p>
      {body && <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-500 dark:text-ink-400">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
