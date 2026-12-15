// Settings the dashboard reads from environment variables (Netlify > Project configuration > Environment variables).
// Nothing in this file is ever sent to the browser. The dashboard's own generated keys (encryption, website,
// cron, push) are not here: the setup page makes them and keeps them in the database (see lib/secrets.js).
import "server-only";

// Where the database address may come from, in order.
export const DB_VARS = ["NETLIFY_DB_URL", "NETLIFY_DATABASE_URL", "NETLIFY_DATABASE_URL_UNPOOLED", "DATABASE_URL"];

const v = (...names) => {
  for (const n of names) {
    const x = (process.env[n] || "").trim();
    if (x) return x;
  }
  return "";
};

export const env = {
  // Netlify Database sets NETLIFY_DB_URL by itself. NETLIFY_DATABASE_URL comes from Netlify's older Neon
  // extension. DATABASE_URL is for running elsewhere.
  dbUrl: v(...DB_VARS),
  // APP_URL if set, else the site's main address that Netlify provides (URL).
  appUrl: v("APP_URL", "URL").replace(/\/+$/, ""),
  // Optional: only these emails may create the owner account on the setup page.
  adminEmails: v("ADMIN_EMAILS").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  // Optional: a private code that lets the owner reset a password from /forgot-password without email.
  resetCode: v("RESET_CODE"),
  timezone: v("APP_TIMEZONE") || "Asia/Karachi",
  google: {
    clientId: v("GOOGLE_CLIENT_ID"),
    clientSecret: v("GOOGLE_CLIENT_SECRET"),
    pubsubTopic: v("GMAIL_PUBSUB_TOPIC"),
  },
  meta: {
    appId: v("META_APP_ID"),
    appSecret: v("META_APP_SECRET"),
    configId: v("META_LOGIN_CONFIG_ID"),
    pageId: v("META_PAGE_ID"),
    version: v("META_GRAPH_VERSION") || "v24.0",
  },
  zoom: { clientId: v("ZOOM_CLIENT_ID"), clientSecret: v("ZOOM_CLIENT_SECRET") },
  resendKey: v("RESEND_API_KEY"),
  mailFrom: v("MAIL_FROM"),
};

export const dbReady = () => Boolean(env.dbUrl);

// Which optional settings are present, for the Settings and Integrations pages (true/false only).
export function configStatus() {
  return {
    google: Boolean(env.google.clientId && env.google.clientSecret),
    gmailPush: Boolean(env.google.pubsubTopic),
    meta: Boolean(env.meta.appId && env.meta.appSecret),
    metaWebhook: Boolean(env.meta.appSecret),
    zoom: Boolean(env.zoom.clientId && env.zoom.clientSecret),
    website: true,
    push: true,
    cron: true,
    resend: Boolean(env.resendKey && env.mailFrom),
    tokens: true,
  };
}
