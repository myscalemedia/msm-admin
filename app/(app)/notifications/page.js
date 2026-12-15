import Link from "next/link";
import Icon, { activityIcon } from "@/components/Icon";
import { MarkAllRead } from "@/components/settings";
import { requireAdmin } from "@/lib/auth";
import { dateTime, ago } from "@/lib/format";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }) {
  const sp = await searchParams;
  const { sb } = await requireAdmin();
  const unreadOnly = sp.filter === "unread";
  let q = sb.from("activity").select("id, kind, title, body, link, read_at, created_at").eq("alert", true).order("created_at", { ascending: false }).limit(300);
  if (unreadOnly) q = q.is("read_at", null);
  const { data: rows, error } = await q;
  return (
    <main className="page" style={{ maxWidth: 900 }}>
      <div className="toolbar">
        <nav className="tabs"><Link className="tab" href="/notifications" aria-current={!unreadOnly ? "page" : undefined}>All</Link><Link className="tab" href="/notifications?filter=unread" aria-current={unreadOnly ? "page" : undefined}>Unread</Link></nav>
        <div className="grow" /><MarkAllRead />
      </div>
      <section className="panel">
        {error ? <div className="empty"><b>Could not load notifications</b>{error.message}</div> : (rows || []).length ? (
          <div>{rows.map((n) => (
            <Link key={n.id} href={n.link || "/"} className={`note${n.read_at ? "" : " is-unread"}`} style={{ padding: "14px 18px" }}>
              <span className="note__icon"><Icon name={activityIcon(n.kind)} /></span>
              <span className="grow"><b>{n.title}{n.read_at ? null : <span className="sr-only"> (unread)</span>}</b>{n.body ? <p>{n.body}</p> : null}</span>
              <time dateTime={n.created_at} title={dateTime(n.created_at)}>{ago(n.created_at)}</time>
            </Link>
          ))}</div>
        ) : <div className="empty"><b>{unreadOnly ? "No unread notifications" : "No notifications yet"}</b>New emails, direct messages, website inquiries and meeting requests are listed here.</div>}
      </section>
    </main>
  );
}
