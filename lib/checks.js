// The regular check, shared by /api/cron (Netlify's schedule) and the dashboard's own buttons.
import "server-only";
import { appKeys } from "./appkeys";
import { getIntegration } from "./integrations/store";
import { syncGmail, backfillGmail, startGmailWatch } from "./integrations/gmail";
import { syncMeta, backfillMeta } from "./integrations/meta";

// New mail and messages first (with alerts), then Gmail's watch, then as much old history as the time allows.
export async function runChecks({ budgetMs = 22000 } = {}) {
  const deadline = Date.now() + budgetMs, left = () => deadline - Date.now();
  const out = {};
  const gmail = await getIntegration("gmail");
  const meta = await getIntegration("meta");
  if (gmail.status !== "disconnected") {
    try { out.gmail = await syncGmail({ budgetMs: Math.min(12000, left()) }); } catch (e) { out.gmail = e.message; }
    const exp = gmail.settings && gmail.settings.watch_expires;
    if ((await appKeys()).google.pubsubTopic && (!exp || exp < Date.now() + 2 * 86400000)) {
      try { await startGmailWatch(); out.watch = "renewed"; } catch (e) { out.watch = e.message; }
    }
  }
  if (meta.status !== "disconnected") { try { out.meta = await syncMeta({ alert: true }); } catch (e) { out.meta = e.message; } }
  // spare time: carry on importing old history
  if (gmail.status !== "disconnected" && !(gmail.settings && gmail.settings.backfill && gmail.settings.backfill.done) && left() > 6000) {
    try { out.gmailHistory = await backfillGmail({ budgetMs: left() - 1000 }); } catch (e) { out.gmailHistory = e.message; }
  }
  const bm = (meta.settings && meta.settings.backfill_meta) || {};
  if (meta.status !== "disconnected" && !(bm.facebook && bm.facebook.done && (!meta.settings.ig_id || (bm.instagram && bm.instagram.done))) && left() > 6000) {
    try { out.metaHistory = await backfillMeta({ budgetMs: left() - 1000 }); } catch (e) { out.metaHistory = e.message; }
  }
  return out;
}
