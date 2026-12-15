import "server-only";
import { headers } from "next/headers";
import { env } from "./env";

// The dashboard's own address (APP_URL, else the address this request came to).
export async function baseUrl() {
  if (env.appUrl) return env.appUrl;
  const h = await headers();
  const host = (h.get("x-forwarded-host") || h.get("host") || "localhost:8600").split(",")[0].trim();
  const proto = (h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https")).split(",")[0].trim();
  return `${proto}://${host}`;
}
export const baseFromRequest = (req) => env.appUrl || new URL(req.url).origin;
// Only paths on this site, never another site
export const safeNext = (n) => (typeof n === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(n) ? n : "/");
