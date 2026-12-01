import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connectDB } from "@/server/database/db.utility";
import { requireAdminToken } from "@/server/middleware/auth.middleware";
import { toAdminDTO } from "@/server/services/admin.service";
import { AdminShell } from "@/components/admin/admin-shell";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Admin", template: "%s · ChatWave Admin" }, robots: { index: false } };

/**
 * Server-side guard: the admin token is verified against the database (active
 * account, token version) before any admin page renders. Admin APIs check again
 * independently on every request.
 */
export default async function AdminPanelLayout({ children }) {
  const jar = await cookies();
  let admin;
  try {
    await connectDB();
    admin = toAdminDTO(await requireAdminToken(jar.get("cw_admin")?.value));
  } catch {
    redirect("/admin/login");
  }
  return <AdminShell admin={admin}>{children}</AdminShell>;
}
