// Connection status (integrations table, readable by admins) and tokens (integration_secrets, server only, encrypted).
import "server-only";
import { db, query } from "../db";
import { seal, unseal } from "../crypto";

export const PROVIDERS = ["gmail", "google_calendar", "zoom", "meta"];

export async function getIntegration(provider) {
  const { data } = await db().from("integrations").select("*").eq("provider", provider).maybeSingle();
  return data || { provider, status: "disconnected", settings: {} };
}

export async function getSecrets(provider) {
  const { data } = await db().from("integration_secrets").select("payload").eq("provider", provider).maybeSingle();
  if (!data) return null;
  try { return await unseal(data.payload); } catch (e) { console.error(`[${provider}] stored token unreadable:`, e.message); return null; }
}

export async function saveSecrets(provider, secrets) {
  const { error } = await db().from("integration_secrets").upsert({ provider, payload: await seal(secrets), updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function saveConnection(provider, { secrets, label, accountId, scopes = [], settings = {} }) {
  const { error } = await db().from("integrations").upsert({
    provider, status: "connected", account_label: label || null, account_id: accountId || null, scopes,
    settings, connected_at: new Date().toISOString(), last_error: null,
  });
  if (error) throw new Error(error.message);
  await saveSecrets(provider, secrets);
}

// Merges into the stored settings in one statement, so two updates at the same time do not undo each other.
export async function updateSettings(provider, patch) {
  await query("update public.integrations set settings = coalesce(settings, '{}'::jsonb) || $2::jsonb where provider = $1", [provider, patch]);
}

export async function markError(provider, message) {
  await db().from("integrations").update({ status: "error", last_error: String(message).slice(0, 300) }).eq("provider", provider);
}

export async function markSynced(provider) {
  await db().from("integrations").update({ last_sync_at: new Date().toISOString(), last_error: null, status: "connected" }).eq("provider", provider);
}

export async function clearConnection(provider) {
  await db().from("integration_secrets").delete().eq("provider", provider);
  await db().from("integrations").upsert({ provider, status: "disconnected", account_label: null, account_id: null, scopes: [], settings: {}, connected_at: null, last_error: null });
}

// Thrown when an integration is not connected, or its access was withdrawn.
const NAMES = { gmail: "Gmail", google_calendar: "Google Calendar", zoom: "Zoom", meta: "Instagram and Facebook" };
export class NotConnected extends Error {
  constructor(provider, msg) { super(msg || `${NAMES[provider] || provider} is not connected`); this.provider = provider; }
}
