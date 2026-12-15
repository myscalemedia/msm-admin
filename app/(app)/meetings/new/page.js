import Link from "next/link";
import Icon from "@/components/Icon";
import { MeetingForm } from "@/components/meetings";
import { requireAdmin } from "@/lib/auth";
import { toLocalParts, TZ } from "@/lib/format";

export const metadata = { title: "New meeting" };

export default async function NewMeeting({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const { data: clients } = await sb.from("clients").select("id, name, email").order("name").limit(1000);
  const m = {};
  if (typeof sp.inquiry === "string" && /^[0-9a-f-]{36}$/i.test(sp.inquiry)) {
    const { data: i } = await sb.from("website_inquiries").select("id, name, email, client_id, meeting_at, meeting_timezone, meeting_platform, message").eq("id", sp.inquiry).maybeSingle();
    if (i) Object.assign(m, { inquiry_id: i.id, attendee_name: i.name, attendee_email: i.email, client_id: i.client_id, starts_at: i.meeting_at, timezone: i.meeting_timezone, title: `Call with ${i.name}`, notes: i.message || "", platform: /zoom/i.test(i.meeting_platform || "") ? "zoom" : /whatsapp/i.test(i.meeting_platform || "") ? "whatsapp" : "google_meet" });
  }
  if (typeof sp.client === "string" && /^[0-9a-f-]{36}$/i.test(sp.client)) {
    const { data: c } = await sb.from("clients").select("id, name, email").eq("id", sp.client).maybeSingle();
    if (c) Object.assign(m, { client_id: c.id, attendee_name: c.name, attendee_email: c.email, title: `Call with ${c.name}` });
  }
  return (
    <main className="page" style={{ maxWidth: 860 }}>
      <Link href="/meetings" className="btn btn--ghost btn--sm" style={{ marginBottom: 12 }}><Icon name="back" />Meetings</Link>
      <section className="panel"><div className="panel__head"><h2>New meeting</h2></div><div className="panel__body">
        <MeetingForm m={m} local={toLocalParts(m.starts_at)} clients={clients || []} tz={TZ} />
      </div></section>
    </main>
  );
}
