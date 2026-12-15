// Live updates for the open dashboard (components/Live.js asks every 20 seconds while the tab is visible).
// Answers a short fingerprint of what changed, plus any new alerts since the last check.
import { adminOrNull } from "@/lib/auth";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!(await adminOrNull())) return Response.json({ ok: false }, { status: 401 });
  const since = new URL(request.url).searchParams.get("since");
  const [f] = await query(`select
      (select max(created_at) from public.activity) as a,
      (select coalesce(sum(unread_count), 0)::int from public.conversations) as u,
      (select max(last_message_at) from public.conversations) as c,
      (select max(updated_at) from public.meetings) as m,
      (select count(*)::int from public.website_inquiries where status = 'new') as i,
      (select max(updated_at) from public.integrations) as g,
      (select count(*)::int from public.activity where alert and read_at is null) as r`);
  const stamp = [f.a, f.u, f.c, f.m, f.i, f.g, f.r].join("|");
  const alerts = since && !Number.isNaN(Date.parse(since))
    ? await query("select id, kind, title, body, link, created_at from public.activity where alert and created_at > $1 order by created_at desc limit 3", [new Date(since).toISOString()])
    : [];
  return Response.json({ ok: true, stamp, now: new Date().toISOString(), alerts }, { headers: { "Cache-Control": "no-store" } });
}
