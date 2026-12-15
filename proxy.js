// Runs before every page: anyone without a session cookie goes to /login, and the cookie's 30 days restart while
// the dashboard is used. (Pages check the session itself in the database; this is only the first gate.)
import { NextResponse } from "next/server";

const COOKIE = "msm_session";
const OPEN = ["/login", "/forgot-password", "/reset-password", "/setup"];

export function proxy(request) {
  const path = request.nextUrl.pathname;
  const open = OPEN.some((p) => path === p || path.startsWith(p + "/"));
  const token = request.cookies.get(COOKIE)?.value;
  if (!token) {
    if (open) return NextResponse.next();
    if (path.startsWith("/api/")) return NextResponse.json({ ok: false, message: "Sign in first." }, { status: 401 });
    const to = new URL("/login", request.url);
    if (path !== "/") to.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(to);
  }
  const res = NextResponse.next();
  if (request.method === "GET" && !path.startsWith("/api/")) {
    res.cookies.set(COOKIE, token, { httpOnly: true, secure: request.nextUrl.protocol === "https:", sameSite: "lax", path: "/", maxAge: 30 * 86400 });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|api/webhooks|api/cron|fonts/|sw\\.js|robots\\.txt|manifest\\.webmanifest|logo\\.webp|icon-192\\.png|apple-touch-icon\\.png|favicon\\.ico).*)"],
};
