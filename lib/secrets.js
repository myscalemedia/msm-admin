// The dashboard's own keys, made once on the setup page and kept in the database (table app_meta):
// - token_key: encrypts the Gmail / Meta / Zoom access tokens
// - website_secret: signs website forms (the website's WEBSITE_WEBHOOK_SECRET must be the same)
// - cron_secret: lets the scheduled sync call /api/cron
// - gmail_push_token, meta_verify_token: check that Google and Meta webhooks are really theirs
// - vapid_public / vapid_private: browser push notifications
// An environment variable with the old name (TOKEN_ENCRYPTION_KEY, WEBSITE_WEBHOOK_SECRET, ...) wins if set.
import "server-only";
import { randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
import { query } from "./db";

const ENV = {
  token_key: "TOKEN_ENCRYPTION_KEY",
  website_secret: "WEBSITE_WEBHOOK_SECRET",
  cron_secret: "CRON_SECRET",
  gmail_push_token: "GMAIL_PUSH_TOKEN",
  meta_verify_token: "META_WEBHOOK_VERIFY_TOKEN",
  vapid_public: "VAPID_PUBLIC_KEY",
  vapid_private: "VAPID_PRIVATE_KEY",
};
const KEYS = Object.keys(ENV);
const fromEnv = (k) => (process.env[ENV[k]] || "").trim();

let cache = null, cachedAt = 0;

// All keys ("" for any not made yet). Cached for a minute per server instance.
export async function secrets() {
  if (cache && Date.now() - cachedAt < 60000) return cache;
  const out = Object.fromEntries(KEYS.map((k) => [k, fromEnv(k)]));
  try {
    const rows = await query("select key, value from public.app_meta where key = any($1::text[])", [KEYS.map((k) => `secret.${k}`)]);
    for (const r of rows) {
      const k = r.key.slice(7);
      if (!out[k]) out[k] = r.value;
    }
  } catch {
    return out; // no database or no tables yet
  }
  cache = out;
  cachedAt = Date.now();
  return out;
}

// Makes any missing key. Never replaces one that exists (that would break stored tokens and the website link).
export async function ensureSecrets() {
  const have = new Set((await query("select key from public.app_meta where key like 'secret.%'")).map((r) => r.key.slice(7)));
  const make = {};
  const rand = () => randomBytes(32).toString("base64url");
  if (!have.has("token_key")) make.token_key = randomBytes(32).toString("hex");
  for (const k of ["website_secret", "cron_secret", "gmail_push_token", "meta_verify_token"]) if (!have.has(k)) make[k] = rand();
  if (!have.has("vapid_public") || !have.has("vapid_private")) {
    const v = generateVAPIDKeys();
    make.vapid_public = v.publicKey;
    make.vapid_private = v.privateKey;
  }
  for (const [k, value] of Object.entries(make)) {
    await query("insert into public.app_meta (key, value) values ($1, $2) on conflict (key) do nothing", [`secret.${k}`, value]);
  }
  cache = null;
  return Object.keys(make);
}
