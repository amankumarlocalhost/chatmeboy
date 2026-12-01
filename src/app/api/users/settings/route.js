import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { updateSettings } from "@/server/services/user.service";
import { settingsUpdateSchema } from "@/validations/schemas.utility";

export const PATCH = route(async (req) => {
  const me = await requireUser(req);
  const input = await body(req, settingsUpdateSchema);
  return ok(await updateSettings(me._id, input), "Settings saved");
});
