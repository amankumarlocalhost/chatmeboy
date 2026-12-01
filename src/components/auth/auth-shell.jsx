import Link from "next/link";
import { Lock, MessageCircle, Zap, Users } from "lucide-react";

export function Logo({ className = "" }) {
  return (
    <Link href="/" className={`inline-flex items-center gap-2.5 ${className}`}>
      <img src="/icon.svg" alt="" className="h-9 w-9" />
      <span className="text-lg font-bold tracking-tight">ChatWave</span>
    </Link>
  );
}

/** Two-column auth layout: brand panel + form card. */
export function AuthShell({ title, subtitle, children, footer }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-brand-700 p-12 text-white lg:flex lg:flex-col lg:justify-between dark:bg-ink-900">
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:22px_22px]" />
        <div className="relative">
          <div className="inline-flex items-center gap-2.5">
            <img src="/icon.svg" alt="" className="h-10 w-10 rounded-xl ring-2 ring-white/20" />
            <span className="text-xl font-bold tracking-tight">ChatWave</span>
          </div>
        </div>
        <div className="relative max-w-md space-y-8">
          <h2 className="text-4xl font-semibold leading-tight">Conversations that keep up with you.</h2>
          <ul className="space-y-4 text-white/85">
            {[
              [Zap, "Real-time delivery with sent, delivered and read receipts"],
              [Users, "Groups, voice notes, media, status updates and calls"],
              [Lock, "Encrypted in transit (HTTPS/WSS). Not end-to-end encrypted."],
            ].map(([Icon, text]) => (
              <li key={text} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-[15px] leading-relaxed">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/60">© {new Date().getFullYear()} ChatWave</p>
      </aside>

      <section className="flex items-center justify-center bg-zinc-50 px-4 py-10 dark:bg-ink-950">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <div className="rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-sm sm:p-8 dark:border-ink-800 dark:bg-ink-900">
            <div className="mb-6">
              <div className="mb-3 hidden h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600 sm:flex dark:bg-ink-800 dark:text-brand-400">
                <MessageCircle className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
              {subtitle && <p className="mt-1.5 text-sm text-zinc-500 dark:text-ink-400">{subtitle}</p>}
            </div>
            {children}
          </div>
          {footer && <div className="mt-6 text-center text-sm text-zinc-600 dark:text-ink-400">{footer}</div>}
        </div>
      </section>
    </main>
  );
}
