// Settings: account, password, browser notifications, who can sign in, the website link, and which connections
// are configured.
import Link from "next/link";
import Icon from "@/components/Icon";
import { ChangePassword, PushToggle, AddAdmin, CopyBox } from "@/components/settings";
import { requireAdmin } from "@/lib/auth";
import { removeAdmin } from "@/lib/actions/auth";
import { configStatus } from "@/lib/env";
import { secrets } from "@/lib/secrets";
import { baseUrl } from "@/lib/base";
import { dateOnly } from "@/lib/format";

export const metadata = { title: "Settings" };

function Row({ ok, children }) {
  return <div className={`check-item ${ok ? "is-ok" : "is-no"}`}><Icon name={ok ? "checkCircle" : "alert"} /><div>{children}</div></div>;
}

export default async function SettingsPage() {
  const { sb, email, role, user } = await requireAdmin();
  const owner = role === "owner";
  const [{ data: admins }, keys, base] = await Promise.all([
    sb.from("admin_users").select("user_id, email, name, role, created_at, password_hash").order("created_at"),
    secrets(),
    baseUrl(),
  ]);
  const cfg = configStatus();
  return (
    <main className="page stack" style={{ gap: 18, maxWidth: 1000 }}>
      <section className="panel"><div className="panel__head"><div><h2>Your account</h2><p>{email} · {owner ? "Owner" : "Admin"}</p></div></div>
        <div className="panel__body"><ChangePassword /></div></section>

      <section className="panel"><div className="panel__head"><div><h2>Browser notifications</h2><p>A pop-up on this computer or phone for every new email, message, inquiry and meeting request, even when the dashboard is closed.</p></div></div>
        <div className="panel__body"><PushToggle publicKey={keys.vapid_public} /></div></section>

      <section className="panel"><div className="panel__head"><div><h2>Who can sign in</h2><p>Only these accounts.{owner ? " Add a team member below; they get a link to choose their own password." : " The owner can add or remove people."}</p></div></div>
        <div className="panel__body stack" style={{ gap: 14 }}>
          <div className="list">{(admins || []).map((a) => (
            <div key={a.user_id} className="list__item">
              <span className="avatar"><Icon name="user" size={16} /></span>
              <span className="grow" style={{ alignSelf: "center" }}><b style={{ fontWeight: 600 }}>{a.email}</b> <span className="mute">· {a.role === "owner" ? "Owner" : "Admin"}{String(a.password_hash || "").startsWith("locked$") ? " · has not chosen a password yet" : ""}</span></span>
              <time>since {dateOnly(a.created_at)}</time>
              {owner && a.role !== "owner" && a.user_id !== user.id ? (
                <form action={removeAdmin}><input type="hidden" name="user_id" value={a.user_id} /><button className="btn btn--sm btn--ghost" type="submit">Remove</button></form>
              ) : null}
            </div>
          ))}</div>
          {owner ? <AddAdmin /> : null}
        </div></section>

      {owner ? (
        <section className="panel"><div className="panel__head"><div><h2>Website forms</h2><p>So every form on myscalemedia.com arrives here: in the website's Vercel project (Settings, Environment Variables) add these two, then redeploy the website.</p></div></div>
          <div className="panel__body stack" style={{ gap: 12 }}>
            <CopyBox label="ADMIN_WEBHOOK_URL" value={`${base}/api/webhooks/website`} />
            <CopyBox label="WEBSITE_WEBHOOK_SECRET" value={keys.website_secret || ""} secret />
            <small className="mute">The secret proves a form really came from your website. Keep it private.</small>
          </div></section>
      ) : null}

      <section className="panel"><div className="panel__head"><div><h2>Connections</h2><p>Keys for outside services are added in Netlify (Project configuration, Environment variables), then redeploy. Values are never shown here.</p></div><div className="grow" /><Link className="btn btn--sm" href="/integrations"><Icon name="plug" />Integrations</Link></div>
        <div className="panel__body check-list">
          <Row ok={Boolean(keys.token_key && keys.website_secret)}>The dashboard's own keys (encryption, website, notifications), made on the setup page</Row>
          <Row ok={cfg.google}>Google (Gmail, Calendar, Meet): <code>GOOGLE_CLIENT_ID</code>, <code>GOOGLE_CLIENT_SECRET</code></Row>
          <Row ok={cfg.gmailPush}>Instant Gmail updates: <code>GMAIL_PUBSUB_TOPIC</code> (without it, mail syncs when you open the inbox, press Sync, and once a day)</Row>
          <Row ok={cfg.meta}>Meta (Instagram, Facebook): <code>META_APP_ID</code>, <code>META_APP_SECRET</code></Row>
          <Row ok={cfg.zoom}>Zoom: <code>ZOOM_CLIENT_ID</code>, <code>ZOOM_CLIENT_SECRET</code></Row>
          <Row ok={cfg.resend}>Email without Gmail (optional): <code>RESEND_API_KEY</code>, <code>MAIL_FROM</code></Row>
          <Row ok>Daily background sync: runs by itself on Netlify (scheduled function)</Row>
        </div></section>
    </main>
  );
}
