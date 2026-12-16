// Google Pub/Sub push: Gmail says something changed in the inbox; fetch what is new.
// The push subscription URL must end with ?token=<the Gmail push token shown on the Integrations page>.
import { secrets } from "@/lib/secrets";
import { safeEqual } from "@/lib/crypto";
import { syncGmail } from "@/lib/integrations/gmail";
import { updateSettings } from "@/lib/integrations/store";

export const maxDuration = 60;

export async function POST(request) {
  const token = new URL(request.url).searchParams.get("token");
  const pushToken = (await secrets()).gmail_push_token;
  if (!pushToken || !safeEqual(token, pushToken)) return new Response("Forbidden", { status: 403 });
  try { await updateSettings("gmail", { last_push_at: new Date().toISOString() }); await syncGmail(); }
  catch (e) { console.error("[gmail push]", e.message); }
  return new Response(null, { status: 204 });
}
