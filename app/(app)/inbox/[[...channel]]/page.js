// Unified inbox: /inbox (every channel), /inbox/email, /inbox/instagram, /inbox/facebook, /inbox/website.
// ?c=<id> opens a conversation; ?filter=unread|archived; ?q= searches names, addresses, subjects and previews.
import Link from "next/link";
import { notFound } from "next/navigation";
import Icon, { channelIcon } from "@/components/Icon";
import { ReplyBox, ThreadActions, MarkRead, HtmlBody, SyncButton } from "@/components/inbox";
import { requireAdmin } from "@/lib/auth";
import { CHANNELS, channelFromPath, ago, dateTime, initials, clip } from "@/lib/format";

export const metadata = { title: "Inbox" };

const FILTERS = [["", "All"], ["unread", "Unread"], ["archived", "Archived"]];
const cleanSearch = (s) => String(s || "").replace(/[%,()*"\\:]/g, " ").trim().slice(0, 80);

function href(base, params) {
  const p = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

function external(conv) {
  if (conv.channel === "gmail") return { href: `https://mail.google.com/mail/u/0/#all/${conv.external_id}`, label: "Open in Gmail" };
  if (conv.channel === "instagram") return { href: "https://www.instagram.com/direct/inbox/", label: "Instagram" };
  if (conv.channel === "facebook") return { href: "https://business.facebook.com/latest/inbox/all", label: "Meta inbox" };
  return null;
}

function Attachments({ msg }) {
  const list = msg.attachments || [];
  if (!list.length) return null;
  return (
    <div className="msg__files">
      {list.map((a, i) => {
        const name = a.filename || "attachment";
        if (msg.channel === "gmail" && a.id && a.message_id)
          return <a key={i} className="file" href={`/api/gmail/attachment?m=${encodeURIComponent(a.message_id)}&a=${encodeURIComponent(a.id)}&n=${encodeURIComponent(name)}`}><Icon name="download" />{clip(name, 40)}</a>;
        if (a.url) return <a key={i} className="file" href={a.url} target="_blank" rel="noreferrer"><Icon name="external" />{clip(name, 40)}</a>;
        return <span key={i} className="file"><Icon name="clip" />{clip(name, 40)}</span>;
      })}
    </div>
  );
}

export default async function InboxPage({ params, searchParams }) {
  const { channel: seg } = await params;
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const channel = seg && seg.length ? channelFromPath(seg[0]) : null;
  if (seg && (seg.length > 1 || !channel)) notFound();
  const base = channel ? `/inbox/${CHANNELS[channel].path}` : "/inbox";
  const filter = ["unread", "archived"].includes(sp.filter) ? sp.filter : "";
  const q = cleanSearch(sp.q);
  const PAGE = 150;
  const shown = Math.min(3000, Math.max(PAGE, Math.round(Number(sp.n) / PAGE) * PAGE || PAGE)); // "Show older" adds a page

  let list = sb.from("conversations").select("id, channel, subject, contact_name, contact_address, last_message_at, preview, unread_count, archived")
    .order("last_message_at", { ascending: false, nullsFirst: false }).limit(shown + 1);
  if (channel) list = list.eq("channel", channel);
  if (filter === "archived") list = list.eq("archived", true);
  else list = list.eq("archived", false);
  if (filter === "unread") list = list.gt("unread_count", 0);
  if (q) list = list.or(`contact_name.ilike.%${q}%,contact_address.ilike.%${q}%,subject.ilike.%${q}%,preview.ilike.%${q}%`);
  const { data: rowsPlus, error } = await list;
  const more = (rowsPlus || []).length > shown;
  const convs = (rowsPlus || []).slice(0, shown);

  const openId = typeof sp.c === "string" && /^[0-9a-f-]{36}$/i.test(sp.c) ? sp.c : null;
  let conv = null, msgs = [];
  if (openId) {
    const [c, m] = await Promise.all([
      sb.from("conversations").select("*, clients(id, name)").eq("id", openId).maybeSingle(),
      sb.from("messages").select("*").eq("conversation_id", openId).order("sent_at", { ascending: true }).limit(300),
    ]);
    conv = c.data;
    msgs = m.data || [];
  }
  const lastIn = [...msgs].reverse().find((m) => m.direction === "in");
  const metaLate = conv && (conv.channel === "instagram" || conv.channel === "facebook") && lastIn && Date.now() - new Date(lastIn.sent_at).getTime() > 24 * 3600000;

  return (
    <main className="page page--flush">
      <div className="inbox" data-open={conv ? 1 : 0}>
        <section className="inbox__list" aria-label="Conversations">
          <div className="inbox__tools">
            <form className="search" action={base} role="search">
              <Icon name="search" />
              {filter ? <input type="hidden" name="filter" value={filter} /> : null}
              <input className="input" type="search" name="q" defaultValue={q} placeholder="Search names, emails, subjects" aria-label="Search conversations" />
            </form>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <nav className="tabs" aria-label="Filter">
                {FILTERS.map(([k, label]) => <Link key={k} className="tab" href={href(base, { filter: k, q })} aria-current={filter === k ? "page" : undefined}>{label}</Link>)}
              </nav>
              <SyncButton />
            </div>
            {!channel ? (
              <nav className="row" style={{ gap: 6, flexWrap: "wrap" }} aria-label="Channels">
                {Object.entries(CHANNELS).map(([k, c]) => <Link key={k} href={href(`/inbox/${c.path}`, { filter })} className="btn btn--ghost btn--sm"><Icon name={channelIcon(k)} />{c.label}</Link>)}
              </nav>
            ) : null}
          </div>
          <div className="inbox__scroll">
            {error ? <div className="empty"><b>Could not load conversations</b>{error.message}</div> : null}
            {(convs || []).map((c) => (
              <Link key={c.id} href={href(base, { filter, q, n: shown > PAGE ? shown : "", c: c.id })} className={`convo${c.unread_count ? " is-unread" : ""}`} aria-current={c.id === openId ? "true" : undefined}>
                <span className="avatar">{initials(c.contact_name || c.contact_address)}<span className="avatar__ch"><Icon name={channelIcon(c.channel)} /></span></span>
                <span className="grow">
                  <span className="convo__top"><span className="convo__name">{c.contact_name || (c.channel === "gmail" || c.channel === "website" ? c.contact_address : null) || "Unknown sender"}</span><time dateTime={c.last_message_at}>{ago(c.last_message_at)}</time></span>
                  {c.subject && (c.channel === "gmail" || c.channel === "website") ? <span className="convo__subj" style={{ display: "block" }}>{c.subject}</span> : null}
                  <span className="convo__prev" style={{ display: "block" }}>{c.preview || " "}</span>
                </span>
                {c.unread_count ? <span className="sr-only">{c.unread_count} unread</span> : null}
              </Link>
            ))}
            {more ? <div style={{ padding: 12, textAlign: "center" }}><Link className="btn btn--sm" href={href(base, { filter, q, n: shown + PAGE, c: openId || "" })} scroll={false}>Show older conversations</Link></div> : null}
            {!error && !(convs || []).length ? (
              <div className="empty">
                <b>{q ? "No conversations match" : filter === "unread" ? "All caught up" : "No conversations yet"}</b>
                {q ? "Try another name or email." : filter ? "" : <>Messages appear here once a channel is connected. <Link href="/integrations" className="link">Connect channels</Link></>}
              </div>
            ) : null}
          </div>
        </section>

        <section className="thread" aria-label="Conversation">
          {conv ? (
            <>
              <MarkRead id={conv.id} unread={conv.unread_count > 0} />
              <header className="thread__head">
                <Link href={href(base, { filter, q })} className="icon-btn thread__back" aria-label="Back to the list"><Icon name="back" /></Link>
                <span className="avatar">{initials(conv.contact_name || conv.contact_address)}<span className="avatar__ch"><Icon name={channelIcon(conv.channel)} /></span></span>
                <div className="grow">
                  <h2 className="truncate">{conv.contact_name || conv.contact_address}</h2>
                  <p className="mute truncate" style={{ fontSize: 13 }}>{CHANNELS[conv.channel].label}{conv.contact_address && conv.contact_address !== conv.contact_name && (conv.channel === "gmail" || conv.channel === "website") ? ` · ${conv.contact_address}` : ""}{conv.clients ? ` · Client: ${conv.clients.name}` : ""}</p>
                </div>
                <ThreadActions id={conv.id} unread={conv.unread_count > 0} archived={conv.archived} clientId={conv.client_id} external={external(conv)} />
              </header>
              <div className="thread__body">
                {conv.subject && (conv.channel === "gmail" || conv.channel === "website") ? <h3 style={{ fontSize: 18 }}>{conv.subject}</h3> : null}
                {msgs.map((m) => (
                  <article key={m.id} className={`msg${m.direction === "out" ? " msg--out" : ""}`}>
                    <div className="msg__meta">
                      <b>{m.direction === "out" ? "You" : m.from_name || conv.contact_name || "Them"}</b>
                      {m.direction === "in" && m.from_address && m.channel === "gmail" ? <span className="mute">{m.from_address}</span> : null}
                      <time dateTime={m.sent_at} title={m.sent_at}>{dateTime(m.sent_at)}</time>
                    </div>
                    <div className="msg__text">{m.body_text || (m.attachments && m.attachments.length ? "" : "(empty message)")}</div>
                    {m.body_html ? <HtmlBody html={m.body_html} /> : null}
                    <Attachments msg={m} />
                  </article>
                ))}
              </div>
              <ReplyBox
                key={conv.id}
                conversationId={conv.id}
                canAttach={conv.channel === "gmail" || conv.channel === "website"}
                placeholder={conv.channel === "website" ? `Email ${conv.contact_address}…` : `Reply to ${conv.contact_name || conv.contact_address}…`}
                note={conv.channel === "gmail" || conv.channel === "website" ? "Sends from your connected Gmail. Ctrl or Cmd + Enter sends." : `Sends as your ${conv.channel === "instagram" ? "Instagram account" : "Facebook Page"}.`}
                warning={metaLate ? `Their last message was ${ago(lastIn.sent_at).toLowerCase()}. Meta only allows replies within 24 hours, so this may be refused.` : null}
              />
            </>
          ) : (
            <div className="thread-empty">
              <Icon name="inbox" />
              <b style={{ color: "var(--ink)", fontFamily: "var(--display)" }}>Pick a conversation</b>
              <span>Replies go out on the same channel the message came from.</span>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
