import { z } from "zod";
import { body, ok, route } from "@/server/utils/api.utility";
import { requireUser } from "@/server/middleware/auth.middleware";
import { addContact, listContacts } from "@/server/services/user.service";
import { objectId } from "@/validations/schemas.utility";

export const GET = route(async (req) => {
  const me = await requireUser(req);
  return ok(await listContacts(me._id));
});

export const POST = route(async (req) => {
  const me = await requireUser(req);
  const { userId } = await body(req, z.object({ userId: objectId }));
  return ok(await addContact(me._id, userId), "Contact added", 201);
});
