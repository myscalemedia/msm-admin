// Downloads a Gmail attachment through the server (admins only). Always as a download, never shown inline.
import { adminOrNull } from "@/lib/auth";
import { gmailAttachment } from "@/lib/integrations/gmail";

export async function GET(request) {
  if (!(await adminOrNull())) return new Response("Sign in first.", { status: 401 });
  const u = new URL(request.url);
  const m = u.searchParams.get("m") || "", a = u.searchParams.get("a") || "";
  const name = (u.searchParams.get("n") || "attachment").replace(/[^\w.\- ()]/g, "_").slice(0, 150) || "attachment";
  if (!/^[\w-]{6,64}$/.test(m) || !a || a.length > 2000) return new Response("Bad request", { status: 400 });
  try {
    const data = await gmailAttachment(m, a);
    return new Response(data, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    return new Response(`Could not get the file: ${e.message}`, { status: 502 });
  }
}
