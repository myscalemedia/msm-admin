// Who is signed in, and whether they may use the dashboard. Accounts live in admin_users (password hashed with
// scrypt). Signing in makes a random session token: the browser keeps it in an HttpOnly cookie, the database keeps
// only its SHA-256 (table sessions), for 30 days that renew while the dashboard is used.
import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { dbReady } from "./env";
import { db, query } from "./db";
import { schemaState, installSchema } from "./setup";

export const SESSION_COOKIE = "msm_session";
export const SESSION_DAYS = 30;

const scryptAsync = (pw, salt, n) => new Promise((ok, fail) => scrypt(pw, salt, 64, { N: n, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => (e ? fail(e) : ok(k))));

// "scrypt$16384$<salt>$<hash>", both base64url
export async function hashPassword(password) {
  const salt = randomBytes(16), n = 16384;
  return `scrypt$${n}$${salt.toString("base64url")}$${(await scryptAsync(password, salt, n)).toString("base64url")}`;
}

export async function verifyPassword(password, stored) {
  const [kind, n, salt, hash] = String(stored || "").split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = await scryptAsync(password, Buffer.from(salt, "base64url"), Number(n));
  return got.length === want.length && timingSafeEqual(got, want);
}

export const passwordProblem = (pw) => (String(pw || "").length < 10 ? "Use at least 10 characters." : String(pw).length > 200 ? "Use at most 200 characters." : null);
export const tokenHash = (token) => createHash("sha256").update(String(token)).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");

export async function clientIp() {
  const h = await headers();
  return (h.get("x-nf-client-connection-ip") || (h.get("x-forwarded-for") || "").split(",")[0] || h.get("x-real-ip") || "").trim().slice(0, 64);
}

// Starts a session for this browser (server actions only: they can set cookies).
export async function startSession(userId) {
  const token = newToken(), h = await headers();
  await query("insert into public.sessions (token_hash, user_id, expires_at, user_agent) values ($1, $2, now() + make_interval(days => $3), $4)",
    [tokenHash(token), userId, SESSION_DAYS, (h.get("user-agent") || "").slice(0, 200)]);
  const secure = (h.get("x-forwarded-proto") || "https").startsWith("https") && !/^localhost|^127\./.test(h.get("host") || "");
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: SESSION_DAYS * 86400 });
}

export async function endSession() {
  const store = await cookies(), token = store.get(SESSION_COOKIE)?.value;
  if (token) await query("delete from public.sessions where token_hash = $1", [tokenHash(token)]).catch(() => {});
  store.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
}

// Once per server start: if an update changed the tables, apply it (the schema is safe to re-run).
let schemaChecked = false;
async function keepSchemaCurrent() {
  if (schemaChecked) return;
  const st = await schemaState();
  if (st === "old") await installSchema();
  schemaChecked = st === "installed" || st === "old";
}

export const getSession = cache(async () => {
  if (!dbReady()) return { state: "setup" };
  try { await keepSchemaCurrent(); } catch (e) { console.error("[schema]", e.message); }
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return { state: "signed_out" };
  let rows;
  try {
    rows = await query(`select s.user_id, s.last_seen_at, a.email, a.role, a.name from public.sessions s
      join public.admin_users a on a.user_id = s.user_id where s.token_hash = $1 and s.expires_at > now()`, [tokenHash(token)]);
  } catch (e) {
    if (/does not exist/i.test(e.message || "")) return { state: "schema" };
    throw e;
  }
  const r = rows[0];
  if (!r) return { state: "signed_out" };
  // renew at most once an hour
  if (Date.now() - Date.parse(r.last_seen_at) > 3600e3) {
    query("update public.sessions set last_seen_at = now(), expires_at = now() + make_interval(days => $2) where token_hash = $1", [tokenHash(token), SESSION_DAYS]).catch(() => {});
  }
  return { state: "admin", user: { id: r.user_id, email: r.email }, role: r.role, email: r.email, name: r.name, sb: db() };
});

// For pages and server actions: the signed-in admin, or a redirect to the sign-in page.
export async function requireAdmin() {
  const s = await getSession();
  if (s.state === "admin") return s;
  if (s.state === "setup" || s.state === "schema") redirect("/setup");
  redirect("/login");
}

// For route handlers: the admin, or null (answer 401).
export async function adminOrNull() {
  const s = await getSession();
  return s.state === "admin" ? s : null;
}
