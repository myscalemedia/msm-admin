// Runs before every page: refreshes the Supabase session cookie and sends anyone who is not signed in to /login.
// (Pages check again on the server that the person is an admin; this is only the first gate.)
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

const read = (...names) => names.map((n) => (process.env[n] || "").trim()).find(Boolean) || "";
const OPEN = ["/login", "/forgot-password", "/reset-password", "/auth", "/setup"];

export async function proxy(request) {
  // read at run time (not baked in at build time), so settings added in Vercel apply after a redeploy
  const url = read("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL");
  const key = read("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEY");
  const path = request.nextUrl.pathname;
  const open = OPEN.some((p) => path === p || path.startsWith(p + "/"));
  if (!url || !key) {
    // not set up yet: everything goes to the setup page
    if (open || path.startsWith("/api/")) return NextResponse.next();
    return NextResponse.redirect(new URL("/setup", request.url));
  }
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers || {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims && !open) {
    if (path.startsWith("/api/")) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
    const to = new URL("/login", request.url);
    if (path !== "/") to.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(to);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/webhooks|api/cron|fonts/|sw\\.js|robots\\.txt|manifest\\.webmanifest|logo\\.webp|icon-192\\.png|apple-touch-icon\\.png|favicon\\.ico).*)"],
};
