// Once a day (04:00 UTC = 09:00 in Pakistan): asks the dashboard to catch up Gmail and Meta and renew Gmail's
// push watch. It reads the cron key from the database and calls /api/cron with it.
import postgres from "postgres";

export default async () => {
  const dbUrl = ["NETLIFY_DB_URL", "NETLIFY_DATABASE_URL", "NETLIFY_DATABASE_URL_UNPOOLED", "DATABASE_URL"].map((n) => (process.env[n] || "").trim()).find(Boolean);
  const site = (process.env.APP_URL || process.env.URL || "").replace(/\/+$/, "");
  if (!dbUrl || !site) return new Response("Not set up", { status: 200 });
  const sql = postgres(dbUrl, { max: 1, prepare: false, ssl: "require", connect_timeout: 15, onnotice: () => {} });
  let key = "";
  try {
    const rows = await sql`select value from public.app_meta where key = 'secret.cron_secret'`;
    key = (process.env.CRON_SECRET || "").trim() || (rows[0] && rows[0].value) || "";
  } catch (e) {
    console.log("[daily-sync] no tables yet:", e.message);
  } finally {
    await sql.end({ timeout: 5 });
  }
  if (!key) return new Response("No cron key yet", { status: 200 });
  const res = await fetch(`${site}/api/cron`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(25000) }).catch((e) => ({ ok: false, status: e.message }));
  console.log("[daily-sync]", res.status);
  return new Response("ok");
};

export const config = { schedule: "0 4 * * *" };
