"use client";

export default function GlobalError({ error, reset }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-medium">Something went wrong</p>
      <p className="max-w-sm text-sm text-zinc-500">{error?.digest ? `Error reference: ${error.digest}` : "Please try again."}</p>
      <button onClick={reset} className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600">
        Try again
      </button>
    </div>
  );
}
