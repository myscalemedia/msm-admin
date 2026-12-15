// Shared reads for the overview and analytics pages (signed-in client, so Row Level Security applies).
import "server-only";
import { dayKey, TZ } from "./format";

export const count = async (q) => { const { count: n, error } = await q; if (error) throw new Error(error.message); return n || 0; };

// Inbound messages per day for the last `days` days (agency time zone), oldest first.
export async function messagesPerDay(sb, days = 30) {
  const since = new Date(Date.now() - days * 86400000);
  const { data, error } = await sb.from("messages").select("sent_at, channel").eq("direction", "in").gte("sent_at", since.toISOString()).order("sent_at").limit(20000);
  if (error) throw new Error(error.message);
  const buckets = new Map();
  for (let i = days - 1; i >= 0; i--) buckets.set(dayKey(Date.now() - i * 86400000), 0);
  const byChannel = { gmail: 0, instagram: 0, facebook: 0, website: 0 };
  for (const r of data || []) {
    const k = dayKey(r.sent_at);
    if (buckets.has(k)) buckets.set(k, buckets.get(k) + 1);
    byChannel[r.channel] = (byChannel[r.channel] || 0) + 1;
  }
  const label = (k) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${k}T12:00:00Z`));
  const long = (k) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${k}T12:00:00Z`));
  return { series: [...buckets].map(([k, v]) => ({ label: label(k), title: long(k), value: v })), byChannel };
}

export { TZ };
