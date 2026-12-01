import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { updateProfile } from "@/server/services/user.service";
import { profileUpdateSchema } from "@/validations/schemas.utility";

export const PATCH = route(async (req) => {
  const me = await requireUser(req);
  const input = await body(req, profileUpdateSchema);
  return ok(await updateProfile(me._id, input), "Profile updated");
});
