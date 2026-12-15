// Who is signed in, and whether they may use the dashboard.
// Only people in the admin_users table can. The first time someone whose email is in ADMIN_EMAILS signs in,
// the server adds them there (the first one becomes the owner). Public sign-up is switched off in Supabase.
import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { env, supabaseReady } from "./env";
import { supabaseServer } from "./supabase/server";
import { db } from "./supabase/admin";

const schemaMissing = (e) => e && (/does not exist|schema cache|Could not find the table/i.test(e.message || "") || ["42P01", "PGRST205"].includes(e.code));

export const getSession = cache(async () => {
  if (!supabaseReady()) return { state: "setup" };
  const sb = await supabaseServer();
  const { data, error: authError } = await sb.auth.getUser();
  const user = data?.user;
  if (authError || !user) return { state: "signed_out" };
  const { data: row, error } = await sb.from("admin_users").select("role, email").eq("user_id", user.id).maybeSingle();
  if (schemaMissing(error)) return { state: "schema", user };
  if (row) return { state: "admin", user, role: row.role, email: user.email, sb };
  const email = (user.email || "").toLowerCase();
  if (email && env.adminEmails.includes(email)) {
    const { count } = await db().from("admin_users").select("user_id", { count: "exact", head: true });
    const role = count ? "admin" : "owner";
    const { error: insErr } = await db().from("admin_users").upsert({ user_id: user.id, email: user.email, role });
    if (!insErr) return { state: "admin", user, role, email: user.email, sb };
  }
  return { state: "not_allowed", user };
});

// For pages and server actions: the signed-in admin, or a redirect to the sign-in page.
export async function requireAdmin() {
  const s = await getSession();
  if (s.state === "admin") return s;
  if (s.state === "not_allowed") redirect("/login?e=not-allowed");
  if (s.state === "setup" || s.state === "schema") redirect("/setup");
  redirect("/login");
}

// For route handlers: the admin, or null (answer 401).
export async function adminOrNull() {
  const s = await getSession();
  return s.state === "admin" ? s : null;
}
