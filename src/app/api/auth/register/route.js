import { fail } from "@/server/utils/api.utility";

/**
 * Public sign-up is disabled: accounts are created by an administrator
 * (Admin → Users → Create user, or POST /api/admin/users).
 */
export async function POST() {
  return fail(403, "Sign-up is disabled. Ask an administrator to create an account for you.", "SIGNUP_DISABLED");
}
