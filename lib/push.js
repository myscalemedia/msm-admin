// Browser push notifications (Web Push with VAPID keys).
import "server-only";
import { sendNotification } from "web-push";
import { env } from "./env";
import { db } from "./supabase/admin";

const vapid = () => (env.vapid.publicKey && env.vapid.privateKey
  ? { subject: env.vapid.subject || env.appUrl || "https://admin.myscalemedia.com", publicKey: env.vapid.publicKey, privateKey: env.vapid.privateKey }
  : null);

export async function pushToAll(payload) {
  const vapidDetails = vapid();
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
