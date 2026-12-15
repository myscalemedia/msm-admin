// Daily job (vercel.json): catches up Gmail and Meta, renews Gmail's push watch. Vercel sends the CRON_SECRET.
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { getIntegration } from "@/lib/integrations/store";
import { syncGmail, startGmailWatch } from "@/lib/integrations/gmail";
import { syncMeta } from "@/lib/integrations/meta";

export const maxDuration = 60;

export async function GET(request) {
  const auth = request.headers.get("authorization") || "";
  if (!env.cronSecret || !safeEqual(auth, `Bearer ${env.cronSecret}`)) return new Response("Forbidden", { status: 403 });
  const out = {};
  const gmail = await getIntegration("gmail");
  if (gmail.status !== "disconnected") {
    try { out.gmail = await syncGmail(); } catch (e) { out.gmail = e.message; }
    const exp = gmail.settings && gmail.settings.watch_expires;
    if (env.google.pubsubTopic && (!exp || exp < Date.now() + 2 * 86400000)) { try { await startGmailWatch(); out.watch = "renewed"; } catch (e) { out.watch = e.message; } }
  }
  if ((await getIntegration("meta")).status !== "disconnected") { try { out.meta = await syncMeta({ alert: true }); } catch (e) { out.meta = e.message; } }
  return Response.json({ ok: true, ...out });
}
