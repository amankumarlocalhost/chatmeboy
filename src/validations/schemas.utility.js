import { z } from "zod";

/* Shared by client forms (React Hook Form) and server (API + Socket.IO). */

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id");
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^\+[1-9]\d{6,14}$/, "Use international format, e.g. +14155552671"));
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,24}$/, "3–24 chars: letters, numbers, underscore or dot");
/** User passwords: any value is accepted (no complexity rules), just not empty. */
export const passwordSchema = z.string().min(1, "Password is required").max(128, "At most 128 characters");
const privacyLevel = z.enum(["everyone", "contacts", "nobody"]);
const matchPasswords = (field, confirm) => (d) => d[field] === d[confirm];

/** Empty string → undefined, so optional form fields validate cleanly. */
const optional = (schema) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

/* ------------------------------- Auth ------------------------------- */
/** Sign in with username (with or without @) or phone number. */
export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Enter your username or phone number").max(64),
  password: z.string().min(1, "Required").max(128),
});
export const requestOtpSchema = z.object({ phone: phoneSchema, purpose: z.enum(["verify", "reset"]) });
export const verifyOtpSchema = z.object({ phone: phoneSchema, code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });
export const forgotPasswordSchema = z.object({ phone: phoneSchema });
export const resetPasswordSchema = z
  .object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine(matchPasswords("password", "confirmPassword"), { path: ["confirmPassword"], message: "Passwords do not match" });
export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1, "Required"), newPassword: passwordSchema, confirmPassword: z.string() })
  .refine(matchPasswords("newPassword", "confirmPassword"), { path: ["confirmPassword"], message: "Passwords do not match" });

/* ------------------------------ Profile ----------------------------- */
export const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1, "Required").max(60).optional(),
  about: z.string().trim().max(140).optional(),
  avatarUploadId: objectId.nullable().optional(),
  // "" removes the phone number
  phone: z.union([z.literal(""), phoneSchema]).optional(),
});
export const WALLPAPERS = ["default", "plain", "mint", "sky", "sand", "night", "rose"];
export const settingsUpdateSchema = z.object({
  privacy: z
    .object({ lastSeen: privacyLevel, profilePhoto: privacyLevel, about: privacyLevel, readReceipts: z.boolean() })
    .partial()
    .optional(),
  notifications: z
    .object({
      messages: z.boolean(),
      groups: z.boolean(),
      calls: z.boolean(),
      status: z.boolean(),
      sounds: z.boolean(),
      previews: z.boolean(),
    })
    .partial()
    .optional(),
  appearance: z
    .object({ theme: z.enum(["light", "dark", "system"]), wallpaper: z.enum(WALLPAPERS) })
    .partial()
    .optional(),
});

/* ------------------------------ Messages ---------------------------- */
export const sendMessageSchema = z
  .object({
    conversationId: objectId,
    clientId: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
    type: z.enum(["text", "image", "video", "audio", "voice", "document"]).default("text"),
    text: z.string().max(4096).default(""),
    uploadId: objectId.optional(),
    replyTo: objectId.optional(),
    mentions: z.array(objectId).max(50).optional(),
    waveform: z.array(z.number().min(0).max(1)).max(64).optional(),
    duration: z.number().min(0).max(3600).optional(),
  })
  .refine((d) => (d.type === "text" ? d.text.trim().length > 0 : !!d.uploadId), { message: "Message is empty" });

export const editMessageSchema = z.object({ text: z.string().trim().min(1, "Message is empty").max(4096) });
export const reactionSchema = z.object({ emoji: z.string().min(1).max(16).nullable() });
export const deleteMessageSchema = z.object({ scope: z.enum(["me", "everyone"]) });
export const forwardSchema = z.object({ messageId: objectId, conversationIds: z.array(objectId).min(1).max(5) });
export const messageFlagSchema = z.object({ starred: z.boolean().optional(), pinned: z.boolean().optional() });
export const markReadSchema = z.object({ conversationId: objectId });

