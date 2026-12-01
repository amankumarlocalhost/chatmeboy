const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Chat-list timestamp: time today, "Yesterday", weekday this week, else date. */
export function formatListDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return formatTime(iso);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Yesterday";
  if (now - d < 6 * 86400_000) return d.toLocaleDateString([], { weekday: "long" });
  return d.toLocaleDateString();
}

export function formatDayDivider(iso) {
  const d = new Date(iso);
  const now = new Date();
  if (sameDay(d, now)) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return "Yesterday";
  return d.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined });
}

export function formatLastSeen(user) {
  if (!user) return "";
  if (user.isOnline) return "online";
  if (!user.lastSeen) return "";
  const d = new Date(user.lastSeen);
  const now = new Date();
  if (sameDay(d, now)) return `last seen today at ${formatTime(user.lastSeen)}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, y)) return `last seen yesterday at ${formatTime(user.lastSeen)}`;
  return `last seen ${d.toLocaleDateString()} at ${formatTime(user.lastSeen)}`;
}

export function formatBytes(n) {
  if (!n && n !== 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(1)} MB`;
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

export function initials(name = "") {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

/** Short preview text for chat lists / notifications. */
export function messagePreview(m, users = {}) {
  if (!m) return "";
  if (m.deletedForEveryone) return "This message was deleted";
  if (m.type === "system") return systemText(m, users);
  const label = { image: "📷 Photo", video: "🎥 Video", audio: "🎵 Audio", voice: "🎤 Voice message", document: `📄 ${m.media?.name || "Document"}` }[m.type];
  if (label) return m.text ? `${label.split(" ")[0]} ${m.text}` : label;
  return m.text;
}

export function systemText(m, users = {}) {
  const name = (id) => users[id]?.fullName || "Someone";
  const s = m.system || {};
  const targets = (s.targetIds || []).map(name).join(", ");
  switch (s.action) {
    case "group_created":
      return `${name(s.actorId)} created group "${s.meta}"`;
    case "members_added":
      return `${name(s.actorId)} added ${targets}`;
    case "member_removed":
      return `${name(s.actorId)} removed ${targets}`;
    case "member_left":
      return `${name(s.actorId)} left`;
    case "admin_promoted":
      return `${name(s.actorId)} made ${targets} an admin`;
    case "admin_demoted":
      return `${name(s.actorId)} dismissed ${targets} as admin`;
    case "group_renamed":
      return `${name(s.actorId)} changed the group name to "${s.meta}"`;
    case "group_description":
      return `${name(s.actorId)} changed the group description`;
    case "group_photo":
      return `${name(s.actorId)} changed the group photo`;
    case "group_settings":
      return `${name(s.actorId)} changed the group settings`;
    default:
      return "Group updated";
  }
}

let counter = 0;
/** Client id for idempotent sends. */
export function newClientId() {
  counter = (counter + 1) % 1e6;
  const rand = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Math.random().toString(36).slice(2);
  return `c${Date.now().toString(36)}${counter.toString(36)}${rand.slice(0, 12)}`;
}

export const WALLPAPERS = {
  default:
    "bg-[#efeae2] bg-[radial-gradient(rgba(0,0,0,0.045)_1px,transparent_1px)] [background-size:18px_18px] dark:bg-[#0b141a] dark:bg-[radial-gradient(rgba(255,255,255,0.035)_1px,transparent_1px)]",
  plain: "bg-[#efeae2] dark:bg-[#0b141a]",
  mint: "bg-[#dcf2ea] dark:bg-[#0f2a24]",
  sky: "bg-[#dbeaf7] dark:bg-[#0f1f2e]",
  sand: "bg-[#f3e9d7] dark:bg-[#2a2419]",
  night: "bg-[#1c2733] dark:bg-[#05090c]",
  rose: "bg-[#f6e1e4] dark:bg-[#2b1a1d]",
};
