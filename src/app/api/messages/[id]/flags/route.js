import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { setMessageFlags } from "@/server/services/message.service";
import { messageFlagSchema } from "@/validations/schemas.utility";

/** Star (personal) or pin (for everyone in the chat). */
export const PATCH = route(async (req, { id }) => {
  const me = await requireUser(req);
  const input = await body(req, messageFlagSchema);
  return ok(await setMessageFlags(me._id, id, input));
});
