// Analytics from the dashboard's own records: what came in, how fast it was answered, where clients come from.
import { ColumnChart, BarList } from "@/components/Charts";
import { requireAdmin } from "@/lib/auth";
import { messagesPerDay } from "@/lib/queries";
import { CHANNELS, CLIENT_STATUS, MEETING_STATUS, FORMS, dayKey, num } from "@/lib/format";

export const metadata = { title: "Analytics" };
const SOURCES = { website: "Website", gmail: "Email", instagram: "Instagram", facebook: "Facebook", manual: "Added by hand" };

function weekStart(v) { const d = new Date(`${dayKey(v)}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); }
const short = (k) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${k}T12:00:00Z`));
const tally = (rows, key) => rows.reduce((a, r) => ((a[r[key]] = (a[r[key]] || 0) + 1), a), {});
function hours(h) { if (h == null) return "No replies yet"; if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`; if (h < 48) return `${h.toFixed(1)} h`; return `${Math.round(h / 24)} days`; }

export default async function Analytics() {
  const { sb } = await requireAdmin();
  const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const [perDay, inq, msgs, meetings, clients] = await Promise.all([
    messagesPerDay(sb, 30),
    sb.from("website_inquiries").select("received_at, form").gte("received_at", new Date(Date.now() - 84 * 86400000).toISOString()).limit(10000),
    sb.from("messages").select("conversation_id, direction, sent_at, channel").gte("sent_at", since90).order("sent_at").limit(30000),
    sb.from("meetings").select("status").limit(10000),
    sb.from("clients").select("status, source, created_at").limit(20000),
  ]);
  // website inquiries per week, 12 weeks
  const weeks = new Map();
  for (let i = 11; i >= 0; i--) weeks.set(weekStart(Date.now() - i * 7 * 86400000), 0);
  for (const r of inq.data || []) { const k = weekStart(r.received_at); if (weeks.has(k)) weeks.set(k, weeks.get(k) + 1); }
  const weekly = [...weeks].map(([k, v]) => ({ label: short(k), title: `Week of ${short(k)}`, value: v }));
  // first reply time per conversation (last 90 days)
  const firstIn = new Map(), replyH = [], byChReply = {};
  for (const m of msgs.data || []) {
    if (m.direction === "in" && !firstIn.has(m.conversation_id)) firstIn.set(m.conversation_id, m);
    else if (m.direction === "out" && firstIn.has(m.conversation_id) && firstIn.get(m.conversation_id) !== "done") {
      const h = (new Date(m.sent_at) - new Date(firstIn.get(m.conversation_id).sent_at)) / 3600000;
      if (h >= 0) { replyH.push(h); (byChReply[m.channel] ||= []).push(h); }
      firstIn.set(m.conversation_id, "done");
    }
  }
  const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), i = Math.floor(s.length / 2); return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
  const waiting = [...firstIn.values()].filter((v) => v !== "done").length;
  // new clients per month, 6 months
  const months = new Map();
  for (let i = 5; i >= 0; i--) { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); months.set(d.toISOString().slice(0, 7), 0); }
  for (const c of clients.data || []) { const k = dayKey(c.created_at).slice(0, 7); if (months.has(k)) months.set(k, months.get(k) + 1); }
  const monthly = [...months].map(([k, v]) => ({ label: new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" }).format(new Date(`${k}-15T00:00:00Z`)), title: new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${k}-15T00:00:00Z`)), value: v }));
  const inqForms = tally(inq.data || [], "form"), mStatus = tally(meetings.data || [], "status"), cStatus = tally(clients.data || [], "status"), cSource = tally(clients.data || [], "source");
  const totalInq = weekly.reduce((a, d) => a + d.value, 0);

  return (
    <main className="page stack" style={{ gap: 18 }}>
      <div className="grid-2">
        <section className="panel">
          <div className="panel__head"><div><h2>Incoming messages per day</h2><p>Last 30 days, every channel</p></div></div>
          <div className="panel__body"><ColumnChart data={perDay.series} label="Incoming messages per day, last 30 days" unit="messages" /></div>
        </section>
        <section className="panel">
          <div className="panel__head"><div><h2>How fast we reply</h2><p>Time from a new conversation's first message to our first reply, last 90 days</p></div></div>
          <div className="panel__body stack">
            <div className="stat-big"><b>{hours(median(replyH))}</b><span className="mute">median first reply{replyH.length ? `, ${num(replyH.length)} conversation${replyH.length === 1 ? "" : "s"}` : ""}</span></div>
            <BarList rows={Object.entries(CHANNELS).filter(([k]) => byChReply[k]).map(([k, c]) => ({ label: c.label, value: Math.round(median(byChReply[k]) * 10) / 10 }))} empty="Reply times per channel show once conversations have replies." />
            <p className="mute" style={{ fontSize: 12.5 }}>Bars show the median hours to the first reply, per channel. {waiting ? `${num(waiting)} conversation${waiting === 1 ? "" : "s"} from the last 90 days have no reply yet.` : ""}</p>
          </div>
        </section>
      </div>
      <div className="grid-2">
        <section className="panel">
          <div className="panel__head"><div><h2>Website inquiries per week</h2><p>{num(totalInq)} in the last 12 weeks</p></div></div>
          <div className="panel__body"><ColumnChart data={weekly} label="Website inquiries per week, last 12 weeks" unit="inquiries" height={180} /></div>
          <div className="panel__body" style={{ paddingTop: 0 }}><h3 className="section-title" style={{ fontSize: 14 }}>By form, last 12 weeks</h3>
            <BarList rows={Object.entries(FORMS).map(([k, l]) => ({ label: l, value: inqForms[k] || 0 }))} empty="No website inquiries in the last 12 weeks." /></div>
        </section>
        <section className="panel">
          <div className="panel__head"><div><h2>New clients per month</h2><p>Last 6 months</p></div></div>
          <div className="panel__body"><ColumnChart data={monthly} label="New clients per month, last 6 months" unit="clients" height={180} /></div>
          <div className="panel__body" style={{ paddingTop: 0 }}><h3 className="section-title" style={{ fontSize: 14 }}>Where clients come from</h3>
            <BarList rows={Object.entries(SOURCES).map(([k, l]) => ({ label: l, value: cSource[k] || 0 }))} empty="No clients yet." /></div>
        </section>
      </div>
      <div className="grid-2" style={{ gridTemplateColumns: "1fr 1fr" }}>
        <section className="panel"><div className="panel__head"><h2>Clients by status</h2></div><div className="panel__body"><BarList rows={Object.entries(CLIENT_STATUS).map(([k, l]) => ({ label: l, value: cStatus[k] || 0 }))} empty="No clients yet." /></div></section>
        <section className="panel"><div className="panel__head"><h2>Meetings by status</h2></div><div className="panel__body"><BarList rows={Object.entries(MEETING_STATUS).map(([k, l]) => ({ label: l, value: mStatus[k] || 0 }))} empty="No meetings yet." /></div></section>
      </div>
    </main>
  );
}
