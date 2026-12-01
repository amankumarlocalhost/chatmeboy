import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-light text-brand-600">404</p>
      <p className="text-sm text-zinc-500">This page doesn&apos;t exist.</p>
      <Link href="/" className="text-sm font-medium text-brand-600 hover:underline">
        Go home
      </Link>
    </div>
  );
}
