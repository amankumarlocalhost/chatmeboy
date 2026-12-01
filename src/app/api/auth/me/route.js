import { ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { toMeDTO } from "@/server/services/serialize.service";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return ok({ user: toMeDTO(user) });
});
