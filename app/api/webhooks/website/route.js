// POST from the website's form handler (signed). Answers quickly; the website does not wait on the result.
import { verifyWebsiteSignature, ingestWebsiteForm } from "@/lib/website";
import { supabaseReady } from "@/lib/env";

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  if (!supabaseReady()) return json({ ok: false, message: "Dashboard not set up" }, 503);
  const raw = await request.text();
  if (raw.length > 100000) return json({ ok: false, message: "Too large" }, 413);
  if (!verifyWebsiteSignature(raw, request.headers.get("x-msm-signature"))) return json({ ok: false, message: "Bad signature" }, 401);
  let payload;
  try { payload = JSON.parse(raw); } catch { return json({ ok: false, message: "Invalid JSON" }, 400); }
  try {
    const r = await ingestWebsiteForm(payload);
    return json({ ok: true, ...r });
  } catch (e) {
    console.error("[website webhook]", e.message);
    return json({ ok: false, message: e.message.startsWith("Invalid") ? e.message : "Could not store" }, e.message.startsWith("Invalid") ? 400 : 500);
  }
}
