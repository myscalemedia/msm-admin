// Overview: today's meetings as an edit timeline, the six numbers that need attention, incoming messages per day,
// and the latest activity. Every number is counted from the database.
import Link from "next/link";
import Icon, { activityIcon } from "@/components/Icon";
import { ColumnChart, BarList } from "@/components/Charts";
import { requireAdmin } from "@/lib/auth";
import { count, messagesPerDay } from "@/lib/queries";
import { ago, dayKey, fromLocal, timeOnly, dateTime, PLATFORMS, CHANNELS, num, TZ } from "@/lib/format";

export const metadata = { title: "Overview" };

function TodayTimeline({ meetings, next, now }) {
  const startOfDay = fromLocal(dayKey(now), "00:00").getTime();
  const hour = (t) => (new Date(t).getTime() - startOfDay) / 3600000;
  let from = 9, to = 22;
  for (const m of meetings) { from = Math.min(from, Math.floor(hour(m.starts_at))); to = Math.max(to, Math.ceil(hour(m.starts_at) + m.duration_min / 60)); }
  from = Math.max(0, from); to = Math.min(24, to);
  const span = to - from, pos = (h) => `${((h - from) / span) * 100}%`;
  const nowH = hour(now);
  return (
    <div className="tl-wrap"><div className="tl" role="group" aria-label="Today's meetings">
      <div className="tl__ruler">
        {Array.from({ length: span }, (_, i) => from + i).map((h) => (
          <div key={h}>
            <div className="tl__tick" style={{ left: pos(h) }}><span>{String(h).padStart(2, "0")}:00</span></div>
            <div className="tl__half" style={{ left: pos(h + 0.5) }} />
          </div>
        ))}
      </div>
      {meetings.map((m) => {
        const s = hour(m.starts_at), w = Math.max(m.duration_min / 60, 0.25);
        return (
          <Link key={m.id} href={`/meetings/${m.id}`} className={`tl__clip tl__clip--${m.status}`} style={{ left: pos(s), width: `calc(${(w / span) * 100}% - 3px)` }}
            title={`${timeOnly(m.starts_at)} ${m.title} (${PLATFORMS[m.platform]}, ${m.status})`}>
            <b>{m.attendee_name || m.title}</b>
            <span>{timeOnly(m.starts_at)} · {PLATFORMS[m.platform]}{m.status === "pending" ? " · request" : ""}</span>
          </Link>
        );
      })}
      {nowH >= from && nowH <= to ? <div className="tl__head" style={{ left: pos(nowH) }} aria-label={`Now, ${timeOnly(now)}`} /> : null}
      {!meetings.length ? (
        <p className="tl__empty">No meetings today.{next ? <> Next: <Link className="link" href={`/meetings/${next.id}`}>{next.attendee_name || next.title}, {dateTime(next.starts_at)}</Link></> : " Nothing booked ahead either."}</p>
      ) : null}
    </div></div>
  );
}

