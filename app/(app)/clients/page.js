// Clients / CRM: search, filter by status and source, sort.
import Link from "next/link";
import Icon from "@/components/Icon";
import { requireAdmin } from "@/lib/auth";
import { CLIENT_STATUS, ago, dateOnly, initials } from "@/lib/format";

export const metadata = { title: "Clients" };
const SORTS = { recent: ["last_contact_at", false, "Last contact"], newest: ["created_at", false, "Newest"], name: ["name", true, "Name A to Z"] };
const SOURCES = { website: "Website", gmail: "Email", instagram: "Instagram", facebook: "Facebook", manual: "Added by hand" };
const pill = (s) => ({ lead: "pill--accent", active: "pill--good", on_hold: "pill--warn", completed: "", lost: "pill--bad" })[s];
const clean = (s) => String(s || "").replace(/[%,()*"\\:]/g, " ").trim().slice(0, 80);

export default async function ClientsPage({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const q = clean(sp.q), status = CLIENT_STATUS[sp.status] ? sp.status : "", source = SOURCES[sp.source] ? sp.source : "", sort = SORTS[sp.sort] ? sp.sort : "recent";
  const [col, asc] = SORTS[sort];
  let query = sb.from("clients").select("id, name, email, phone, company, status, source, service, last_contact_at, created_at").order(col, { ascending: asc, nullsFirst: false }).limit(500);
  if (q) query = query.or(`name.ilike.%${q}%,email.ilike.%${q}%,company.ilike.%${q}%,phone.ilike.%${q}%,instagram.ilike.%${q}%`);
  if (status) query = query.eq("status", status);
  if (source) query = query.eq("source", source);
  const { data: rows, error } = await query;
  return (
    <main className="page">
      <form className="toolbar" action="/clients">
        <div className="search" style={{ flex: "1 1 260px", maxWidth: 380 }}><Icon name="search" /><input className="input" type="search" name="q" defaultValue={q} placeholder="Search name, email, company, phone" aria-label="Search clients" /></div>
        <select className="select" name="status" defaultValue={status} aria-label="Status" style={{ width: "auto" }}><option value="">Any status</option>{Object.entries(CLIENT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="select" name="source" defaultValue={source} aria-label="Came from" style={{ width: "auto" }}><option value="">Any source</option>{Object.entries(SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select className="select" name="sort" defaultValue={sort} aria-label="Sort" style={{ width: "auto" }}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>Sort: {v[2]}</option>)}</select>
        <button className="btn" type="submit">Apply</button>
        <div className="grow" />
        <Link href="/clients/new" className="btn btn--primary"><Icon name="plus" />Add client</Link>
      </form>
      <section className="panel">
        {error ? <div className="empty"><b>Could not load clients</b>{error.message}</div> : (rows || []).length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Client</th><th className="hide-sm">Company</th><th>Status</th><th className="hide-sm">Came from</th><th className="hide-sm">Last contact</th></tr></thead>
            <tbody>{rows.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/clients/${c.id}`} className="row" style={{ gap: 10 }}><span className="avatar">{initials(c.name)}</span><span style={{ display: "grid", minWidth: 0 }}><b className="rowlink truncate">{c.name}</b><span className="mute truncate" style={{ fontSize: 13 }}>{c.email || c.phone || ""}</span></span></Link></td>
                <td className="hide-sm">{c.company || <span className="mute">None</span>}</td>
                <td><span className={`pill ${pill(c.status)}`}>{CLIENT_STATUS[c.status]}</span></td>
                <td className="hide-sm">{SOURCES[c.source]}</td>
                <td className="nowrap hide-sm" title={c.last_contact_at ? dateOnly(c.last_contact_at) : ""}>{c.last_contact_at ? ago(c.last_contact_at) : <span className="mute">Added {dateOnly(c.created_at)}</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : (
          <div className="empty"><b>{q || status || source ? "No clients match" : "No clients yet"}</b>
            {q || status || source ? <Link className="link" href="/clients">Clear the filters</Link> : "Website inquiries add clients automatically. You can also add one by hand, or from any conversation."}</div>
        )}
      </section>
      {(rows || []).length >= 500 ? <p className="mute" style={{ marginTop: 10, fontSize: 13 }}>Showing the first 500. Search to narrow it down.</p> : null}
    </main>
  );
}
