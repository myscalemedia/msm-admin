// Meta webhooks (Messenger and Instagram). GET: Meta checks the verify token when you save the webhook.
// POST: new messages, signed with the app secret (X-Hub-Signature-256).
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { verifyMetaSignature, handleMetaWebhook } from "@/lib/integrations/meta";

export const maxDuration = 30;

export async function GET(request) {
  const u = new URL(request.url);
  if (u.searchParams.get("hub.mode") === "subscribe" && env.meta.verifyToken && safeEqual(u.searchParams.get("hub.verify_token"), env.meta.verifyToken))
    return new Response(u.searchParams.get("hub.challenge") || "", { status: 200, headers: { "Content-Type": "text/plain" } });
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request) {
  const raw = await request.text();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"))) return new Response("Bad signature", { status: 401 });
  try {
    const r = await handleMetaWebhook(JSON.parse(raw));
    return Response.json({ ok: true, ...r });
  } catch (e) {
    console.error("[meta webhook]", e.message);
    return Response.json({ ok: false }, { status: 200 }); // 200 so Meta does not switch the webhook off; the daily sync catches up
  }
}
