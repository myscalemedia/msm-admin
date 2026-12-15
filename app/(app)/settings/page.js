// Settings: account, password, browser notifications, admins, and which connections are configured.
import Link from "next/link";
import Icon from "@/components/Icon";
import { ChangePassword, PushToggle } from "@/components/settings";
import { requireAdmin } from "@/lib/auth";
import { env, configStatus } from "@/lib/env";
import { baseUrl } from "@/lib/base";
import { dateOnly } from "@/lib/format";

export const metadata = { title: "Settings" };

function Row({ ok, children }) {
  return <div className={`check-item ${ok ? "is-ok" : "is-no"}`}><Icon name={ok ? "checkCircle" : "alert"} /><div>{children}</div></div>;
}

export default async function SettingsPage() {
  const { sb, email, role } = await requireAdmin();
  const { data: admins } = await sb.from("admin_users").select("email, role, created_at").order("created_at");
  const cfg = configStatus();
  const base = await baseUrl();
  return (
    <main className="page stack" style={{ gap: 18, maxWidth: 1000 }}>
      <section className="panel"><div className="panel__head"><div><h2>Your account</h2><p>{email} · {role === "owner" ? "Owner" : "Admin"}</p></div></div>
        <div className="panel__body"><ChangePassword /></div></section>

      <section className="panel"><div className="panel__head"><div><h2>Browser notifications</h2><p>A pop-up on this computer or phone for every new email, message, inquiry and meeting request, even when the dashboard is closed.</p></div></div>
        <div className="panel__body"><PushToggle publicKey={env.vapid.publicKey} /></div></section>

      <section className="panel"><div className="panel__head"><div><h2>Who can sign in</h2><p>Only these accounts. New admins: add their email to ADMIN_EMAILS in Vercel and create their user in Supabase.</p></div></div>
        <div className="panel__body"><div className="list">{(admins || []).map((a) => (
          <div key={a.email} className="list__item"><span className="avatar"><Icon name="user" size={16} /></span><span className="grow" style={{ alignSelf: "center" }}><b style={{ fontWeight: 600 }}>{a.email}</b> <span className="mute">· {a.role === "owner" ? "Owner" : "Admin"}</span></span><time>since {dateOnly(a.created_at)}</time></div>
        ))}</div></div></section>

      <section className="panel"><div className="panel__head"><div><h2>Connections</h2><p>Which settings are present on the server (values are never shown).</p></div><div className="grow" /><Link className="btn btn--sm" href="/integrations"><Icon name="plug" />Integrations</Link></div>
        <div className="panel__body check-list">
          <Row ok={cfg.tokens}>Token encryption key <code>TOKEN_ENCRYPTION_KEY</code></Row>
          <Row ok={cfg.website}>Website forms: <code>WEBSITE_WEBHOOK_SECRET</code> (the same value goes in the website's Vercel project, with <code>ADMIN_WEBHOOK_URL</code> = <code>{base}/api/webhooks/website</code>)</Row>
          <Row ok={cfg.google}>Google (Gmail, Calendar, Meet): <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code></Row>
          <Row ok={cfg.gmailPush}>Instant Gmail updates: <code>GMAIL_PUBSUB_TOPIC</code>, <code>GMAIL_PUSH_TOKEN</code> (without them, mail syncs when you open the inbox, press Sync, and once a day)</Row>
          <Row ok={cfg.meta}>Meta (Instagram, Facebook): <code>META_APP_ID</code>, <code>META_APP_SECRET</code>, <code>META_WEBHOOK_VERIFY_TOKEN</code></Row>
          <Row ok={cfg.zoom}>Zoom: <code>ZOOM_CLIENT_ID</code>, <code>ZOOM_CLIENT_SECRET</code></Row>
          <Row ok={cfg.push}>Browser notifications: <code>NEXT_PUBLIC_VAPID_PUBLIC_KEY</code>, <code>VAPID_PRIVATE_KEY</code></Row>
          <Row ok={cfg.cron}>Daily background sync: <code>CRON_SECRET</code></Row>
        </div></section>
    </main>
  );
}
