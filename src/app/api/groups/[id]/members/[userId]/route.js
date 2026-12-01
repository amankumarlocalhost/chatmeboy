import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { removeMember, setMemberRole } from "@/server/services/group.service";
import { groupRoleSchema } from "@/validations/schemas.utility";

/** Remove a participant (admins), or yourself (= leave). */
export const DELETE = route(async (req, { id, userId }) => {
  const me = await requireUser(req);
  return ok(await removeMember(me, id, userId), "Participant removed");
});

/** Promote/demote: { role: "admin" | "member" } */
export const PATCH = route(async (req, { id, userId }) => {
  const me = await requireUser(req);
  const { role } = await body(req, groupRoleSchema);
  return ok(await setMemberRole(me, id, userId, role), role === "admin" ? "Made group admin" : "Dismissed as admin");
});
