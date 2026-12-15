// Setup checks: is there a database, are its tables installed (and current), and is there an owner yet.
import "server-only";
import { dbReady } from "./env";
import { pg, query, forgetMeta } from "./db";
import { ensureSecrets } from "./secrets";
import { SCHEMA_SQL, SCHEMA_VERSION } from "./schema.generated";

// "no_db" | "missing" | "old" | "installed" | "error: …"
export async function schemaState() {
  if (!dbReady()) return "no_db";
  try {
    const rows = await query("select value from public.app_meta where key = 'schema_version'");
    if (!rows.length) return "missing";
    return rows[0].value === SCHEMA_VERSION ? "installed" : "old";
  } catch (e) {
    return /does not exist/i.test(e.message || "") ? "missing" : `error: ${e.message}`;
  }
}

export async function adminCount() {
  return (await query("select count(*)::int as c from public.admin_users"))[0].c;
}

// Creates or updates the tables (safe to repeat) and makes the dashboard's own keys if they are missing.
export async function installSchema() {
  await pg().unsafe(SCHEMA_SQL);
  forgetMeta();
  await ensureSecrets();
}
