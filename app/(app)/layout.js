// Every signed-in page. Checks on the server that the person is an admin, then loads the counts for the sidebar
// and the latest alerts for the bell.
import { cookies } from "next/headers";
import Shell from "@/components/Shell";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }) {
  const { sb, email, role } = await requireAdmin();
  const [unread, inquiries, meetings, alerts, unreadAlerts] = await Promise.all([
    sb.from("conversations").select("channel").gt("unread_count", 0).eq("archived", false).limit(2000),
    sb.from("website_inquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
    sb.from("meetings").select("id", { count: "exact", head: true }).eq("status", "pending"),
    sb.from("activity").select("id, kind, title, body, link, read_at, created_at").eq("alert", true).order("created_at", { ascending: false }).limit(8),
    sb.from("activity").select("id", { count: "exact", head: true }).eq("alert", true).is("read_at", null),
  ]);
  const byChannel = {};
  for (const r of unread.data || []) byChannel[r.channel] = (byChannel[r.channel] || 0) + 1;
  const counts = { all: (unread.data || []).length, gmail: byChannel.gmail || 0, instagram: byChannel.instagram || 0, facebook: byChannel.facebook || 0, inquiries: inquiries.count || 0, meetings: meetings.count || 0 };
  const collapsed = (await cookies()).get("msm_sb")?.value === "1";
  return (
    <Shell collapsed={collapsed} counts={counts} user={{ email, role }} alerts={alerts.data || []} unreadAlerts={unreadAlerts.count || 0} live={{ url: env.supabaseUrl, key: env.supabaseAnonKey }}>
      {children}
    </Shell>
  );
}
