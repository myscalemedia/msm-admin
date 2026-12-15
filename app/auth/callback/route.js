// Links from Supabase emails (password reset) land here: the code becomes a session, then on to `next`.
import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { baseFromRequest, safeNext } from "@/lib/base";

export async function GET(request) {
  const url = new URL(request.url), base = baseFromRequest(request);
  const next = safeNext(url.searchParams.get("next"));
  const sb = await supabaseServer();
  const code = url.searchParams.get("code");
  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL(next, base));
  }
  const tokenHash = url.searchParams.get("token_hash"), type = url.searchParams.get("type");
  if (tokenHash && type) {
    const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(type === "recovery" ? "/reset-password" : next, base));
  }
  return NextResponse.redirect(new URL("/login?e=link", base));
}