export default async function Overview({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const now = new Date();
  const dayStart = fromLocal(dayKey(now), "00:00"), dayEnd = new Date(dayStart.getTime() + 86400000);
  const [messages, newInquiries, unreadEmails, pending, upcoming, clients, today, nextUp, activity, perDay] = await Promise.all([
    count(sb.from("messages").select("id", { count: "exact", head: true })),
    count(sb.from("website_inquiries").select("id", { count: "exact", head: true }).eq("status", "new")),
    count(sb.from("messages").select("id", { count: "exact", head: true }).eq("channel", "gmail").eq("direction", "in").eq("is_read", false)),
    count(sb.from("meetings").select("id", { count: "exact", head: true }).eq("status", "pending")),
    count(sb.from("meetings").select("id", { count: "exact", head: true }).eq("status", "confirmed").gte("starts_at", now.toISOString())),
    count(sb.from("clients").select("id", { count: "exact", head: true })),
    sb.from("meetings").select("id, title, attendee_name, starts_at, duration_min, platform, status").gte("starts_at", dayStart.toISOString()).lt("starts_at", dayEnd.toISOString()).neq("status", "cancelled").order("starts_at"),
    sb.from("meetings").select("id, title, attendee_name, starts_at").gte("starts_at", dayEnd.toISOString()).in("status", ["confirmed", "pending"]).order("starts_at").limit(1).maybeSingle(),
    sb.from("activity").select("id, kind, title, body, link, created_at").order("created_at", { ascending: false }).limit(12),
    messagesPerDay(sb, 30),
  ]);
  const stats = [
    ["Total messages", messages, "/inbox", false],
    ["New inquiries", newInquiries, "/inquiries?status=new", newInquiries > 0],
    ["Unread emails", unreadEmails, "/inbox/email?filter=unread", unreadEmails > 0],
    ["Meeting requests", pending, "/meetings?tab=requests", pending > 0],
    ["Upcoming meetings", upcoming, "/meetings", false],
    ["Clients", clients, "/clients", false],
  ];
  const total30 = perDay.series.reduce((a, d) => a + d.value, 0);
  return (
    <main className="page stack" style={{ gap: 18 }}>
      {sp.password === "changed" ? <div className="alert alert--good"><Icon name="checkCircle" />Your new password is saved.</div> : null}
      <section className="ledger" aria-label="At a glance">
        {stats.map(([label, n, href, hot]) => (
          <Link key={label} href={href} className={hot ? "is-hot" : undefined}>
            <b>{num(n)}</b>
            <span>{hot ? <i className="dot" aria-hidden="true" /> : null}{label}</span>
          </Link>
        ))}
      </section>

      <section className="panel timeline" aria-labelledby="today-h">
        <div className="timeline__head">
          <h2 id="today-h">Today</h2>
          <span className="mute" style={{ fontSize: 13 }}>{new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: TZ }).format(now)} · times in {TZ.replace(/_/g, " ").split("/").pop()} time</span>
          <div className="grow" />
          <Link href="/meetings/new" className="btn btn--sm"><Icon name="plus" />New meeting</Link>
        </div>
        <TodayTimeline meetings={today.data || []} next={nextUp.data} now={now} />
      </section>

      <div className="grid-2">
        <section className="panel">
          <div className="panel__head"><div><h2>Incoming messages, last 30 days</h2><p>{num(total30)} across email, Instagram, Facebook and the website</p></div></div>
          <div className="panel__body"><ColumnChart data={perDay.series} label="Incoming messages per day, last 30 days" unit="messages" /></div>
          <div className="panel__body" style={{ paddingTop: 0 }}>
            <hr className="divider" style={{ marginTop: 0 }} />
            <h3 className="section-title" style={{ fontSize: 14 }}>By channel, last 30 days</h3>
            <BarList rows={Object.entries(CHANNELS).map(([k, c]) => ({ label: c.label, value: perDay.byChannel[k] || 0 }))} empty="No messages in the last 30 days yet. Connect your channels on the Integrations page." />
          </div>
        </section>
        <section className="panel">
          <div className="panel__head"><h2>Recent activity</h2><div className="grow" /><Link href="/notifications" className="btn btn--ghost btn--sm">All</Link></div>
          <div className="panel__body">
            {(activity.data || []).length ? (
              <div className="list">
                {activity.data.map((a) => (
                  <Link key={a.id} href={a.link || "/notifications"} className="list__item">
                    <span className="note__icon"><Icon name={activityIcon(a.kind)} /></span>
                    <span className="grow"><b style={{ fontWeight: 600, fontSize: 14 }}>{a.title}</b>{a.body ? <p className="mute truncate" style={{ fontSize: 13 }}>{a.body}</p> : null}</span>
                    <time dateTime={a.created_at}>{ago(a.created_at)}</time>
                  </Link>
                ))}
              </div>
            ) : <div className="empty"><b>Nothing has happened yet</b>New emails, direct messages, website inquiries and meeting requests will appear here as they arrive.</div>}
          </div>
        </section>
      </div>
    </main>
  );
}
