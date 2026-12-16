"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "../auth";
import { record } from "../activity";
import { saveKeys, clearKeys, KEY_FIELDS } from "../appkeys";
import { clearConnection, getIntegration, PROVIDERS } from "../integrations/store";
import { googleRevoke } from "../integrations/google";
import { stopGmailWatch, syncGmail, backfillGmail, startGmailWatch } from "../integrations/gmail";
import { zoomRevoke } from "../integrations/zoom";
import { metaRevoke, syncMeta, backfillMeta } from "../integrations/meta";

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
      const r = await syncGmail({ budgetMs: 15000 });
      if ((await getIntegration("gmail")).settings?.watch_expires == null) await startGmailWatch().catch(() => null);
      revalidatePath("/", "layout");
      return { message: r.first ? "Gmail connected: importing your mail now." : `Gmail checked: ${r.added} new message${r.added === 1 ? "" : "s"}.` };
    }
    if (provider === "meta") { const r = await syncMeta({ alert: true }); revalidatePath("/", "layout"); return { message: `Checked: ${r.stored} new message${r.stored === 1 ? "" : "s"}.` }; }
  } catch (e) { return { error: e.message }; }
  return { error: "Nothing to sync for this one." };
}

// One step of importing old mail or messages (about 15 seconds). The Integrations page calls it again and again
// while it is open, and the regular check also carries on, until everything is in.
export async function importHistoryStep(provider) {
  await requireAdmin();
  try {
    if (provider === "gmail") {
      const s = await backfillGmail({ budgetMs: 15000 });
      return { done: Boolean(s.done), count: s.threads || 0 };
    }
    if (provider === "meta") {
      const s = await backfillMeta({ budgetMs: 15000 });
      const parts = Object.values(s);
      return { done: parts.length > 0 && parts.every((p) => p.done || p.error), count: parts.reduce((a, p) => a + (p.conversations || 0), 0), error: parts.map((p) => p.error).filter(Boolean)[0] };
    }
  } catch (e) { return { error: e.message }; }
  return { error: "Unknown integration." };
}

// The owner pastes Google / Meta / Resend keys here (stored encrypted). Empty secret boxes keep what was saved.
export async function saveServiceKeys(group, _prev, formData) {
  const { role } = await requireAdmin();
  if (role !== "owner") return { error: "Only the owner can change keys." };
  if (!KEY_FIELDS[group]) return { error: "Unknown keys." };
  const values = Object.fromEntries(KEY_FIELDS[group].map((f) => [f, String(formData.get(f) || "").trim().slice(0, 500)]));
  const plain = Object.fromEntries(Object.entries(values).filter(([f]) => !/secret|apiKey/i.test(f))); // given back on error so the boxes keep them
  const fail = (error) => ({ error, values: plain });
  if (group === "google") {
    if (values.clientId && !/\.apps\.googleusercontent\.com$/.test(values.clientId)) return fail("The Client ID should end with .apps.googleusercontent.com.");
    if (values.pubsubTopic && !/^projects\/[a-z][a-z0-9-]{4,29}\/topics\/[A-Za-z][\w.~+%-]{2,254}$/.test(values.pubsubTopic)) return fail("The topic should look like projects/your-project-id/topics/gmail.");
  }
  if (group === "meta" && values.appId && !/^\d{5,20}$/.test(values.appId)) return fail("The Meta App ID is a number.");
  if (group === "resend" && values.from && !/@/.test(values.from)) return fail("The From address should look like My Scale Media <hello@myscalemedia.com>.");
  try { await saveKeys(group, values); } catch (e) { return fail(e.message); }
  if (group === "google" && values.pubsubTopic && (await getIntegration("gmail")).status !== "disconnected") {
    try { await startGmailWatch(); } catch (e) { revalidatePath("/", "layout"); return fail(`Saved, but Gmail could not start instant updates: ${e.message}`); }
  }
  revalidatePath("/", "layout");
  return { message: "Saved." };
}

export async function removeServiceKeys(group) {
  const { role } = await requireAdmin();
  if (role !== "owner") return { error: "Only the owner can change keys." };
  await clearKeys(group);
  revalidatePath("/", "layout");
  return { message: "Removed." };
}
