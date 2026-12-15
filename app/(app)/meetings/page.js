// Meetings & Calendar. List (requests, upcoming, past, cancelled) or a month calendar (?view=calendar&m=2026-12).
import Link from "next/link";
import Icon from "@/components/Icon";
import { requireAdmin } from "@/lib/auth";
import { MEETING_STATUS, PLATFORMS, dateTime, dayKey, fromLocal, timeOnly, TZ } from "@/lib/format";

export const metadata = { title: "Meetings & Calendar" };
const pill = (s) => ({ pending: "pill--warn", confirmed: "pill--accent", completed: "pill--good", cancelled: "" })[s];
const TABS = [["upcoming", "Upcoming"], ["requests", "Requests"], ["past", "Past"], ["cancelled", "Cancelled"]];

function Calendar({ month, meetings }) {
  const [y, mo] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, mo - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells = Math.ceil((lead + days) / 7) * 7;
  const today = dayKey(Date.now());
  const byDay = {};
  for (const m of meetings) (byDay[dayKey(m.starts_at)] ||= []).push(m);
  return (
    <div className="cal" role="grid" aria-label="Month calendar">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="cal__dow" role="columnheader">{d}</div>)}
      {Array.from({ length: cells }, (_, i) => {
        const d = new Date(Date.UTC(y, mo - 1, 1 + i - lead));
        const key = d.toISOString().slice(0, 10), out = d.getUTCMonth() !== mo - 1;
        return (
          <div key={key} role="gridcell" className={`cal__day${out ? " is-out" : ""}${key === today ? " is-today" : ""}`}>
            <span className="cal__n">{d.getUTCDate()}</span>
            {(byDay[key] || []).map((m) => (
              <Link key={m.id} href={`/meetings/${m.id}`} className={`cal__ev cal__ev--${m.status}`} title={`${timeOnly(m.starts_at)} ${m.attendee_name || m.title} · ${MEETING_STATUS[m.status]}`}>
                {timeOnly(m.starts_at)} {m.attendee_name || m.title}
              </Link>
            ))}
          </div>
        );
      })}
    </div>
  );
}

export default async function MeetingsPage({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const view = sp.view === "calendar" ? "calendar" : "list";
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab : "upcoming";
  const nowIso = new Date().toISOString();
  const cols = "id, title, attendee_name, attendee_email, starts_at, duration_min, platform, status, join_url";
  let rows = [], month = "", error = null;
  if (view === "calendar") {
    month = /^\d{4}-\d{2}$/.test(sp.m || "") ? sp.m : dayKey(Date.now()).slice(0, 7);
    const [y, mo] = month.split("-").map(Number);
    const from = fromLocal(`${month}-01`, "00:00", TZ), to = fromLocal(new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 10), "00:00", TZ);
    const r = await sb.from("meetings").select(cols).gte("starts_at", new Date(from.getTime() - 7 * 86400000).toISOString()).lt("starts_at", new Date(to.getTime() + 7 * 86400000).toISOString()).order("starts_at");
    rows = r.data || []; error = r.error;
  } else {
    let q = sb.from("meetings").select(cols).limit(300);
    if (tab === "requests") q = q.eq("status", "pending").order("starts_at", { ascending: true, nullsFirst: false });
    else if (tab === "upcoming") q = q.eq("status", "confirmed").gte("starts_at", nowIso).order("starts_at");
    else if (tab === "past") q = q.or(`status.eq.completed,and(status.eq.confirmed,starts_at.lt."${nowIso}")`).order("starts_at", { ascending: false });
    else q = q.eq("status", "cancelled").order("starts_at", { ascending: false });
    const r = await q;
    rows = r.data || []; error = r.error;
  }
  const { count: pendingCount } = await sb.from("meetings").select("id", { count: "exact", head: true }).eq("status", "pending");
  const shift = (n) => { const [y, mo] = month.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const monthLabel = month ? new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T00:00:00Z`)) : "";

  return (
    <main className="page">
      <div className="toolbar">
        <nav className="tabs" aria-label="View">
          <Link className="tab" href="/meetings" aria-current={view === "list" ? "page" : undefined}><Icon name="menu" size={15} />List</Link>
          <Link className="tab" href="/meetings?view=calendar" aria-current={view === "calendar" ? "page" : undefined}><Icon name="calendar" size={15} />Calendar</Link>
        </nav>
        {view === "list" ? (
          <nav className="tabs" aria-label="Which meetings">
            {TABS.map(([k, l]) => <Link key={k} className="tab" href={`/meetings?tab=${k}`} aria-current={tab === k ? "page" : undefined}>{l}{k === "requests" && pendingCount ? <span className="tab__n">{pendingCount}</span> : null}</Link>)}
          </nav>
        ) : (
          <div className="row">
            <Link className="icon-btn" href={`/meetings?view=calendar&m=${shift(-1)}`} aria-label="Previous month"><Icon name="chevLeft" /></Link>
            <b style={{ fontFamily: "var(--display)", minWidth: 140, textAlign: "center" }}>{monthLabel}</b>
            <Link className="icon-btn" href={`/meetings?view=calendar&m=${shift(1)}`} aria-label="Next month"><Icon name="chevRight" /></Link>
          </div>
        )}
        <div className="grow" />
        <Link href="/meetings/new" className="btn btn--primary"><Icon name="plus" />New meeting</Link>
      </div>
      {error ? <div className="alert alert--bad"><Icon name="alert" />{error.message}</div> : null}
      {view === "calendar" ? <Calendar month={month} meetings={rows.filter((m) => m.starts_at)} /> : (
        <section className="panel">
          {rows.length ? (
            <div className="table-wrap"><table className="table">
              <thead><tr><th>When</th><th>Who</th><th className="hide-sm">Where</th><th>Status</th><th className="hide-sm"></th></tr></thead>
              <tbody>{rows.map((m) => (
                <tr key={m.id}>
                  <td className="nowrap"><Link className="rowlink" href={`/meetings/${m.id}`}>{m.starts_at ? dateTime(m.starts_at) : "Time to agree"}</Link><div className="mute" style={{ fontSize: 12.5 }}>{m.duration_min} min</div></td>
                  <td><Link href={`/meetings/${m.id}`} style={{ display: "grid" }}><b style={{ fontWeight: 600 }}>{m.attendee_name || m.title}</b><span className="mute" style={{ fontSize: 13 }}>{m.attendee_email || m.title}</span></Link></td>
                  <td className="hide-sm">{PLATFORMS[m.platform]}</td>
                  <td><span className={`pill ${pill(m.status)}`}>{MEETING_STATUS[m.status]}</span></td>
                  <td className="hide-sm">{m.join_url && m.status === "confirmed" ? <a className="btn btn--sm" href={m.join_url} target="_blank" rel="noreferrer"><Icon name="video" />Join</a> : null}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : (
            <div className="empty"><b>{tab === "requests" ? "No meeting requests waiting" : tab === "upcoming" ? "No upcoming meetings" : tab === "past" ? "No past meetings" : "No cancelled meetings"}</b>
              {tab === "requests" ? "Bookings from the website's meeting page arrive here as requests." : tab === "upcoming" ? "Confirm a request, or create a meeting." : ""}</div>
          )}
        </section>
      )}
    </main>
  );
}
