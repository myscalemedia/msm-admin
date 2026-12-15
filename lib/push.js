// Browser push notifications (Web Push with VAPID keys).
import "server-only";
import { sendNotification } from "web-push";
import { env } from "./env";
import { secrets } from "./secrets";
import { db } from "./db";

async function vapid() {
  const s = await secrets();
  return s.vapid_public && s.vapid_private ? { subject: env.appUrl || "https://admin.myscalemedia.com", publicKey: s.vapid_public, privateKey: s.vapid_private } : null;
}

export async function pushToAll(payload) {
  const vapidDetails = await vapid();
  if (!vapidDetails) return 0;
  const { data: subs } = await db().from("push_subscriptions").select("endpoint, p256dh, auth");
  let sent = 0;
  await Promise.all((subs || []).map(async (s) => {
    try {
      await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600, vapidDetails });
      sent++;
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) await db().from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("[push]", e && e.statusCode, e && e.body);
    }
  }));
  return sent;
}
