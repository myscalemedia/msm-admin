// Integrations: each service, its status and Connect / Reconnect / Disconnect; for the owner, where to paste the
// Google and Meta keys and the addresses those services ask for. Tokens and keys are stored encrypted on the
// server; this page shows only status (and plain, non-secret values).
import Icon from "@/components/Icon";
import { IntegrationButtons, HistoryImport, KeysForm } from "@/components/integrations";
import { CopyBox } from "@/components/settings";
import { requireAdmin } from "@/lib/auth";
import { keyStatus, keysForDisplay } from "@/lib/appkeys";
import { secrets } from "@/lib/secrets";
import { baseUrl } from "@/lib/base";
import { ago } from "@/lib/format";
import { checkEveryMinutes, everyText } from "@/lib/env";

export const metadata = { title: "Integrations" };

function Status({ row, configured, derived }) {
  if (!configured) return <span className="pill">Keys needed</span>;
  const s = derived || row.status;
  if (s === "connected") return <span className="pill pill--good">Connected</span>;
  if (s === "error") return <span className="pill pill--bad">Needs attention</span>;
  return <span className="pill">Not connected</span>;
}

const GOOGLE_FIELDS = [
  { name: "clientId", label: "Client ID", placeholder: "1234567890-abc.apps.googleusercontent.com" },
  { name: "clientSecret", label: "Client secret", secret: true },
  { name: "pubsubTopic", label: "Pub/Sub topic for instant mail", placeholder: "projects/your-project-id/topics/gmail", optional: true, hint: "Without it, new mail is checked regularly instead of arriving at once." },
];
const META_FIELDS = [
  { name: "appId", label: "App ID", placeholder: "1234567890123456" },
  { name: "appSecret", label: "App secret", secret: true },
  { name: "configId", label: "Facebook Login for Business configuration ID", optional: true, hint: "Only if your app uses Facebook Login for Business." },
];

