import { body, clientIp, ok, route } from "@/server/utils/api.utility";
import { setAdminCookie } from "@/server/utils/cookies.utility";
import { adminLogin } from "@/server/services/admin.service";
import { adminLoginSchema } from "@/validations/schemas.utility";

/** Admin login. There is intentionally no admin registration endpoint. */
export const POST = route(async (req) => {
  const { identifier, password } = await body(req, adminLoginSchema);
  const { admin, token } = await adminLogin(identifier, password, clientIp(req));
  const res = ok({ admin }, "Signed in");
  setAdminCookie(res, token);
  return res;
});
