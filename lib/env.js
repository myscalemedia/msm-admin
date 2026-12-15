// Every setting the dashboard reads from environment variables (Vercel > Project > Settings > Environment Variables).
// Secrets live only here, on the server. Nothing in this file is ever sent to the browser.
import "server-only";

const v = (...names) => {
  for (const n of names) {
    const x = (process.env[n] || "").trim();
    if (x) return x;
  }
  return "";
};

export const env = {
  supabaseUrl: v("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"),
  // the public (anon / publishable) key: safe in the browser, Row Level Security protects the data
  supabaseAnonKey: v("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY"),
  supabaseServiceKey: v("SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"),
  dbUrl: v("POSTGRES_URL_NON_POOLING", "SUPABASE_DB_URL", "POSTGRES_URL"),
  adminEmails: v("ADMIN_EMAILS").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  appUrl: v("APP_URL").replace(/\/+$/, ""),
  timezone: v("APP_TIMEZONE") || "Asia/Karachi",
  tokenKey: v("TOKEN_ENCRYPTION_KEY"),
  google: {
    clientId: v("GOOGLE_CLIENT_ID"),
    clientSecret: v("GOOGLE_CLIENT_SECRET"),
    pubsubTopic: v("GMAIL_PUBSUB_TOPIC"),
    pushToken: v("GMAIL_PUSH_TOKEN"),
  },
  meta: {
    appId: v("META_APP_ID"),
    appSecret: v("META_APP_SECRET"),
    verifyToken: v("META_WEBHOOK_VERIFY_TOKEN"),
    configId: v("META_LOGIN_CONFIG_ID"),
    pageId: v("META_PAGE_ID"),
    version: v("META_GRAPH_VERSION") || "v24.0",
  },
  zoom: { clientId: v("ZOOM_CLIENT_ID"), clientSecret: v("ZOOM_CLIENT_SECRET") },
  websiteSecret: v("WEBSITE_WEBHOOK_SECRET"),
  vapid: { publicKey: v("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PUBLIC_KEY"), privateKey: v("VAPID_PRIVATE_KEY"), subject: v("VAPID_SUBJECT") },
  cronSecret: v("CRON_SECRET"),
  resendKey: v("RESEND_API_KEY"),
  mailFrom: v("MAIL_FROM"),
};

export const supabaseReady = () => Boolean(env.supabaseUrl && env.supabaseAnonKey && env.supabaseServiceKey);

// What the dashboard needs before anyone can sign in (names only, never values).
export function missingCore() {
  const out = [];
  if (!env.supabaseUrl) out.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!env.supabaseAnonKey) out.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!env.supabaseServiceKey) out.push("SUPABASE_SERVICE_ROLE_KEY");
  if (!env.tokenKey) out.push("TOKEN_ENCRYPTION_KEY");
  if (!env.adminEmails.length) out.push("ADMIN_EMAILS");
  if (!env.appUrl) out.push("APP_URL");
  return out;
}

// Which optional settings are present, for the Settings and Integrations pages (true/false only).
export function configStatus() {
  return {
    google: Boolean(env.google.clientId && env.google.clientSecret),
    gmailPush: Boolean(env.google.pubsubTopic && env.google.pushToken),
    meta: Boolean(env.meta.appId && env.meta.appSecret),
    metaWebhook: Boolean(env.meta.verifyToken && env.meta.appSecret),
    zoom: Boolean(env.zoom.clientId && env.zoom.clientSecret),
    website: Boolean(env.websiteSecret),
    push: Boolean(env.vapid.publicKey && env.vapid.privateKey),
    cron: Boolean(env.cronSecret),
    resend: Boolean(env.resendKey && env.mailFrom),
    tokens: Boolean(env.tokenKey),
  };
}
