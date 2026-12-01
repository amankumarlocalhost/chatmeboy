import { body, clientIp, ok, pageParams, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { createUserAccount, listUsers } from "@/server/services/admin.service";
import { adminCreateUserSchema } from "@/validations/schemas.utility";

/** GET /api/admin/users?q=&status=active|suspended|online&verified=yes|no&page=&limit= */
export const GET = route(async (req) => {
  await requireAdmin(req);
  const { q, page, limit } = pageParams(req, 20, 100);
  const sp = req.nextUrl.searchParams;
  return ok(await listUsers({ q, page, limit, status: sp.get("status"), verified: sp.get("verified") }));
});

/** POST /api/admin/users — admins create user accounts (there is no public sign-up). */
export const POST = route(async (req) => {
  const admin = await requireAdmin(req);
  const input = await body(req, adminCreateUserSchema);
  return ok(await createUserAccount(admin, input, clientIp(req)), "User created", 201);
});
