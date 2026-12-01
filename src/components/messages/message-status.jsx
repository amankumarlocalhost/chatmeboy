"use client";
import { AlertCircle, Check, CheckCheck, Clock } from "lucide-react";
import { cn } from "@/lib/cn.utility";

/** Single/double ticks: pending ⏱ → sent ✓ → delivered ✓✓ → read (blue) ✓✓ */
export function MessageStatus({ status, className }) {
  const base = cn("h-[15px] w-[15px] shrink-0", className);
  if (status === "pending" || status === "uploading") return <Clock className={cn(base, "h-3 w-3 opacity-70")} aria-label="Sending" />;
  if (status === "failed") return <AlertCircle className={cn(base, "text-red-500")} aria-label="Failed" />;
  if (status === "sent") return <Check className={cn(base, "opacity-70")} aria-label="Sent" />;
  if (status === "delivered") return <CheckCheck className={cn(base, "opacity-70")} aria-label="Delivered" />;
  if (status === "read") return <CheckCheck className={cn(base, "text-sky-500 dark:text-sky-400")} aria-label="Read" />;
  return null;
}
