// Setup checks: is the database schema installed, and can the app install it.
import "server-only";
import postgres from "postgres";
import { env, supabaseReady } from "./env";
import { db } from "./supabase/admin";
import { SCHEMA_SQL } from "./schema.generated";

export async function schemaState() {
  if (!supabaseReady()) return "no_supabase";
  const { data, error } = await db().from("app_meta").select("value").eq("key", "schema_version").maybeSingle();
  if (error) return /does not exist|schema cache|Could not find/i.test(error.message) ? "missing" : `error: ${error.message}`;
  return data ? "installed" : "missing";
}

export async function adminCount() {
  const { count } = await db().from("admin_users").select("user_id", { count: "exact", head: true });
  return count || 0;
}

// Runs the schema through a direct database connection (POSTGRES_URL / SUPABASE_DB_URL). Safe to repeat.
export async function installSchema() {
  if (!env.dbUrl) throw new Error("No database connection string (POSTGRES_URL_NON_POOLING or SUPABASE_DB_URL). Run the SQL in Supabase > SQL Editor instead.");
  const sql = postgres(env.dbUrl, { max: 1, prepare: false, ssl: env.dbUrl.includes("localhost") ? false : "require", connect_timeout: 15, onnotice: () => {} });
  try {
    await sql.unsafe(SCHEMA_SQL);
    await sql.unsafe("notify pgrst, 'reload schema'");
  } finally {
    await sql.end({ timeout: 5 });
  }
}
