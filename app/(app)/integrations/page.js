// Integrations: each service, its status, what it needs, and Connect / Reconnect / Disconnect.
// Tokens are stored encrypted on the server; this page only shows status.
import Icon from "@/components/Icon";
import { IntegrationButtons } from "@/components/integrations";
import { requireAdmin } from "@/lib/auth";
import { configStatus } from "@/lib/env";
import { secrets } from "@/lib/secrets";
import { baseUrl } from "@/lib/base";
import { ago } from "@/lib/format";

export const metadata = { title: "Integrations" };

function Status({ row, configured, derived }) {
  if (!configured) return <span className="pill">Not set up</span>;
  const s = derived || row.status;
  if (s === "connected") return <span className="pill pill--good">Connected</span>;
  if (s === "error") return <span className="pill pill--bad">Needs attention</span>;
  return <span className="pill">Not connected</span>;
}

export default async function IntegrationsPage({ searchParams }) {
  const sp = await searchParams;
  const { sb, role } = await requireAdmin();
  const cfg = configStatus();
  const base = await baseUrl();
  const owner = role === "owner";
  const keys = owner ? await secrets() : {};
  const [{ data: rows }, { data: lastInq }] = await Promise.all([
    sb.from("integrations").select("provider, status, account_label, scopes, settings, connected_at, last_sync_at, last_error"),
    sb.from("website_inquiries").select("received_at").order("received_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const get = (p) => (rows || []).find((r) => r.provider === p) || { provider: p, status: "disconnected", settings: {} };
  const gmail = get("gmail"), cal = get("google_calendar"), zoom = get("zoom"), meta = get("meta");
  const igOk = meta.status === "connected" && meta.settings && meta.settings.ig_id;
  const cards = [
    { key: "gmail", provider: "gmail", name: "Gmail", icon: "mail", row: gmail, configured: cfg.google, canSync: true,
      what: "Receive and read email, reply with attachments, mark read or unread, whole conversations.",
      perms: ["Google scope gmail.modify (read, label and send; no deleting). Google calls this a restricted scope.", "While the Google app is in Testing, access must be renewed every 7 days (Reconnect). Publishing it needs Google's verification for this scope."],
      need: !cfg.google ? ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] : null,
      extra: cfg.gmailPush ? `New mail arrives instantly (Pub/Sub).${owner ? ` Push endpoint for the Pub/Sub subscription: ${base}/api/webhooks/gmail?token=${keys.gmail_push_token}` : ""}` : "New mail syncs on Sync, when the inbox is open, and daily. Add GMAIL_PUBSUB_TOPIC for instant updates." },
    { key: "instagram", provider: "meta", name: "Instagram Business", icon: "instagram", row: meta, configured: cfg.meta, canSync: true, derived: meta.status === "connected" && !igOk ? "error" : null,
      label: meta.settings && meta.settings.ig_username ? `@${meta.settings.ig_username}` : null,
      what: "Direct messages to your Instagram professional account, and replies.",
      perms: ["instagram_basic, instagram_manage_messages, pages_manage_metadata, pages_show_list.", "Instagram must be a Business or Creator account linked to your Facebook Page, with Settings > Messages > Connected tools > Allow access to messages turned on.", "Messages from customers (people without a role on your Meta app) need Advanced Access: Meta App Review and Business Verification.", "Replies are allowed within 24 hours of the customer's last message."],
      need: !cfg.meta ? ["META_APP_ID", "META_APP_SECRET"] : null,
      extra: meta.status === "connected" && !igOk ? "Connected to the Page, but no Instagram account is linked to it." : null },
    { key: "facebook", provider: "meta", name: "Facebook Messenger", icon: "facebook", row: meta, configured: cfg.meta, canSync: true,
      label: meta.settings && meta.settings.page_name, what: "Messages to your Facebook Page, and replies.",
      perms: ["pages_messaging, pages_manage_metadata, pages_show_list, pages_read_engagement.", "Customer messages need Advanced Access for pages_messaging (App Review and Business Verification).", "Replies are allowed within 24 hours of the customer's last message."],
      need: !cfg.meta ? ["META_APP_ID", "META_APP_SECRET"] : null,
      extra: cfg.meta ? `Webhook URL for the Meta app: ${base}/api/webhooks/meta${owner ? `, verify token: ${keys.meta_verify_token}` : ""}` : null },
    { key: "calendar", provider: "google_calendar", name: "Google Calendar", icon: "calendar", row: cal, configured: cfg.google,
      what: "Confirmed meetings become calendar events with invites to the client; moving or cancelling updates them.",
      perms: ["Google scope calendar.events (sensitive scope)."], need: !cfg.google ? ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] : null },
    { key: "meet", provider: null, name: "Google Meet", icon: "meet", row: cal, configured: cfg.google,
      what: "Meet links are made with the calendar event when a meeting's place is Google Meet.",
      perms: ["Uses the Google Calendar connection; nothing extra to connect."], need: !cfg.google ? ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"] : null },
    { key: "zoom", provider: "zoom", name: "Zoom", icon: "zoom", row: zoom, configured: cfg.zoom,
      what: "Confirmed Zoom meetings get a Zoom link; moving or cancelling updates Zoom.",
      perms: ["A Zoom General app (user-managed OAuth) with scopes meeting:write:meeting, meeting:update:meeting, meeting:delete:meeting, user:read:user."],
      need: !cfg.zoom ? ["ZOOM_CLIENT_ID", "ZOOM_CLIENT_SECRET"] : null },
    { key: "website", provider: null, name: "Website forms", icon: "globe", row: { status: cfg.website && lastInq ? "connected" : "disconnected", last_sync_at: lastInq && lastInq.received_at }, configured: cfg.website,
      what: "Every form on myscalemedia.com (quote, call, plan onboarding, meeting booking, contact) is stored here, with a client and an alert.",
      perms: ["No outside permission. The website sends each form to this dashboard, signed with a shared secret."],
      need: null,
      extra: lastInq ? null : `Waiting for the first form. In the website's Vercel project, set ADMIN_WEBHOOK_URL to ${base}/api/webhooks/website and WEBSITE_WEBHOOK_SECRET to the value shown in Settings, Website forms.` },
  ];
  return (
    <main className="page stack" style={{ gap: 16 }}>
      {sp.connected ? <div className="alert alert--good"><Icon name="checkCircle" />Connected. New messages will come in from now on.</div> : null}
      {sp.error ? <div className="alert alert--bad"><Icon name="alert" />{String(sp.error).slice(0, 300)}</div> : null}
      <p className="lead">Official sign-in (OAuth) only. Access tokens are encrypted and kept on the server; nobody can read them from the browser.</p>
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
              {c.row.last_sync_at ? <p className="intg__meta">{c.key === "website" ? "Last form" : "Last activity"}: {ago(c.row.last_sync_at).toLowerCase()}</p> : null}
              <details><summary className="intg__meta" style={{ cursor: "pointer" }}>Permissions it needs</summary><ul style={{ marginTop: 8 }}>{c.perms.map((p) => <li key={p}>{p}</li>)}</ul></details>
              {c.need ? <div className="intg__need">Not set up yet. Add in Netlify (Project configuration, Environment variables), then redeploy: {c.need.map((n, i) => <span key={n}>{i ? ", " : ""}<code>{n}</code></span>)}</div> : null}
              <IntegrationButtons provider={c.provider} status={c.row.status} configured={c.configured} canSync={c.canSync} name={c.name} />
            </section>
          );
        })}
      </div>
    </main>
  );
}
