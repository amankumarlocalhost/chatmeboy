/**
 * Create the initial superadmin from environment variables.
 *
 *   INITIAL_ADMIN_USERNAME=... INITIAL_ADMIN_PASSWORD=... npm run seed:admin   (INITIAL_ADMIN_EMAIL optional)
 *
 * There is no public admin registration. After this, further admins are created
 * from the admin panel (Admins page) by an existing superadmin/admin.
 * Credentials are never hardcoded — remove INITIAL_ADMIN_PASSWORD from .env after seeding.
 */
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

const { connectDB, disconnectDB, syncIndexes } = await import("../src/server/database/db.utility.js");
const { Admin } = await import("../src/server/models/index.model.js");
const { hashPassword } = await import("../src/server/utils/security.utility.js");
const { adminCreateSchema } = await import("../src/validations/schemas.utility.js");

const username = process.env.INITIAL_ADMIN_USERNAME;
const email = process.env.INITIAL_ADMIN_EMAIL;
const password = process.env.INITIAL_ADMIN_PASSWORD;
const force = process.argv.includes("--reset-password");

if (!username || !password) {
  console.error("Set INITIAL_ADMIN_USERNAME and INITIAL_ADMIN_PASSWORD (INITIAL_ADMIN_EMAIL is optional) in .env or the environment.");
  process.exit(1);
}

const parsed = adminCreateSchema.safeParse({ username, email, password, role: "admin" });
if (!parsed.success) {
  console.error("Invalid initial admin values:");
  for (const i of parsed.error.issues) console.error(` - ${i.path.join(".")}: ${i.message}`);
  process.exit(1);
}

try {
  await connectDB();
  await syncIndexes();
  const or = [{ username: parsed.data.username }];
  if (parsed.data.email) or.push({ email: parsed.data.email });
  const existing = await Admin.findOne({ $or: or });
  if (existing && !force) {
    console.log(`Admin "${existing.username}" already exists. Use --reset-password to set a new password.`);
  } else if (existing && force) {
    existing.passwordHash = await hashPassword(password);
    existing.tokenVersion += 1;
    existing.active = true;
    existing.failedLogins = 0;
    existing.lockedUntil = undefined;
    await existing.save();
    console.log(`Password reset for admin "${existing.username}".`);
  } else {
    const anySuper = await Admin.exists({ role: "superadmin" });
    const a = await Admin.create({
      username: parsed.data.username,
      ...(parsed.data.email ? { email: parsed.data.email } : {}),
      passwordHash: await hashPassword(password),
      role: anySuper ? "admin" : "superadmin",
    });
    console.log(`Created ${a.role} "${a.username}". Sign in at /admin/login`);
  }
} catch (err) {
  console.error("Seeding failed:", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDB();
}
