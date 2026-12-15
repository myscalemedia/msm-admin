// Browser push subscriptions for the signed-in admin. POST saves this browser, DELETE removes it, PUT sends a test.
import { adminOrNull } from "@/lib/auth";
import { pushToAll } from "@/lib/push";

const bad = (message, status = 400) => Response.json({ ok: false, message }, { status });

export async function POST(request) {
  const a = await adminOrNull();
  if (!a) return bad("Sign in first.", 401);
  const b = await request.json().catch(() => null);
  const endpoint = b && b.endpoint, keys = (b && b.keys) || {};
  if (typeof endpoint !== "string" || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !keys.p256dh || !keys.auth) return bad("Invalid subscription.");
  const { error } = await a.sb.from("push_subscriptions").upsert({ endpoint, user_id: a.user.id, p256dh: String(keys.p256dh).slice(0, 200), auth: String(keys.auth).slice(0, 100), user_agent: (request.headers.get("user-agent") || "").slice(0, 200) });
  if (error) return bad(error.message, 500);
  return Response.json({ ok: true });
}

export async function DELETE(request) {
  const a = await adminOrNull();
  if (!a) return bad("Sign in first.", 401);
  const b = await request.json().catch(() => null);
  if (b && typeof b.endpoint === "string") await a.sb.from("push_subscriptions").delete().eq("endpoint", b.endpoint);
  return Response.json({ ok: true });
}

export async function PUT() {
  const a = await adminOrNull();
  if (!a) return bad("Sign in first.", 401);
  const sent = await pushToAll({ title: "Test notification", body: "Browser notifications work.", link: "/settings" });
  return sent ? Response.json({ ok: true, sent }) : bad("No browser is subscribed, or the VAPID keys are missing.", 500);
}
