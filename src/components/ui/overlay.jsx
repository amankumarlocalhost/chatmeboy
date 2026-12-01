"use client";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { X } from "lucide-react";
import { cn } from "@/lib/cn.utility";

/* --------------------------------- Dialog --------------------------------- */
export function Dialog({ open, onOpenChange, title, description, children, className, hideClose, wide }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] data-[state=open]:animate-fade" />
        <DialogPrimitive.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[92dvh] w-[calc(100%-1.5rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-white shadow-2xl focus:outline-none data-[state=open]:animate-pop dark:bg-ink-900",
            wide ? "max-w-2xl" : "max-w-md",
            className
          )}
          aria-describedby={description ? undefined : undefined}
        >
          {(title || !hideClose) && (
            <div className="flex items-center justify-between gap-4 border-b border-zinc-100 px-5 py-4 dark:border-ink-800">
              <div className="min-w-0">
                {title && <DialogPrimitive.Title className="truncate text-base font-semibold">{title}</DialogPrimitive.Title>}
                {description && (
                  <DialogPrimitive.Description className="mt-0.5 text-xs text-zinc-500 dark:text-ink-400">{description}</DialogPrimitive.Description>
                )}
              </div>
              {!hideClose && (
                <DialogPrimitive.Close className="rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-ink-400 dark:hover:bg-ink-800" aria-label="Close">
                  <X className="h-5 w-5" />
                </DialogPrimitive.Close>
              )}
            </div>
          )}
          {!title && <DialogPrimitive.Title className="sr-only">Dialog</DialogPrimitive.Title>}
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Simple confirm dialog. */
export function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel = "Confirm", danger, loading, onConfirm, children }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={title}>
      <div className="space-y-4 px-5 py-4">
        {body && <p className="text-sm text-zinc-600 dark:text-ink-400">{body}</p>}
        {children}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-lg px-4 text-sm font-medium text-brand-700 hover:bg-zinc-100 dark:text-brand-400 dark:hover:bg-ink-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={cn(
              "h-9 rounded-lg px-4 text-sm font-medium text-white disabled:opacity-60",
              danger ? "bg-red-600 hover:bg-red-700" : "bg-brand-500 hover:bg-brand-600"
            )}
          >
            {loading ? "Please wait…" : confirmLabel}
          </button>
        </div>
      </div>
    </Dialog>
  );
}

/* ------------------------------ Dropdown menu ----------------------------- */
export function Menu({ trigger, children, align = "end", side = "bottom" }) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={8}
          className="z-50 min-w-48 overflow-hidden rounded-xl border border-zinc-100 bg-white py-1.5 shadow-xl data-[state=open]:animate-pop dark:border-ink-700 dark:bg-ink-800"
        >
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

export function MenuItem({ icon: Icon, children, onSelect, danger, disabled }) {
  return (
    <Dropdown.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "flex cursor-pointer select-none items-center gap-3 px-4 py-2.5 text-sm outline-none data-[disabled]:pointer-events-none data-[highlighted]:bg-zinc-100 data-[disabled]:opacity-50 dark:data-[highlighted]:bg-ink-700",
        danger ? "text-red-600 dark:text-red-400" : "text-zinc-700 dark:text-ink-200"
      )}
    >
      {Icon && <Icon className="h-4 w-4 opacity-70" />}
      {children}
    </Dropdown.Item>
  );
}

export function MenuSeparator() {
  return <Dropdown.Separator className="my-1 h-px bg-zinc-100 dark:bg-ink-700" />;
}
