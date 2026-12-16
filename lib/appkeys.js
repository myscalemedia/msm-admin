// Keys for outside services (Google, Meta, Resend). The owner pastes them on the Integrations page; they are
// stored encrypted in the database (app_meta, "keys.<group>"), so no Netlify environment variable or redeploy is
// needed. An environment variable with the same meaning still wins if it is set.
import "server-only";
import { query } from "./db";
import { seal, unseal } from "./crypto";
import { env } from "./env";

// Fields per group; the ones in SECRET are never sent back to the browser.
export const KEY_FIELDS = {
  google: ["clientId", "clientSecret", "pubsubTopic"],
  meta: ["appId", "appSecret", "configId"],
  resend: ["apiKey", "from"],
};
const SECRET = new Set(["clientSecret", "appSecret", "apiKey"]);
const ENV_OF = {
  google: { clientId: "GOOGLE_CLIENT_ID", clientSecret: "GOOGLE_CLIENT_SECRET", pubsubTopic: "GMAIL_PUBSUB_TOPIC" },
  meta: { appId: "META_APP_ID", appSecret: "META_APP_SECRET", configId: "META_LOGIN_CONFIG_ID" },
  resend: { apiKey: "RESEND_API_KEY", from: "MAIL_FROM" },
};
const fromEnv = (g, f) => (process.env[ENV_OF[g][f]] || "").trim();

let cache = null, cachedAt = 0;

async function stored() {
  if (cache && Date.now() - cachedAt < 60000) return cache;
  const out = {};
  try {
    const rows = await query("select key, value from public.app_meta where key like 'keys.%'");
    for (const r of rows) {
      try { out[r.key.slice(5)] = await unseal(r.value); } catch (e) { console.error("[keys] unreadable", r.key, e.message); }
    }
  } catch {
    return out; // no tables yet
  }
  cache = out;
  cachedAt = Date.now();
  return out;
}

// Every key, from the environment first, then from what the owner saved.
export async function appKeys() {
  const s = await stored();
  const pick = (g) => Object.fromEntries(KEY_FIELDS[g].map((f) => [f, fromEnv(g, f) || String((s[g] && s[g][f]) || "").trim()]));
  return {
    google: pick("google"),
    meta: { ...pick("meta"), pageId: env.meta.pageId, version: env.meta.version },
    resend: pick("resend"),
  };
}

// Saves one group. A secret field left empty keeps the value already saved. Returns the fields now set.
export async function saveKeys(group, values) {
  if (!KEY_FIELDS[group]) throw new Error("Unknown key group");
  const cur = (await stored())[group] || {};
  const next = {};
  for (const f of KEY_FIELDS[group]) {
    const v = String(values[f] ?? "").trim();
    next[f] = v || (SECRET.has(f) ? cur[f] || "" : "");
  }
  await query("insert into public.app_meta (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, updated_at = now()", [`keys.${group}`, await seal(next)]);
  cache = null;
  return next;
}

export async function clearKeys(group) {
  await query("delete from public.app_meta where key = $1", [`keys.${group}`]);
  cache = null;
}

// What the pages may show: plain fields as they are, secrets only as "set" / "not set", and where each came from.
export async function keysForDisplay() {
  const s = await stored();
  const out = {};
  for (const g of Object.keys(KEY_FIELDS)) {
    out[g] = {};
    for (const f of KEY_FIELDS[g]) {
      const e = fromEnv(g, f), d = String((s[g] && s[g][f]) || "");
      out[g][f] = { set: Boolean(e || d), from: e ? "env" : d ? "dashboard" : null, value: SECRET.has(f) ? null : e || d };
    }
  }
  return out;
}

// Which services are ready (true/false only), for the Settings and Integrations pages.
export async function keyStatus() {
  const k = await appKeys();
  return {
    google: Boolean(k.google.clientId && k.google.clientSecret),
    gmailPush: Boolean(k.google.pubsubTopic),
    meta: Boolean(k.meta.appId && k.meta.appSecret),
    metaWebhook: Boolean(k.meta.appSecret),
    zoom: Boolean(env.zoom.clientId && env.zoom.clientSecret),
    resend: Boolean(k.resend.apiKey && k.resend.from),
    website: true, push: true, cron: true, tokens: true,
  };
}