export default async function IntegrationsPage({ searchParams }) {
  const sp = await searchParams;
  const { sb, role } = await requireAdmin();
  const owner = role === "owner";
  const [cfg, base, saved, keys] = await Promise.all([keyStatus(), baseUrl(), owner ? keysForDisplay() : null, owner ? secrets() : {}]);
  const [{ data: rows }, { data: lastInq }, { count: mailCount }, { count: metaConvCount }] = await Promise.all([
    sb.from("integrations").select("provider, status, account_label, scopes, settings, connected_at, last_sync_at, last_error"),
    sb.from("website_inquiries").select("received_at").order("received_at", { ascending: false }).limit(1).maybeSingle(),
    sb.from("conversations").select("id", { count: "exact", head: true }).eq("channel", "gmail"),
    sb.from("conversations").select("id", { count: "exact", head: true }).in("channel", ["instagram", "facebook"]),
  ]);
  const get = (p) => (rows || []).find((r) => r.provider === p) || { provider: p, status: "disconnected", settings: {} };
  const gmail = get("gmail"), cal = get("google_calendar"), zoom = get("zoom"), meta = get("meta");
  const gs = gmail.settings || {}, ms = meta.settings || {};
  const igOk = meta.status === "connected" && ms.ig_id;
  const gmailLive = gmail.status !== "disconnected";
  const metaLive = meta.status !== "disconnected";
  const pushOn = cfg.gmailPush && gs.watch_expires && gs.watch_expires > Date.now();
  const bm = ms.backfill_meta || {};
  const metaHistoryDone = Boolean(bm.facebook && bm.facebook.done && (!ms.ig_id || (bm.instagram && bm.instagram.done)));
  const needKeys = (what) => `${what} keys are not added yet.${owner ? " Paste them in the box below." : " The owner can add them on this page."}`;

  const cards = [
    { key: "gmail", provider: "gmail", name: "Gmail", icon: "mail", row: gmail, configured: cfg.google, canSync: true,
      what: "Every email, old and new, with your replies (also the ones you send from Gmail itself). Reply from here with attachments.",
      perms: ["Google scope gmail.modify (read, label and send; nothing is deleted)."],
      need: !cfg.google ? needKeys("Google") : null,
      extra: gmailLive ? (pushOn ? `New mail arrives at once (Gmail push is on${gs.last_push_at ? `, last news ${ago(gs.last_push_at).toLowerCase()}` : ""}).` : `Without the Pub/Sub topic, new mail is only checked ${everyText(checkEveryMinutes())}. Add it below so mail and alerts arrive at once.`) : null,
      history: gmailLive ? <HistoryImport provider="gmail" done={Boolean(gs.backfill && gs.backfill.done)} stored={mailCount || 0} what="email conversations" /> : null },
    { key: "instagram", provider: "meta", name: "Instagram", icon: "instagram", row: meta, configured: cfg.meta, canSync: true, derived: meta.status === "connected" && !igOk ? "error" : null,
      label: ms.ig_username ? `@${ms.ig_username}` : null,
      what: "Direct messages to your Instagram business account, and your replies.",
      perms: ["instagram_basic, instagram_manage_messages, pages_manage_metadata, pages_show_list.", "Instagram must be a Business or Creator account linked to your Facebook Page, with Settings, Messages and story replies, Message controls, Connected tools, Allow access to messages turned on.", "Replies are allowed within 24 hours of the customer's last message (Meta's rule)."],
      need: !cfg.meta ? needKeys("Meta") : null,
      extra: meta.status === "connected" && !igOk ? "Connected to the Facebook Page, but no Instagram account is linked to it." : null },
    { key: "facebook", provider: "meta", name: "Facebook Messenger", icon: "facebook", row: meta, configured: cfg.meta, canSync: true,
      label: ms.page_name, what: "Messages to your Facebook Page, and your replies.",
      perms: ["pages_messaging, pages_manage_metadata, pages_show_list, pages_read_engagement.", "Replies are allowed within 24 hours of the customer's last message (Meta's rule)."],
      need: !cfg.meta ? needKeys("Meta") : null,
      extra: metaLive ? `New messages arrive at once through Meta's webhook${ms.last_webhook_at ? ` (last one ${ago(ms.last_webhook_at).toLowerCase()})` : " (none received yet)"}. Meta lets apps read only the newest 20 messages of each older conversation.` : null,
      history: metaLive ? <HistoryImport provider="meta" done={metaHistoryDone} stored={metaConvCount || 0} what="Instagram and Facebook conversations" /> : null },
    { key: "calendar", provider: "google_calendar", name: "Google Calendar", icon: "calendar", row: cal, configured: cfg.google,
      what: "Confirmed meetings become calendar events with invites to the client; moving or cancelling updates them.",
      perms: ["Google scope calendar.events."], need: !cfg.google ? needKeys("Google") : null },
    { key: "meet", provider: null, name: "Google Meet", icon: "meet", row: cal, configured: cfg.google,
      what: "Meet links are made with the calendar event when a meeting's place is Google Meet.",
      perms: ["Uses the Google Calendar connection; nothing extra to connect."], need: !cfg.google ? needKeys("Google") : null },
    { key: "zoom", provider: "zoom", name: "Zoom", icon: "zoom", row: zoom, configured: cfg.zoom,
      what: "Confirmed Zoom meetings get a Zoom link; moving or cancelling updates Zoom.",
      perms: ["A Zoom General app (user-managed OAuth) with scopes meeting:write:meeting, meeting:update:meeting, meeting:delete:meeting, user:read:user."],
      need: !cfg.zoom ? "Needs ZOOM_CLIENT_ID and ZOOM_CLIENT_SECRET in Netlify's environment variables." : null },
    { key: "website", provider: null, name: "Website forms", icon: "globe", row: { status: lastInq ? "connected" : "disconnected", last_sync_at: lastInq && lastInq.received_at }, configured: true,
      what: "Every form on myscalemedia.com (quote, call, plan onboarding, meeting booking, contact) is stored here, with a client and an alert.",
      perms: ["No outside permission. The website sends each form to this dashboard, signed with a shared secret."],
      extra: lastInq ? null : "Waiting for the first form. The two values to add in the website's Vercel project are in Settings, Website forms." },
  ];
  return (
    <main className="page stack" style={{ gap: 16 }}>
      {sp.connected ? <div className="alert alert--good"><Icon name="checkCircle" />Connected. Earlier messages are being imported, and new ones come in from now on.</div> : null}
      {sp.error ? <div className="alert alert--bad"><Icon name="alert" />{String(sp.error).slice(0, 300)}</div> : null}
      <p className="lead">Official sign-in (OAuth) only. Access tokens and keys are encrypted and kept on the server; nobody can read them from the browser.</p>
      <div className="grid-cards">
        {cards.map((c) => {
          const label = c.label || (c.row.status !== "disconnected" ? c.row.account_label : null);
          return (
            <section key={c.key} className="panel intg">
              <div className="intg__top">
                <span className="intg__logo"><Icon name={c.icon} /></span>
                <div className="grow"><h3>{c.name}</h3>{label ? <span className="intg__meta truncate" style={{ display: "block" }}>{label}</span> : null}</div>
                <Status row={c.row} configured={c.configured} derived={c.derived} />
              </div>
              <p>{c.what}</p>
              {c.row.last_error && c.row.status !== "disconnected" ? <div className="alert alert--bad"><Icon name="alert" />{c.row.last_error}</div> : null}
              {c.extra ? <p className="intg__meta">{c.extra}</p> : null}
              {c.history || null}
              {c.row.last_sync_at ? <p className="intg__meta">{c.key === "website" ? "Last form" : "Last checked"}: {ago(c.row.last_sync_at).toLowerCase()}</p> : null}
              <details><summary className="intg__meta" style={{ cursor: "pointer" }}>Permissions it needs</summary><ul style={{ marginTop: 8 }}>{c.perms.map((p) => <li key={p}>{p}</li>)}</ul></details>
              {c.need ? <div className="intg__need">{c.need}</div> : null}
              <IntegrationButtons provider={c.provider} status={c.row.status} configured={c.configured} canSync={c.canSync} name={c.name} />
            </section>
          );
        })}
      </div>

      {owner ? (
        <>
          <section className="panel" id="google-keys">
            <div className="panel__head"><div><h2>Google keys (Gmail, Calendar, Meet)</h2><p>Made once in Google Cloud with your business Google account. {cfg.google ? "Saved." : "Not added yet."}</p></div></div>
            <div className="panel__body stack" style={{ gap: 14 }}>
              <details open={!cfg.google}><summary style={{ cursor: "pointer", fontWeight: 600 }}>How to make them</summary>
                <ol className="setup-steps" style={{ marginTop: 10 }}>
                  <li>Open <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">Google Cloud</a>, signed in as your business Gmail, and make a project (for example "MyScale Dashboard").</li>
                  <li>In APIs &amp; Services, Library, turn on <b>Gmail API</b>, <b>Google Calendar API</b> and <b>Cloud Pub/Sub API</b>.</li>
                  <li>In Google Auth Platform: Branding (app name, your email), Audience: External, then <b>Publish app</b> (so access does not run out every 7 days).</li>
                  <li>Clients, Create client, Web application. Add the two redirect addresses below. Copy the Client ID and Client secret into the boxes here.</li>
                  <li>For mail to arrive at once: in Pub/Sub make a topic named <code>gmail</code>, give <code>gmail-api-push@system.gserviceaccount.com</code> the role Pub/Sub Publisher on it, and add a Push subscription to the push address below. Paste the topic's full name here.</li>
                </ol>
              </details>
              <CopyBox label="Redirect address for Gmail" value={`${base}/api/integrations/gmail/callback`} />
              <CopyBox label="Redirect address for Google Calendar" value={`${base}/api/integrations/google_calendar/callback`} />
              <CopyBox label="Push address for the Pub/Sub subscription" value={`${base}/api/webhooks/gmail?token=${keys.gmail_push_token || ""}`} secret />
              <KeysForm group="google" fields={GOOGLE_FIELDS} saved={saved.google} />
            </div>
          </section>

          <section className="panel" id="meta-keys">
            <div className="panel__head"><div><h2>Meta keys (Instagram, Facebook)</h2><p>From a Meta app made with the Facebook account that manages your Page. {cfg.meta ? "Saved." : "Not added yet."}</p></div></div>
            <div className="panel__body stack" style={{ gap: 14 }}>
              <details open={!cfg.meta}><summary style={{ cursor: "pointer", fontWeight: 600 }}>How to make them</summary>
                <ol className="setup-steps" style={{ marginTop: 10 }}>
                  <li>Open <a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">Meta for Developers</a> and create a Business app with Messenger and Instagram messaging.</li>
                  <li>In Facebook Login (for Business), add the redirect address below.</li>
                  <li>In Webhooks, for <b>Page</b> and for <b>Instagram</b>, use the webhook address and verify token below and subscribe to <code>messages</code> and <code>message_echoes</code>.</li>
                  <li>In App settings, Basic: privacy policy <code>https://www.myscalemedia.com/privacy.html</code>, then copy the App ID and App secret here.</li>
                  <li>Switch the app to <b>Live</b>. Then press Connect on the Instagram card and choose your Page and Instagram account.</li>
                </ol>
              </details>
              <CopyBox label="Redirect address for Facebook Login" value={`${base}/api/integrations/meta/callback`} />
              <CopyBox label="Webhook address" value={`${base}/api/webhooks/meta`} />
              <CopyBox label="Webhook verify token" value={keys.meta_verify_token || ""} secret />
              <KeysForm group="meta" fields={META_FIELDS} saved={saved.meta} />
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
