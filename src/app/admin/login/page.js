import { AdminLoginForm } from "@/components/admin/admin-login-form";

export const metadata = { title: "Admin sign in" };

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-ink-950 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-center gap-2.5 text-white">
          <img src="/icon.svg" alt="" className="h-9 w-9" />
          <span className="text-lg font-semibold">ChatWave Admin</span>
        </div>
        <div className="rounded-2xl border border-ink-800 bg-ink-900 p-6 text-ink-200 shadow-xl">
          <h1 className="text-xl font-semibold text-white">Sign in</h1>
          <p className="mb-5 mt-1 text-sm text-ink-400">Restricted area. All actions are logged.</p>
          <AdminLoginForm />
        </div>
      </div>
    </main>
  );
}
