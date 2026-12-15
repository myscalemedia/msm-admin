// Starts the official sign-in for an integration (admins only).
import { NextResponse } from "next/server";
import { adminOrNull } from "@/lib/auth";
import { configStatus } from "@/lib/env";
import { baseFromRequest } from "@/lib/base";
import { newOAuthState, OAUTH_COOKIE } from "@/lib/oauth";
import { PROVIDERS } from "@/lib/integrations/store";
import { googleAuthUrl } from "@/lib/integrations/google";
import { zoomAuthUrl } from "@/lib/integrations/zoom";
import { metaAuthUrl } from "@/lib/integrations/meta";

export async function GET(request, ctx) {
  const { provider } = await ctx.params;
  const base = baseFromRequest(request);
  if (!(await adminOrNull())) return NextResponse.redirect(new URL("/login", base));
  if (!PROVIDERS.includes(provider)) return NextResponse.redirect(new URL("/integrations?error=Unknown+integration", base));
  const cfg = configStatus();
  const ready = provider === "zoom" ? cfg.zoom : provider === "meta" ? cfg.meta : cfg.google;
  if (!ready || !cfg.tokens) return NextResponse.redirect(new URL("/integrations?error=" + encodeURIComponent("This integration is not set up yet: its keys are missing in Netlify (Project configuration, Environment variables)."), base));
  const { state, verifier, challenge, cookie } = await newOAuthState(provider);
  void verifier;
  const redirectUri = `${base}/api/integrations/${provider}/callback`;
  const url = provider === "zoom" ? zoomAuthUrl({ state, challenge, redirectUri }) : provider === "meta" ? metaAuthUrl({ state, redirectUri }) : googleAuthUrl(provider, { state, challenge, redirectUri });
  const res = NextResponse.redirect(url);
  res.cookies.set(OAUTH_COOKIE, cookie, { httpOnly: true, secure: base.startsWith("https"), sameSite: "lax", path: "/api/integrations", maxAge: 600 });
  return res;
}
