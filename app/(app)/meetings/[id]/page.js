import Link from "next/link";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import { MeetingForm, MeetingActions, MeetingEmails } from "@/components/meetings";
import { requireAdmin } from "@/lib/auth";
import { MEETING_STATUS, PLATFORMS, dateTime, toLocalParts, ago, TZ } from "@/lib/format";

export const metadata = { title: "Meeting" };
const pill = (s) => ({ pending: "pill--warn", confirmed: "pill--accent", completed: "pill--good", cancelled: "" })[s];

export default async function MeetingPage({ params, searchParams }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { sb } = await requireAdmin();
  const [{ data: m }, { data: clients }] = await Promise.all([
    sb.from("meetings").select("*, clients(id, name), website_inquiries(id, ref)").eq("id", id).maybeSingle(),
    sb.from("clients").select("id, name, email").order("name").limit(1000),
  ]);
  if (!m) notFound();
  const first = (m.attendee_name || "").split(/\s+/)[0] || "there";
  const followup = `Hi ${first},\n\nThanks for your time today. As we discussed, here are the next steps:\n\n- \n\nIf anything is unclear, just reply to this email.\n\nBest,\nMy Scale Media`;
  return (
    <main className="page">
      <Link href="/meetings" className="btn btn--ghost btn--sm" style={{ marginBottom: 12 }}><Icon name="back" />Meetings</Link>
      {sp.saved ? <div className="alert alert--good" style={{ marginBottom: 14 }}><Icon name="checkCircle" />Meeting created.</div> : null}
      {sp.warn ? <div className="alert alert--warn" style={{ marginBottom: 14 }}><Icon name="alert" />{String(sp.warn).slice(0, 300)}</div> : null}
      <div className="split">
        <section className="panel">
          <div className="panel__head"><h2>Edit or reschedule</h2></div>
          <div className="panel__body"><MeetingForm m={m} local={toLocalParts(m.starts_at)} clients={clients || []} tz={TZ} /></div>
        </section>
        <aside className="stack detail" style={{ gap: 16 }}>
          <section className="panel"><div className="panel__body" style={{ paddingTop: 18 }}>
            <div className="row" style={{ alignItems: "flex-start" }}>
              <div className="grow"><h2 style={{ fontSize: 19 }}>{m.attendee_name || m.title}</h2><p className="mute" style={{ fontSize: 13.5 }}>{m.starts_at ? dateTime(m.starts_at) : "Time to be agreed"} · {m.duration_min} min · {PLATFORMS[m.platform]}</p></div>
              <span className={`pill ${pill(m.status)}`}>{MEETING_STATUS[m.status]}</span>
            </div>
            {m.timezone && m.starts_at && m.timezone !== TZ ? <p className="mute" style={{ fontSize: 13, marginTop: 6 }}>Client's time: {dateTime(m.starts_at, m.timezone)} ({m.timezone.replace(/_/g, " ")})</p> : null}
            {m.join_url ? <div className="row" style={{ marginTop: 12 }}><a className="btn btn--sm btn--primary" href={m.join_url} target="_blank" rel="noreferrer"><Icon name="video" />Join</a><span className="mono mute truncate" style={{ fontSize: 12 }}>{m.join_url}</span></div> : null}
            <div className="row" style={{ gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              {m.clients ? <Link className="btn btn--ghost btn--sm" href={`/clients/${m.clients.id}`}><Icon name="user" />{m.clients.name}</Link> : null}
              {m.website_inquiries ? <Link className="btn btn--ghost btn--sm" href={`/inquiries?id=${m.website_inquiries.id}`}><Icon name="form" />{m.website_inquiries.ref}</Link> : null}
            </div>
            <hr className="divider" />
            <MeetingActions id={m.id} status={m.status} />
          </div></section>
          <section className="panel"><div className="panel__head"><h2>Emails to the client</h2></div><div className="panel__body">
            <MeetingEmails id={m.id} hasEmail={Boolean(m.attendee_email)} confirmationSent={m.confirmation_sent_at ? ago(m.confirmation_sent_at).toLowerCase() : null} followupSent={m.followup_sent_at ? ago(m.followup_sent_at).toLowerCase() : null} defaultFollowup={followup} />
          </div></section>
        </aside>
      </div>
    </main>
  );
}
