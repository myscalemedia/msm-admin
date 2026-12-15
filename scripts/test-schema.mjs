// Checks supabase/migrations/0001_admin.sql in a local Postgres (PGlite), with a small stand-in for Supabase's
// auth schema and roles: the schema installs twice without errors, admins can use every table, anyone else
// (a signed-in non-admin, or the anonymous key) gets nothing, tokens stay unreadable, and the message trigger
// keeps unread counts right.   Run: node scripts/test-schema.mjs
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../supabase/migrations/0001_admin.sql", import.meta.url), "utf8");
const db = new PGlite();
let failed = 0;
const ok = (cond, label) => { console.log(`${cond ? "ok  " : "FAIL"} ${label}`); if (!cond) failed++; };
const as = async (role, sub, fn) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${sub || ""}', false);`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
};
const fails = async (p) => { try { await p; return false; } catch { return true; } };

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create publication supabase_realtime;
`);

await db.exec(sql);
ok(true, "schema installs");
await db.exec(sql);
ok(true, "schema installs a second time (safe to re-run)");

const A = "11111111-1111-1111-1111-111111111111", B = "22222222-2222-2222-2222-222222222222";
await db.exec(`insert into auth.users values ('${A}', 'owner@example.com'), ('${B}', 'stranger@example.com');
  insert into public.admin_users (user_id, email, role) values ('${A}', 'owner@example.com', 'owner');
  insert into public.clients (name, email) values ('Test Client', 'client@example.com');
  insert into public.integrations (provider, status) values ('gmail', 'connected');
  insert into public.integration_secrets (provider, payload) values ('gmail', 'encrypted');`);

ok((await as("authenticated", A, () => db.query("select * from public.clients"))).rows.length === 1, "admin sees clients");
ok(!(await fails(as("authenticated", A, () => db.query("insert into public.clients (name) values ('Second')")))), "admin can add a client");
ok((await as("authenticated", B, () => db.query("select * from public.clients"))).rows.length === 0, "signed-in non-admin sees no clients");
ok(await fails(as("authenticated", B, () => db.query("insert into public.clients (name) values ('Hack')"))), "non-admin cannot add a client");
ok((await as("authenticated", B, () => db.query("update public.clients set name = 'x' returning id"))).rows.length === 0, "non-admin cannot change a client");
ok(await fails(as("anon", "", () => db.query("select * from public.clients"))), "anonymous key cannot read clients");
ok(await fails(as("anon", "", () => db.query("select * from public.messages"))), "anonymous key cannot read messages");
ok(await fails(as("authenticated", A, () => db.query("select * from public.integration_secrets"))), "even an admin's browser cannot read stored tokens");
ok((await as("authenticated", A, () => db.query("select * from public.integrations"))).rows.length === 1, "admin sees integration status");
ok(await fails(as("authenticated", B, () => db.query(`insert into public.admin_users (user_id, email) values ('${B}', 'x')`))), "non-admin cannot make themself an admin");
ok(await fails(as("authenticated", A, () => db.query(`insert into public.admin_users (user_id, email) values ('${B}', 'x')`))), "admins are added only by the server");
ok((await as("authenticated", B, () => db.query("select * from public.admin_users"))).rows.length === 0, "non-admin cannot list admins");

// message trigger
const conv = (await db.query("insert into public.conversations (channel, external_id, contact_name) values ('gmail', 't1', 'Sara') returning id")).rows[0].id;
await db.query("insert into public.messages (conversation_id, channel, external_id, direction, body_text, sent_at) values ($1, 'gmail', 'm1', 'in', 'Hello   there', now() - interval '1 hour')", [conv]);
await db.query("insert into public.messages (conversation_id, channel, external_id, direction, body_text, sent_at) values ($1, 'gmail', 'm2', 'in', 'Second one', now())", [conv]);
let c = (await db.query("select unread_count, preview from public.conversations where id = $1", [conv])).rows[0];
ok(c.unread_count === 2 && c.preview === "Second one", `trigger counts unread (${c.unread_count}) and keeps the newest preview`);
await db.query("update public.messages set is_read = true where external_id = 'm2'");
c = (await db.query("select unread_count from public.conversations where id = $1", [conv])).rows[0];
ok(c.unread_count === 1, "marking read lowers the unread count");
ok(await fails(db.query("insert into public.messages (conversation_id, channel, external_id, direction) values ($1, 'gmail', 'm1', 'in')", [conv])), "the same Gmail message cannot be stored twice");
ok(await fails(db.query("insert into public.meetings (title, status) values ('x', 'maybe')")), "meeting status must be pending, confirmed, completed or cancelled");
ok(await fails(db.query("insert into public.clients (name, email) values ('Dup', 'CLIENT@example.com')")), "one client per email address (any letter case)");

const pub = (await db.query("select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by 1")).rows.map((r) => r.tablename);
ok(pub.includes("activity") && pub.includes("messages") && pub.includes("conversations"), `live updates on: ${pub.join(", ")}`);
ok((await db.query("select value from public.app_meta where key = 'schema_version'")).rows[0].value === "1", "schema version recorded");

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
