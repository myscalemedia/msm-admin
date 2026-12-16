// Settings: account, password, alerts for new client messages (email, phones and browsers), who can sign in, the
// website link, and which connections are set up.
import Link from "next/link";
import Icon from "@/components/Icon";
import { ChangePassword, PushToggle, AddAdmin, CopyBox, EmailAlerts, DeviceList } from "@/components/settings";
import { requireAdmin } from "@/lib/auth";
import { removeAdmin } from "@/lib/actions/auth";
import { keyStatus } from "@/lib/appkeys";
import { alertSettings, alertStatus, alertRecipients } from "@/lib/notify";
import { gmailAccount } from "@/lib/integrations/gmail";
import { secrets } from "@/lib/secrets";
import { baseUrl } from "@/lib/base";
import { dateOnly, ago } from "@/lib/format";
import { checkEveryMinutes, everyText } from "@/lib/env";

export const metadata = { title: "Settings" };

function deviceName(ua) {
  ua = String(ua || "");
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android phone" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? (os === "iPhone" || os === "iPad" ? "Home Screen app" : "Safari") : "browser";
  return `${os}, ${br}`;
}

function Row({ ok, children }) {
  return <div className={`check-item ${ok ? "is-ok" : "is-no"}`}><Icon name={ok ? "checkCircle" : "alert"} /><div>{children}</div></div>;
}

export default async function SettingsPage() {
  const { sb, email, role, user } = await requireAdmin();
  const owner = role === "owner";
  const [{ data: admins }, keys, base, cfg, alerts, status, fallback, gmail, { data: subs }] = await Promise.all([
    sb.from("admin_users").select("user_id, email, name, role, created_at, password_hash").order("created_at"),
    secrets(),
    baseUrl(),
    keyStatus(),
    alertSettings(),
    alertStatus(),
    alertRecipients().catch(() => []),
    gmailAccount().catch(() => null),
    sb.from("push_subscriptions").select("endpoint, user_id, user_agent, created_at").order("created_at"),
  ]);
  const who = Object.fromEntries((admins || []).map((a) => [a.user_id, a.email]));
  const devices = (subs || []).map((d) => ({ endpoint: d.endpoint, name: deviceName(d.user_agent), who: who[d.user_id] || "someone", added: dateOnly(d.created_at) }));
  const canEmail = Boolean(gmail) || cfg.resend;
  const last = status.email;
  return (
    <main className="page stack" style={{ gap: 18, maxWidth: 1000 }}>
      <section className="panel"><div className="panel__head"><div><h2>Your account</h2><p>{email} · {owner ? "Owner" : "Admin"}</p></div></div>
        <div className="panel__body"><ChangePassword /></div></section>

      <section className="panel" id="alerts"><div className="panel__head"><div><h2>Alerts for new client messages</h2><p>Every new email, Instagram or Facebook message, website inquiry and meeting request rings the bell here, pops up on your phones and computers, and sends an email.</p></div></div>
        <div className="panel__body stack" style={{ gap: 18 }}>
          <div className="check-list">
            <Row ok={devices.length > 0}>Phone and browser alerts: {devices.length ? `${devices.length} device${devices.length === 1 ? "" : "s"}` : "no device yet"}{status.push ? `, last sent ${ago(status.push.at).toLowerCase()} (${status.push.sent} delivered${status.push.failed ? `, ${status.push.failed} failed` : ""})` : ""}</Row>
            <Row ok={canEmail && alerts.email_on && !(last && last.error && !last.sent)}>Email alerts: {!alerts.email_on ? "switched off" : !canEmail ? "connect Gmail on the Integrations page so the dashboard can send email" : last ? (last.error && !last.sent ? `last one failed (${last.error})` : `last sent ${ago(last.at).toLowerCase()}`) : "on, none needed yet"}</Row>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <h3 style={{ fontSize: 15 }}>On this phone or computer</h3>
            <PushToggle publicKey={keys.vapid_public} />
            <details><summary className="mute" style={{ cursor: "pointer", fontSize: 13.5 }}>How to get alerts on a phone</summary>
              <ol className="setup-steps" style={{ marginTop: 8 }}>
                <li><b>iPhone:</b> open {base} in Safari, tap Share, Add to Home Screen. Open the dashboard from the new icon, sign in, open Settings and tap "Turn on alerts on this device", then Allow.</li>
                <li><b>Android:</b> open {base} in Chrome, sign in, open Settings, tap "Turn on alerts on this device", then Allow. (Menu, Add to Home screen makes it feel like an app.)</li>
                <li>Then tap Test next to the phone below. If nothing shows, check the phone's Settings, Notifications for the dashboard (iPhone) or Chrome (Android), and that Focus / Do Not Disturb is off.</li>
              </ol>
            </details>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <h3 style={{ fontSize: 15 }}>Devices that get alerts</h3>
            <DeviceList devices={devices} />
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <h3 style={{ fontSize: 15 }}>Email alerts</h3>
            <EmailAlerts on={alerts.email_on} emails={alerts.emails} fallback={alerts.emails.length ? [] : fallback} canEdit={owner} gmail={gmail} />
          </div>
        </div></section>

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

      <section className="panel"><div className="panel__head"><div><h2>Connections</h2><p>Keys for Google and Meta are pasted on the Integrations page (owner only) and kept encrypted. Values are never shown here.</p></div><div className="grow" /><Link className="btn btn--sm" href="/integrations"><Icon name="plug" />Integrations</Link></div>
        <div className="panel__body check-list">
          <Row ok={Boolean(keys.token_key && keys.website_secret)}>The dashboard's own keys (encryption, website, alerts), made on the setup page</Row>
          <Row ok={cfg.google}>Google keys (Gmail, Calendar, Meet)</Row>
          <Row ok={cfg.gmailPush}>Instant Gmail (Pub/Sub topic). Without it, new mail is only checked {everyText(checkEveryMinutes())}.</Row>
          <Row ok={cfg.meta}>Meta keys (Instagram, Facebook)</Row>
          <Row ok={cfg.zoom}>Zoom: <code>ZOOM_CLIENT_ID</code>, <code>ZOOM_CLIENT_SECRET</code> in Netlify</Row>
          <Row ok>Safety check for anything missed: runs by itself on Netlify, {everyText(checkEveryMinutes())}</Row>
        </div></section>
    </main>
  );
}
