// Runs every 10 minutes on Netlify. Every CHECK_EVERY_MINUTES (default: 720 (twice a day) with Netlify Database,
// which bills every hour it is awake and on the Free plan stops after 48 hours a month; 10 with any other database) it asks the dashboard to check Gmail, Instagram and
// Facebook for anything new, carry on importing old mail, and renew Gmail's push watch. New mail and messages
// normally arrive at once through Gmail push and Meta webhooks; this is the safety net.
import postgres from "postgres";

const DB_VARS = ["DATABASE_URL", "NETLIFY_DB_URL", "NETLIFY_DATABASE_URL", "NETLIFY_DATABASE_URL_UNPOOLED"];

export function intervalMinutes(env = process.env) {
  const set = Number(env.CHECK_EVERY_MINUTES);
  if (set >= 10) return set;
  return !(env.DATABASE_URL || "").trim() && (env.NETLIFY_DB_URL || "").trim() ? 720 : 10; // Netlify Database bills by the hour
}
// true on the runs that should do the work (the schedule fires every 10 minutes)
export const dueNow = (now = Date.now(), minutes = intervalMinutes()) => Math.round(now / 600000) % Math.max(1, Math.round(minutes / 10)) === 0;

export default async () => {
  if (!dueNow()) return new Response("Not this time");
  const dbUrl = DB_VARS.map((n) => (process.env[n] || "").trim()).find(Boolean);
  const site = (process.env.APP_URL || process.env.URL || "").replace(/\/+$/, "");
  if (!dbUrl || !site) return new Response("Not set up", { status: 200 });
  let key = (process.env.CRON_SECRET || "").trim();
  if (!key) {
    const sql = postgres(dbUrl, { max: 1, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(dbUrl) ? false : "require", connect_timeout: 15, onnotice: () => {} });
    try {
      const rows = await sql`select value from public.app_meta where key = 'secret.cron_secret'`;
      key = (rows[0] && rows[0].value) || "";
    } catch (e) {
      console.log("[check-inbox] no tables yet:", e.message);
    } finally {
      await sql.end({ timeout: 5 });
    }
  }
  if (!key) return new Response("No cron key yet", { status: 200 });
  const res = await fetch(`${site}/api/cron`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(28000) }).catch((e) => ({ ok: false, status: e.message, text: async () => "" }));
  console.log("[check-inbox]", res.status, (await res.text().catch(() => "")).slice(0, 300));
  return new Response("ok");
};

export const config = { schedule: "*/10 * * * *" };
