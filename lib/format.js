// Dates, labels and small helpers shared by server and client code.
export const TZ = process.env.APP_TIMEZONE || "Asia/Karachi";

export const CHANNELS = {
  gmail: { label: "Email", path: "email" },
  instagram: { label: "Instagram", path: "instagram" },
  facebook: { label: "Facebook", path: "facebook" },
  website: { label: "Website", path: "website" },
};
export const channelFromPath = (p) => Object.keys(CHANNELS).find((k) => CHANNELS[k].path === p) || null;

export const MEETING_STATUS = { pending: "Pending", confirmed: "Confirmed", completed: "Completed", cancelled: "Cancelled" };
export const PLATFORMS = { google_meet: "Google Meet", zoom: "Zoom", whatsapp: "WhatsApp call", phone: "Phone", other: "Other" };
export const CLIENT_STATUS = { lead: "Lead", active: "Active", on_hold: "On hold", completed: "Completed", lost: "Lost" };
export const INQUIRY_STATUS = { new: "New", in_progress: "In progress", replied: "Replied", closed: "Closed", spam: "Spam" };
export const FORMS = { quote: "Quote request", book: "Call request", onboard: "Plan onboarding", meeting: "Meeting booking", contact: "Contact message" };

const fmt = (opts, tz = TZ) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, ...opts });

export function dateTime(v, tz = TZ) {
  if (!v) return "";
  return fmt({ weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, tz).format(new Date(v));
}
export function dateOnly(v, tz = TZ) {
  if (!v) return "";
  return fmt({ day: "numeric", month: "short", year: "numeric" }, tz).format(new Date(v));
}
export function timeOnly(v, tz = TZ) {
  if (!v) return "";
  return fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, tz).format(new Date(v));
}
// "4 min ago", "Yesterday", "12 Dec"
export function ago(v, now = Date.now()) {
  if (!v) return "";
  const t = new Date(v).getTime(), s = Math.round((now - t) / 1000);
  if (s < 45) return "Just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return "Yesterday";
  if (s < 604800) return fmt({ weekday: "long" }).format(new Date(t));
  return fmt({ day: "numeric", month: "short" }).format(new Date(t));
}
// The calendar day (YYYY-MM-DD) of a moment, in the agency time zone.
export function dayKey(v, tz = TZ) {
  const p = Object.fromEntries(fmt({ year: "numeric", month: "2-digit", day: "2-digit" }, tz).formatToParts(new Date(v)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
// Offset of a time zone from UTC at a moment, in minutes.
export function zoneOffsetMin(ms, tz = TZ) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - ms) / 60000;
}
// "2026-12-15" + "14:30" in a time zone -> a Date
export function fromLocal(date, time, tz = TZ) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}$/.test(time || "")) return null;
  const [y, m, d] = date.split("-").map(Number), [h, mi] = time.split(":").map(Number);
  if (h > 23 || mi > 59) return null;
  const wall = Date.UTC(y, m - 1, d, h, mi), chk = new Date(wall);
  if (chk.getUTCDate() !== d || chk.getUTCMonth() !== m - 1) return null;
  let ms = wall - zoneOffsetMin(wall, tz) * 60000;
  ms = wall - zoneOffsetMin(ms, tz) * 60000;
  return new Date(ms);
}
// a Date -> { date: "2026-12-15", time: "14:30" } in a time zone (for form fields)
export function toLocalParts(v, tz = TZ) {
  if (!v) return { date: "", time: "" };
  const p = Object.fromEntries(fmt({ year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, tz).formatToParts(new Date(v)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
export const initials = (name) => String(name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
export const clip = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
export const num = (n) => new Intl.NumberFormat("en-US").format(n || 0);