/* ------------------------------- Chats ------------------------------ */
export const createChatSchema = z.object({ userId: objectId });
export const chatUpdateSchema = z.object({
  archived: z.boolean().optional(),
  pinned: z.boolean().optional(),
  muted: z.union([z.literal(false), z.enum(["8h", "1w", "always"])]).optional(),
  clear: z.literal(true).optional(),
});

/* ------------------------------- Groups ----------------------------- */
export const groupCreateSchema = z.object({
  name: z.string().trim().min(1, "Group name is required").max(64),
  description: z.string().trim().max(512).optional(),
  members: z.array(objectId).min(1, "Add at least one participant").max(255),
  avatarUploadId: objectId.optional(),
});
export const groupUpdateSchema = z.object({
  name: z.string().trim().min(1).max(64).optional(),
  description: z.string().trim().max(512).optional(),
  avatarUploadId: objectId.nullable().optional(),
  settings: z
    .object({ onlyAdminsCanSend: z.boolean(), onlyAdminsCanEditInfo: z.boolean(), onlyAdminsCanAdd: z.boolean() })
    .partial()
    .optional(),
});
export const groupMembersSchema = z.object({ userIds: z.array(objectId).min(1).max(100) });
export const groupRoleSchema = z.object({ role: z.enum(["admin", "member"]) });

/* ------------------------------- Status ----------------------------- */
export const statusCreateSchema = z
  .object({
    type: z.enum(["text", "image", "video"]),
    text: z.string().trim().max(700).optional(),
    background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    caption: z.string().trim().max(700).optional(),
    uploadId: objectId.optional(),
    audience: z.enum(["contacts", "everyone"]).default("contacts"),
  })
  .refine((d) => (d.type === "text" ? !!d.text : !!d.uploadId), { message: "Status is empty" });

/* ------------------------------- Reports ---------------------------- */
export const reportSchema = z
  .object({
    targetUserId: objectId.optional(),
    messageId: objectId.optional(),
    groupId: objectId.optional(),
    reason: z.enum(["spam", "harassment", "hate", "violence", "nudity", "scam", "impersonation", "other"]),
    details: z.string().trim().max(1000).optional(),
  })
  .refine((d) => d.targetUserId || d.messageId || d.groupId, { message: "Nothing to report" });

/* ------------------------------- Admin ------------------------------ */
export const adminLoginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(3, "Required").max(120),
  password: z.string().min(1, "Required").max(128),
});
/** Admin passwords: any value is accepted (no complexity rules), just not empty. */
export const adminPasswordSchema = z.string().min(1, "Password is required").max(128);
export const adminCreateSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.]{3,32}$/, "3–32 chars: letters, numbers, underscore or dot"),
  email: optional(z.string().trim().toLowerCase().email("Invalid email")),
  password: adminPasswordSchema,
  role: z.enum(["admin", "moderator"]),
});
export const adminResetPasswordSchema = z.object({ password: adminPasswordSchema });
export const adminChangeOwnPasswordSchema = z.object({ currentPassword: z.string().min(1), newPassword: adminPasswordSchema });
/** Admin creates an app user (there is no public sign-up). */
export const adminCreateUserSchema = z.object({
  fullName: z.string().trim().min(1, "Full name is required").max(60),
  username: usernameSchema,
  password: passwordSchema,
  phone: optional(phoneSchema),
});
export const adminUserPasswordSchema = z.object({ password: passwordSchema });
export const adminAccountUpdateSchema = z.object({ active: z.boolean().optional(), role: z.enum(["admin", "moderator"]).optional() });
export const adminUserStatusSchema = z.object({
  status: z.enum(["active", "suspended"]).optional(),
  reason: z.string().trim().max(300).optional(),
  verifiedBadge: z.boolean().optional(),
  phoneVerified: z.boolean().optional(),
});
export const adminReportUpdateSchema = z.object({
  status: z.enum(["open", "reviewing", "resolved", "dismissed"]),
  action: z.enum(["none", "warn", "delete_message", "suspend_user", "remove_group"]).default("none"),
  note: z.string().trim().max(500).optional(),
});
