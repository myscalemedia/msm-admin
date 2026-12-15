// Google Pub/Sub push: Gmail says something changed in the inbox; fetch what is new.
// The push subscription URL must end with ?token=<GMAIL_PUSH_TOKEN>.
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { syncGmail } from "@/lib/integrations/gmail";

export const maxDuration = 60;

export async function POST(request) {
  const token = new URL(request.url).searchParams.get("token");
  if (!env.google.pushToken || !safeEqual(token, env.google.pushToken)) return new Response("Forbidden", { status: 403 });
  try { await syncGmail(); }
  catch (e) { console.error("[gmail push]", e.message); }
  return new Response(null, { status: 204 });
}
