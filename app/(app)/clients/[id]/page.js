// One client: details, status, notes, and everything that happened with them (messages, inquiries, meetings).
import Link from "next/link";
import { notFound } from "next/navigation";
import Icon, { channelIcon } from "@/components/Icon";
import { ClientForm, ClientStatus, DeleteClient, NoteForm, DeleteNote } from "@/components/clients";
import { requireAdmin } from "@/lib/auth";
import { CHANNELS, FORMS, MEETING_STATUS, PLATFORMS, dateTime, initials, clip } from "@/lib/format";

export const metadata = { title: "Client" };

export default async function ClientPage({ params }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { sb } = await requireAdmin();
  const { data: c } = await sb.from("clients").select("*").eq("id", id).maybeSingle();
  if (!c) notFound();
  const [convs, inquiries, meetings, notes] = await Promise.all([
    sb.from("conversations").select("id, channel, subject").eq("client_id", id),
    sb.from("website_inquiries").select("id, ref, form, service, plan, received_at, status").eq("client_id", id).order("received_at", { ascending: false }).limit(50),
    sb.from("meetings").select("id, title, starts_at, status, platform, created_at").eq("client_id", id).order("starts_at", { ascending: false, nullsFirst: false }).limit(50),
    sb.from("client_notes").select("id, body, author_email, created_at").eq("client_id", id).order("created_at", { ascending: false }).limit(100),
  ]);
  const convIds = (convs.data || []).map((x) => x.id);
  const { data: msgs } = convIds.length
    ? await sb.from("messages").select("id, conversation_id, channel, direction, body_text, subject, sent_at").in("conversation_id", convIds).order("sent_at", { ascending: false }).limit(60)
    : { data: [] };
  const items = [
    ...(msgs || []).map((m) => ({ at: m.sent_at, icon: channelIcon(m.channel), title: `${m.direction === "in" ? "Message from them" : "You replied"} · ${CHANNELS[m.channel].label}`, text: clip(m.body_text || m.subject, 280), href: `/inbox?c=${m.conversation_id}` })),
    ...(inquiries.data || []).map((i) => ({ at: i.received_at, icon: "form", title: `${FORMS[i.form] || "Website form"} · ${i.ref}`, text: [i.service, i.plan].filter(Boolean).join(" · "), href: `/inquiries?id=${i.id}` })),
    ...(meetings.data || []).map((m) => ({ at: m.starts_at || m.created_at, icon: "calendar", title: `Meeting · ${MEETING_STATUS[m.status]}`, text: `${m.starts_at ? dateTime(m.starts_at) : "Time to be agreed"} · ${PLATFORMS[m.platform]}`, href: `/meetings/${m.id}` })),
    ...(notes.data || []).map((n) => ({ at: n.created_at, icon: "note", title: `Note${n.author_email ? ` · ${n.author_email}` : ""}`, text: n.body, note: n.id })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));

  return (
    <main className="page">
      <Link href="/clients" className="btn btn--ghost btn--sm" style={{ marginBottom: 12 }}><Icon name="back" />Clients</Link>
      <header className="row" style={{ marginBottom: 18, flexWrap: "wrap" }}>
        <span className="avatar avatar--lg">{initials(c.name)}</span>
        <div className="grow"><h2 style={{ fontSize: 22 }}>{c.name}</h2><p className="mute">{[c.company, c.email, c.phone].filter(Boolean).join(" · ") || "No contact details yet"}</p></div>
        <ClientStatus id={c.id} value={c.status} />
        <Link href={`/meetings/new?client=${c.id}`} className="btn btn--sm"><Icon name="calendar" />Plan a meeting</Link>
        {c.email ? <a href={`mailto:${c.email}`} className="btn btn--sm"><Icon name="mail" />Email</a> : null}
      </header>
      <div className="split" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
        <section className="panel">
          <div className="panel__head"><h2>Communication history</h2><span className="mute" style={{ fontSize: 13 }}>{items.length} item{items.length === 1 ? "" : "s"}</span></div>
          <div className="panel__body">
            <NoteForm clientId={c.id} />
            <hr className="divider" />
            {items.length ? (
              <div className="timeline-list">
                {items.map((it, i) => (
                  <div key={i} className="tli">
                    <span className="tli__icon"><Icon name={it.icon} /></span>
                    <div className="tli__body">
                      <div className="tli__top">
                        {it.href ? <Link className="rowlink" href={it.href}>{it.title}</Link> : <b style={{ fontWeight: 600 }}>{it.title}</b>}
                        <time dateTime={it.at}>{dateTime(it.at)}</time>
                        {it.note ? <DeleteNote id={it.note} clientId={c.id} /> : null}
                      </div>
                      {it.text ? <p>{it.text}</p> : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : <div className="empty" style={{ padding: "8px 0" }}><b>Nothing yet</b>Messages, inquiries, meetings and notes for this client will appear here.</div>}
          </div>
        </section>
        <section className="panel">
          <div className="panel__head"><h2>Details</h2><div className="grow" /><DeleteClient id={c.id} /></div>
          <div className="panel__body"><ClientForm c={c} /></div>
        </section>
      </div>
    </main>
  );
}
