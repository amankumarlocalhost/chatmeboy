import { ok, route } from "@/server/utils/api.utility";
import { requireAdmin } from "@/server/middleware/auth.middleware";
import { toAdminDTO } from "@/server/services/admin.service";

export const GET = route(async (req) => ok({ admin: toAdminDTO(await requireAdmin(req)) }));
