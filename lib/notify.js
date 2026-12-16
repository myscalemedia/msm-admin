// Alerts for new client messages and inquiries, by email (on top of the bell and the phone/browser push).
// Who gets them and whether they are on is kept in app_meta "notify.settings"; what happened last time in
// "notify.last_email" and "notify.last_push", so the Settings page can show that alerts really go out.
import "server-only";
import { query } from "./db";
import { env } from "./env";
import { sendEmail, brandedHtml } from "./mail";
import { ALERT_HEADER, gmailAccount, gmailInsertAlert } from "./integrations/gmail";

// Kinds of activity that are a client getting in touch.
export const CLIENT_KINDS = new Set(["email", "instagram", "facebook", "inquiry", "meeting_request"]);
const HOURLY_CAP = 30; // at most this many alert emails an hour; past that, push and the bell still work

async function getMeta(key, fallback) {
  const [r] = await query("select value from public.app_meta where key = $1", [key]).catch(() => []);
  if (!r) return fallback;
  try { return JSON.parse(r.value); } catch { return fallback; }
}
export async function setMeta(key, value) {
  await query("insert into public.app_meta (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, updated_at = now()", [key, JSON.stringify(value)]);
}

// { email_on, emails } — emails empty means "every person who can sign in".
export async function alertSettings() {
  const s = await getMeta("notify.settings", {});
  return { email_on: s.email_on !== false, emails: Array.isArray(s.emails) ? s.emails : [] };
}
export async function saveAlertSettings({ email_on, emails }) {
  await setMeta("notify.settings", { email_on: Boolean(email_on), emails });
}
export const alertStatus = async () => ({ email: await getMeta("notify.last_email", null), push: await getMeta("notify.last_push", null) });
export const notePush = (sent, failed) => setMeta("notify.last_push", { at: new Date().toISOString(), sent, failed }).catch(() => {});

export async function alertRecipients() {
  const s = await alertSettings();
  if (s.emails.length) return s.emails;
  return (await query("select email from public.admin_users where password_hash not like 'locked$%' order by created_at")).map((r) => r.email);
}

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
export const parseEmails = (text) => [...new Set(String(text || "").split(/[\s,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
export const validEmail = (s) => EMAIL_RE.test(s) && s.length <= 200;

async function underCap() {
  const w = await getMeta("notify.window", null);
  const now = Date.now();
  if (!w || now - w.start > 3600000) { await setMeta("notify.window", { start: now, count: 1 }); return true; }
  if (w.count >= HOURLY_CAP) return false;
  await setMeta("notify.window", { start: w.start, count: w.count + 1 });
  return true;
}

// Sends one alert email to every recipient. For a new Gmail email, the Gmail account itself is skipped: the
// email is already in that inbox and the Gmail app shows it. Never throws; the result is stored and returned.
export async function emailAlert({ kind, title, body, link, test = false }) {
  try {
    const s = await alertSettings();
    if (!s.email_on && !test) return { skipped: "off" };
    let to = await alertRecipients();
    const inbox = String((await gmailAccount().catch(() => null)) || "").toLowerCase();
    if (kind === "email") to = to.filter((a) => a.toLowerCase() !== inbox);
    if (!to.length) return { skipped: "nobody" };
    if (!test && !(await underCap())) return { skipped: "cap" };
    const url = `${env.appUrl || ""}${link || "/"}`;
    const text = `${title}\n\n${body || ""}\n\nOpen it in the dashboard: ${url}\n\n(You get this because email alerts are on in the dashboard's Settings.)`;
    const html = brandedHtml(title, [body || "", "Open it in the dashboard to read the whole conversation and reply."].filter(Boolean), [["Open", url]]);
    const sent = [], failed = [];
    for (const addr of to) {
      try {
        const headers = { [ALERT_HEADER]: "1" };
        // to the connected Gmail itself: placed in the inbox as new mail (an email to yourself would not ring)
        if (inbox && addr.toLowerCase() === inbox) await gmailInsertAlert({ subject: title, text, html, headers });
        else await sendEmail({ to: addr, subject: title, text, html, headers });
        sent.push(addr);
      }
      catch (e) { failed.push(`${addr}: ${e.message}`); }
    }
    const result = { at: new Date().toISOString(), title: title.slice(0, 120), sent: sent.length, error: failed.length ? failed.join("; ").slice(0, 300) : null };
    await setMeta("notify.last_email", result).catch(() => {});
    return result;
  } catch (e) {
    const result = { at: new Date().toISOString(), title: String(title).slice(0, 120), sent: 0, error: e.message.slice(0, 300) };
    await setMeta("notify.last_email", result).catch(() => {});
    console.error("[alert email]", e.message);
    return result;
  }
}
