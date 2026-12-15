// Checks db/schema.sql in a local Postgres (PGlite): it installs twice without errors, the message trigger keeps
// unread counts right, and the rules on emails, statuses and sign-in rows hold.   Run: node scripts/test-schema.mjs
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const db = new PGlite();
let failed = 0;
const ok = (cond, label) => { console.log(`${cond ? "ok  " : "FAIL"} ${label}`); if (!cond) failed++; };
const fails = async (p) => { try { await p; return false; } catch { return true; } };

await db.exec(sql);
ok(true, "schema installs");
await db.exec(sql);
ok(true, "schema installs a second time (safe to re-run)");

// sign-in tables
const owner = (await db.query("insert into public.admin_users (email, role, password_hash) values ('owner@example.com', 'owner', 'x') returning user_id")).rows[0].user_id;
ok(await fails(db.query("insert into public.admin_users (email, password_hash) values ('OWNER@example.com', 'y')")), "one admin per email address (any letter case)");
ok(await fails(db.query("insert into public.admin_users (email, role, password_hash) values ('b@example.com', 'boss', 'y')")), "role must be owner or admin");
await db.query("insert into public.sessions (token_hash, user_id, expires_at) values ('h1', $1, now() + interval '1 day')", [owner]);
await db.query("insert into public.push_subscriptions (endpoint, user_id, p256dh, auth) values ('https://push.example/1', $1, 'k', 'a')", [owner]);
await db.query("delete from public.admin_users where user_id = $1", [owner]);
ok((await db.query("select count(*)::int as c from public.sessions")).rows[0].c === 0, "removing an admin signs out their browsers");
ok((await db.query("select count(*)::int as c from public.push_subscriptions")).rows[0].c === 0, "removing an admin removes their push subscriptions");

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
await db.query("insert into public.clients (name, email) values ('Test Client', 'client@example.com')");
ok(await fails(db.query("insert into public.clients (name, email) values ('Dup', 'CLIENT@example.com')")), "one client per email address (any letter case)");

ok((await db.query("select value from public.app_meta where key = 'schema_version'")).rows[0].value === "2", "schema version recorded");

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
