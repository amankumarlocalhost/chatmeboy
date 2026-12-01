"use client";
import { forwardRef } from "react";
import { Loader2 } from "lucide-react";
import { cva } from "class-variance-authority";
import { cn } from "@/lib/cn.utility";

const buttonVariants = cva(
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] dark:focus-visible:ring-offset-ink-900",
  {
    variants: {
      variant: {
        primary: "bg-brand-500 text-white hover:bg-brand-600 dark:text-ink-950",
        secondary: "bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:bg-ink-800 dark:text-ink-200 dark:hover:bg-ink-700",
        outline: "border border-zinc-300 bg-transparent hover:bg-zinc-50 dark:border-ink-600 dark:hover:bg-ink-800",
        ghost: "bg-transparent hover:bg-zinc-100 dark:hover:bg-ink-800",
        danger: "bg-red-600 text-white hover:bg-red-700",
        "danger-ghost": "bg-transparent text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10",
        link: "h-auto px-0 text-brand-600 underline-offset-4 hover:underline dark:text-brand-400",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4",
        lg: "h-11 px-5 text-[15px]",
        icon: "h-10 w-10 rounded-full",
        "icon-sm": "h-8 w-8 rounded-full",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  }
);

export const Button = forwardRef(function Button({ className, variant, size, loading, disabled, children, ...props }, ref) {
  return (
    <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

/** Round icon button with an accessible label (title doubles as tooltip). */
export const IconButton = forwardRef(function IconButton({ label, className, active, size = "icon", children, ...props }, ref) {
  return (
    <Button
      ref={ref}
      variant="ghost"
      size={size}
      aria-label={label}
      title={label}
      className={cn("text-zinc-600 dark:text-ink-400", active && "bg-zinc-200/70 text-zinc-900 dark:bg-ink-700 dark:text-ink-200", className)}
      {...props}
    >
      {children}
    </Button>
  );
});
