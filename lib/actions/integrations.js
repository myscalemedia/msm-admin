"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "../auth";
import { record } from "../activity";
import { clearConnection, getIntegration, PROVIDERS } from "../integrations/store";
import { googleRevoke } from "../integrations/google";
import { stopGmailWatch, syncGmail, startGmailWatch } from "../integrations/gmail";
import { zoomRevoke } from "../integrations/zoom";
import { metaRevoke, syncMeta } from "../integrations/meta";

const NAMES = { gmail: "Gmail", google_calendar: "Google Calendar", zoom: "Zoom", meta: "Instagram and Facebook" };

export async function disconnectIntegration(provider) {
  await requireAdmin();
  if (!PROVIDERS.includes(provider)) return { error: "Unknown integration." };
  try {
    if (provider === "gmail") { await stopGmailWatch(); await googleRevoke("gmail"); }
    if (provider === "google_calendar") await googleRevoke("google_calendar");
    if (provider === "zoom") await zoomRevoke();
    if (provider === "meta") await metaRevoke();
  } catch (e) { console.error(`[${provider}] revoke`, e.message); }
  await clearConnection(provider);
  await record({ kind: "integration", title: `${NAMES[provider]} disconnected`, link: "/integrations", alert: false });
  revalidatePath("/", "layout");
  return { message: `${NAMES[provider]} is disconnected and its access was withdrawn.` };
}

export async function syncIntegration(provider) {
  await requireAdmin();
  try {
    if (provider === "gmail") {
      const r = await syncGmail();
      if ((await getIntegration("gmail")).settings?.watch_expires == null) await startGmailWatch().catch(() => null);
      revalidatePath("/", "layout");
      return { message: `Gmail synced: ${r.added} new message${r.added === 1 ? "" : "s"}.` };
    }
    if (provider === "meta") { const r = await syncMeta({ alert: true }); revalidatePath("/", "layout"); return { message: `Synced: ${r.stored} new message${r.stored === 1 ? "" : "s"}.` }; }
  } catch (e) { return { error: e.message }; }
  return { error: "Nothing to sync for this one." };
}
