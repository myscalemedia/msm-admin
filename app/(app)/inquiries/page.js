// Website inquiries: every form sent from myscalemedia.com (quote, call request, plan onboarding, meeting booking,
// contact), with its status. ?status= filters, ?id= opens one.
import { Fragment } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import InquiryStatus from "@/components/InquiryStatus";
import { requireAdmin } from "@/lib/auth";
import { FORMS, INQUIRY_STATUS, dateTime, ago } from "@/lib/format";

export const metadata = { title: "Website Inquiries" };

const pillFor = (s) => ({ new: "pill--accent", in_progress: "pill--warn", replied: "pill--good", closed: "", spam: "pill--bad" })[s] || "";
const LABELS = { services: "Services", budget: "Budget", timeline: "Timeline", requested_time: "Requested time", pakistan_time: "Pakistan time", meeting_date: "Date", meeting_time: "Time", plan_id: "Plan id" };

export default async function InquiriesPage({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const status = INQUIRY_STATUS[sp.status] ? sp.status : "";
  let q = sb.from("website_inquiries").select("id, ref, form, name, email, service, plan, status, received_at").order("received_at", { ascending: false }).limit(300);
  if (status) q = q.eq("status", status);
  const [{ data: rows, error }, counts] = await Promise.all([q, sb.from("website_inquiries").select("status").limit(5000)]);
  const n = {};
  for (const r of counts.data || []) n[r.status] = (n[r.status] || 0) + 1;
  const openId = typeof sp.id === "string" && /^[0-9a-f-]{36}$/i.test(sp.id) ? sp.id : null;
  const { data: open } = openId ? await sb.from("website_inquiries").select("*, meetings(id, starts_at, status)").eq("id", openId).maybeSingle() : { data: null };
  const link = (extra) => { const p = new URLSearchParams({ ...(status ? { status } : {}), ...extra }); const s = p.toString(); return s ? `/inquiries?${s}` : "/inquiries"; };

  return (
    <main className="page">
      <div className="toolbar">
        <nav className="tabs" aria-label="Status">
          <Link className="tab" href="/inquiries" aria-current={!status ? "page" : undefined}>All</Link>
          {Object.entries(INQUIRY_STATUS).map(([k, l]) => (
            <Link key={k} className="tab" href={`/inquiries?status=${k}`} aria-current={status === k ? "page" : undefined}>{l}{n[k] ? <span className={k === "new" ? "tab__n" : "mute"}>{n[k]}</span> : null}</Link>
          ))}
        </nav>
      </div>
      <div className="split">
        <section className="panel">
          {error ? <div className="empty"><b>Could not load inquiries</b>{error.message}</div> : (rows || []).length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Reference</th><th>From</th><th className="hide-md">Form</th><th className="hide-sm">Service or plan</th><th>Received</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} aria-current={r.id === openId ? "true" : undefined}>
                      <td className="nowrap"><Link className="rowlink mono" href={link({ id: r.id })}>{r.ref}</Link></td>
                      <td style={{ maxWidth: 230 }}><Link href={link({ id: r.id })} style={{ display: "grid", minWidth: 0 }}><b className="truncate" style={{ fontWeight: 600 }}>{r.name}</b><span className="mute truncate" style={{ fontSize: 13 }}>{r.email}</span></Link></td>
                      <td className="hide-md nowrap">{FORMS[r.form] || r.form}</td>
                      <td className="hide-sm">{r.plan || r.service || <span className="mute">Not given</span>}</td>
                      <td className="nowrap" title={dateTime(r.received_at)}>{ago(r.received_at)}</td>
                      <td className="nowrap"><span className={`pill ${pillFor(r.status)}`}>{INQUIRY_STATUS[r.status]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty"><b>{status ? `No ${INQUIRY_STATUS[status].toLowerCase()} inquiries` : "No website inquiries yet"}</b>
              {status ? "" : "Forms sent from myscalemedia.com land here automatically once the website is connected (Integrations, Website forms)."}</div>
          )}
        </section>

        <aside className="panel detail" aria-label="Inquiry">
          {open ? (
            <div className="panel__body" style={{ paddingTop: 18 }}>
              <div className="row" style={{ alignItems: "flex-start" }}>
                <div className="grow"><span className="mono mute">{open.ref}</span><h2 style={{ fontSize: 19, marginTop: 2 }}>{open.name}</h2><p className="mute" style={{ fontSize: 13.5 }}>{FORMS[open.form] || open.form} · {dateTime(open.received_at)}</p></div>
                <Link href={link({})} className="icon-btn" aria-label="Close"><Icon name="x" /></Link>
              </div>
              <div className="row" style={{ margin: "14px 0", flexWrap: "wrap" }}>
                <InquiryStatus id={open.id} value={open.status} />
                {open.conversation_id ? <Link className="btn btn--sm btn--primary" href={`/inbox/website?c=${open.conversation_id}`}><Icon name="send" />Reply by email</Link> : null}
                <Link className="btn btn--sm" href={`/meetings/new?inquiry=${open.id}`}><Icon name="calendar" />Plan a meeting</Link>
                {open.client_id ? <Link className="btn btn--sm btn--ghost" href={`/clients/${open.client_id}`}><Icon name="user" />Client</Link> : null}
              </div>
              <dl className="kv">
                <dt>Email</dt><dd><a className="link" href={`mailto:${open.email}`}>{open.email}</a></dd>
                {open.phone ? <><dt>Phone / WhatsApp</dt><dd>{open.phone}</dd></> : null}
                {open.company ? <><dt>Company</dt><dd>{open.company}</dd></> : null}
                {open.website ? <><dt>Website</dt><dd><a className="link" href={open.website} target="_blank" rel="noreferrer">{open.website}</a></dd></> : null}
                {open.instagram ? <><dt>Instagram</dt><dd>{open.instagram}</dd></> : null}
                {open.service ? <><dt>Service</dt><dd>{open.service}</dd></> : null}
                {open.plan ? <><dt>Plan</dt><dd>{open.plan}{open.plan_price ? ` (${open.plan_price})` : ""}</dd></> : null}
                {open.meeting_at ? <><dt>Meeting time</dt><dd>{dateTime(open.meeting_at)}{open.meeting_platform ? ` · ${open.meeting_platform}` : ""}</dd></> : null}
                {Object.entries(open.details || {}).filter(([, v]) => v).map(([k, v]) => <Fragment key={k}><dt>{LABELS[k] || k}</dt><dd>{String(v)}</dd></Fragment>)}
              </dl>
              {open.message ? <><hr className="divider" /><h3 className="section-title" style={{ fontSize: 14 }}>Message</h3><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{open.message}</p></> : null}
              {(open.meetings || []).length ? <><hr className="divider" /><h3 className="section-title" style={{ fontSize: 14 }}>Meetings</h3>
                {open.meetings.map((m) => <Link key={m.id} href={`/meetings/${m.id}`} className="list__item"><Icon name="calendar" size={16} /><span className="grow">{m.starts_at ? dateTime(m.starts_at) : "Time to be agreed"}</span><span className="pill">{m.status}</span></Link>)}</> : null}
            </div>
          ) : (
            <div className="empty"><b>Pick an inquiry</b>Its details, the visitor's message and quick actions show here.</div>
          )}
        </aside>
      </div>
    </main>
  );
}
