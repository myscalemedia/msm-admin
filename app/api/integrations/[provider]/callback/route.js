// Where Google, Meta and Zoom send the admin back after they allow access. Checks the state, swaps the code for
// tokens (stored encrypted), runs a first sync, and returns to the Integrations page.
import { NextResponse } from "next/server";
import { adminOrNull } from "@/lib/auth";
import { baseFromRequest } from "@/lib/base";
import { readOAuthState, OAUTH_COOKIE } from "@/lib/oauth";
import { record } from "@/lib/activity";
import { PROVIDERS, saveConnection } from "@/lib/integrations/store";
import { googleExchange } from "@/lib/integrations/google";
import { syncGmail, startGmailWatch } from "@/lib/integrations/gmail";
import { zoomExchange } from "@/lib/integrations/zoom";
import { metaExchange, syncMeta } from "@/lib/integrations/meta";

export const maxDuration = 60;
const NAMES = { gmail: "Gmail", google_calendar: "Google Calendar", zoom: "Zoom", meta: "Instagram and Facebook" };

export async function GET(request, ctx) {
  const { provider } = await ctx.params;
  const base = baseFromRequest(request), url = new URL(request.url);
  const back = (q) => {
    const res = NextResponse.redirect(new URL(`/integrations?${q}`, base));
    res.cookies.set(OAUTH_COOKIE, "", { path: "/api/integrations", maxAge: 0 });
    return res;
  };
  if (!(await adminOrNull())) return NextResponse.redirect(new URL("/login", base));
  if (!PROVIDERS.includes(provider)) return back("error=Unknown+integration");
  const st = await readOAuthState(request.cookies.get(OAUTH_COOKIE)?.value, provider, url.searchParams.get("state"));
  if (!st) return back("error=" + encodeURIComponent("The sign-in expired or did not match. Please try Connect again."));
  if (url.searchParams.get("error")) return back("error=" + encodeURIComponent(`${NAMES[provider]} access was not given (${url.searchParams.get("error_description") || url.searchParams.get("error")}).`));
  const code = url.searchParams.get("code");
  if (!code) return back("error=No+code+came+back");
  const redirectUri = `${base}/api/integrations/${provider}/callback`;
  try {
    let label = "";
    if (provider === "gmail" || provider === "google_calendar") {
      const r = await googleExchange(code, st.verifier, redirectUri);
      const need = provider === "gmail" ? "gmail.modify" : "calendar.events";
      if (!r.scopes.some((s) => s.endsWith(need))) throw new Error(`Google did not give the ${need} permission. Connect again and tick every box.`);
      if (!r.secrets.refresh_token) throw new Error("Google did not give lasting access. Remove the app at myaccount.google.com/permissions, then connect again.");
      await saveConnection(provider, { secrets: r.secrets, label: r.email, accountId: r.sub, scopes: r.scopes });
      label = r.email;
      if (provider === "gmail") {
        await syncGmail({ alert: false }).catch((e) => console.error("[gmail] first sync", e.message));
        await startGmailWatch().catch((e) => console.error("[gmail] watch", e.message));
      }
    } else if (provider === "zoom") {
      const r = await zoomExchange(code, st.verifier, redirectUri);
      await saveConnection("zoom", { secrets: r.secrets, label: r.email, accountId: r.id, scopes: r.scopes });
      label = r.email;
    } else {
      const r = await metaExchange(code, redirectUri);
      await saveConnection("meta", { secrets: r.secrets, label: r.label, accountId: r.accountId, scopes: r.scopes, settings: r.settings });
      label = r.label;
      await syncMeta({ alert: false }).catch((e) => console.error("[meta] first sync", e.message));
    }
    await record({ kind: "integration", title: `${NAMES[provider]} connected`, body: label, link: "/integrations", alert: false });
    return back(`connected=${provider}`);
  } catch (e) {
    console.error(`[${provider}] connect`, e.message);
    return back("error=" + encodeURIComponent(`${NAMES[provider]}: ${e.message}`.slice(0, 280)));
  }
}
