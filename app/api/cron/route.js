// Regular check (netlify/functions/check-inbox.mjs calls it): new Gmail mail and Instagram/Facebook messages, more
// of the old history while that import is not finished, and Gmail's push watch renewed before it runs out.
// Needs "Authorization: Bearer <cron key>" (the key the setup page made). Stays within about 22 seconds.
import { secrets } from "@/lib/secrets";
import { safeEqual } from "@/lib/crypto";
import { runChecks } from "@/lib/checks";

export const maxDuration = 60;

export async function GET(request) {
  const auth = request.headers.get("authorization") || "";
  const cronSecret = (await secrets()).cron_secret;
  if (!cronSecret || !safeEqual(auth, `Bearer ${cronSecret}`)) return new Response("Forbidden", { status: 403 });
  return Response.json({ ok: true, ...(await runChecks()) });
}
