// Phone and browser push notifications (Web Push with VAPID keys).
import "server-only";
import { sendNotification } from "web-push";
import { env } from "./env";
import { secrets } from "./secrets";
import { db } from "./db";

async function vapid() {
  const s = await secrets();
  // Push services require an https: (or mailto:) contact; a local http address would make every send fail.
  const subject = /^https:\/\//.test(env.appUrl) ? env.appUrl : "https://www.myscalemedia.com";
  return s.vapid_public && s.vapid_private ? { subject, publicKey: s.vapid_public, privateKey: s.vapid_private } : null;
}

// Sends to every subscribed phone and browser. A phone that is off gets it when it comes back (kept up to a day).
// Subscriptions the browser has given up (404/410) are removed. Returns how many were sent.
export async function pushToAll(payload, { only } = {}) {
  const vapidDetails = await vapid();
  if (!vapidDetails) return 0;
  let q = db().from("push_subscriptions").select("endpoint, p256dh, auth");
  if (only) q = q.eq("endpoint", only);
  const { data: subs } = await q;
  let sent = 0, failed = 0;
  await Promise.all((subs || []).map(async (s) => {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 86400, urgency: "high", vapidDetails, timeout: 10000 });
      sent++;
    } catch (e) {
      failed++;
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await db().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("[push]", e && e.statusCode, e && (e.body || e.message));
    }
  }));
  if ((subs || []).length) {
    const { notePush } = await import("./notify");
    await notePush(sent, failed);
  }
  return sent;
}
