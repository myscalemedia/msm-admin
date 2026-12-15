// Facebook Page Messenger and Instagram Business messages, through one Meta app (Facebook Login for Business).
// Messenger Platform: https://developers.facebook.com/docs/messenger-platform
// Instagram messaging: https://developers.facebook.com/docs/messenger-platform/instagram
//
// Facebook Login returns a user token; it is swapped for a long-lived one, and the Page token taken from it does not
// expire. The Page is then subscribed to this app's webhook, so new messages arrive at /api/webhooks/meta.
import "server-only";
import { env } from "../env";
import { hmacHex, safeEqual } from "../crypto";
import { getIntegration, getSecrets, markError, markSynced, NotConnected } from "./store";
import { upsertConversation, upsertMessages, alertNew } from "../ingest";

const G = () => `https://graph.facebook.com/${env.meta.version}`;
export const META_SCOPES = ["pages_show_list", "pages_manage_metadata", "pages_messaging", "pages_read_engagement", "instagram_basic", "instagram_manage_messages", "business_management"];
const SUBSCRIBED_FIELDS = "messages,messaging_postbacks,message_echoes,message_reads";

export function metaAuthUrl({ state, redirectUri }) {
  const p = new URLSearchParams({ client_id: env.meta.appId, redirect_uri: redirectUri, state, response_type: "code" });
  if (env.meta.configId) p.set("config_id", env.meta.configId); // Facebook Login for Business configuration
  else p.set("scope", META_SCOPES.join(","));
  return `https://www.facebook.com/${env.meta.version}/dialog/oauth?${p}`;
}

async function graph(path, { token, method = "GET", body, params = {} } = {}) {
  const url = new URL(path.startsWith("http") ? path : `${G()}${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  if (token) url.searchParams.set("access_token", token);
  const res = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const err = data.error || {};
    const e = new Error(err.error_user_msg || err.message || `Meta answered ${res.status}`);
    e.code = err.code; e.subcode = err.error_subcode; e.status = res.status;
    throw e;
  }
  return data;
}

// code -> long-lived user token -> the Page (META_PAGE_ID, or the first one) and its Instagram account
export async function metaExchange(code, redirectUri) {
  const short = await graph("/oauth/access_token", { params: { client_id: env.meta.appId, client_secret: env.meta.appSecret, redirect_uri: redirectUri, code } });
  const long = await graph("/oauth/access_token", { params: { grant_type: "fb_exchange_token", client_id: env.meta.appId, client_secret: env.meta.appSecret, fb_exchange_token: short.access_token } });
  const pages = await graph("/me/accounts", { token: long.access_token, params: { fields: "id,name,access_token,instagram_business_account{id,username}", limit: "100" } });
  const list = pages.data || [];
  if (!list.length) throw new Error("No Facebook Page was shared with the app. Connect again and tick your Page (and its Instagram account).");
  const page = (env.meta.pageId && list.find((p) => p.id === env.meta.pageId)) || list[0];
  const ig = page.instagram_business_account || null;
  await graph(`/${page.id}/subscribed_apps`, { token: page.access_token, method: "POST", params: { subscribed_fields: SUBSCRIBED_FIELDS } });
  const perms = await graph("/me/permissions", { token: long.access_token }).catch(() => ({ data: [] }));
  return {
    secrets: { user_token: long.access_token, page_token: page.access_token },
    label: ig ? `${page.name} · @${ig.username}` : page.name, accountId: page.id,
    scopes: (perms.data || []).filter((p) => p.status === "granted").map((p) => p.permission),
    settings: { page_id: page.id, page_name: page.name, ig_id: ig ? ig.id : null, ig_username: ig ? ig.username : null, pages: list.map((p) => ({ id: p.id, name: p.name })) },
  };
}

export async function metaRevoke() {
  const s = await getSecrets("meta");
  const integ = await getIntegration("meta");
  if (s && s.page_token && integ.settings && integ.settings.page_id) await graph(`/${integ.settings.page_id}/subscribed_apps`, { token: s.page_token, method: "DELETE" }).catch(() => {});
  if (s && s.user_token) await graph("/me/permissions", { token: s.user_token, method: "DELETE" }).catch(() => {});
}

async function pageContext() {
  const integ = await getIntegration("meta");
  const s = await getSecrets("meta");
  if (integ.status === "disconnected" || !s || !s.page_token) throw new NotConnected("meta");
  return { token: s.page_token, pageId: integ.settings.page_id, igId: integ.settings.ig_id, igUsername: integ.settings.ig_username };
}

export const metaConnected = async () => { try { await pageContext(); return true; } catch { return false; } };

// X-Hub-Signature-256: sha256=<hmac of the raw body with the app secret>
export function verifyMetaSignature(raw, header) {
  if (!env.meta.appSecret || !header) return false;
  return safeEqual(header, `sha256=${hmacHex(env.meta.appSecret, raw)}`);
}

async function profile(id, channel, token) {
  try {
    const p = await graph(`/${id}`, { token, params: { fields: channel === "instagram" ? "name,username" : "first_name,last_name,name" } });
    return { name: p.name || [p.first_name, p.last_name].filter(Boolean).join(" ") || (p.username ? `@${p.username}` : ""), username: p.username || "" };
  } catch { return { name: "", username: "" }; }
}

const attachmentsOf = (msg) => (msg.attachments || []).map((a, i) => ({ id: String(i), type: a.type, url: (a.payload && a.payload.url) || null, filename: a.name || a.type || "attachment" }));
const textOf = (msg) => msg.text || (msg.attachments && msg.attachments.length ? `[${msg.attachments.map((a) => a.type).join(", ")}]` : "");

// One webhook body (object "page" or "instagram"). Unknown events are ignored.
export async function handleMetaWebhook(body) {
  const ctx = await pageContext().catch(() => null);
  if (!ctx) return { stored: 0, note: "Meta is not connected" };
  const channel = body.object === "instagram" ? "instagram" : body.object === "page" ? "facebook" : null;
  if (!channel) return { stored: 0 };
  let stored = 0;
  for (const entry of body.entry || []) {
    for (const ev of entry.messaging || []) {
      const ownId = channel === "instagram" ? ctx.igId : ctx.pageId;
      if (ev.read && !ev.message) continue; // read receipts: nothing to store
      const msg = ev.message;
      if (!msg || !msg.mid || msg.is_deleted) continue;
      const echo = Boolean(msg.is_echo) || (ev.sender && ev.sender.id === ownId);
      const customer = echo ? ev.recipient.id : ev.sender.id;
      const who = echo ? { name: "", username: "" } : await profile(customer, channel, ctx.token);
      const conv = await upsertConversation({ channel, externalId: customer, contactName: who.name || undefined, contactAddress: who.username ? `@${who.username}` : customer });
      const fresh = await upsertMessages(conv, channel, [{
        external_id: msg.mid, direction: echo ? "out" : "in", from_name: echo ? "You" : who.name || "", from_address: echo ? ownId : customer,
        body_text: textOf(msg), attachments: attachmentsOf(msg), is_read: echo, sent_at: new Date(Number(ev.timestamp) || Date.now()).toISOString(),
        meta: msg.reply_to ? { reply_to: msg.reply_to } : {},
      }]);
      stored += fresh.length;
      if (!echo && fresh.length) await alertNew(conv, channel, fresh, { name: who.name || (who.username ? `@${who.username}` : "") });
    }
  }
  await markSynced("meta").catch(() => {});
  return { stored };
}

// Pulls recent conversations from the Graph API (for the first import, or anything a webhook missed).
export async function syncMeta({ alert = false } = {}) {
  const ctx = await pageContext();
  let stored = 0;
  const platforms = [["facebook", "messenger"], ...(ctx.igId ? [["instagram", "instagram"]] : [])];
  for (const [channel, platform] of platforms) {
    let data;
    try {
      data = await graph(`/${ctx.pageId}/conversations`, { token: ctx.token, params: { platform, limit: "25", fields: "id,updated_time,participants,messages.limit(20){id,created_time,from,to,message,attachments{name,mime_type,image_data,file_url}}" } });
    } catch (e) {
      await markError("meta", `${channel === "instagram" ? "Instagram" : "Messenger"}: ${e.message}`);
      continue;
    }
    for (const c of data.data || []) {
      const ownId = channel === "instagram" ? ctx.igId : ctx.pageId;
      const other = ((c.participants && c.participants.data) || []).find((p) => p.id !== ownId && p.id !== ctx.pageId);
      if (!other) continue;
      const name = other.name || (other.username ? `@${other.username}` : "");
      const conv = await upsertConversation({ channel, externalId: other.id, contactName: name || undefined, contactAddress: other.username ? `@${other.username}` : other.email || other.id });
      const list = ((c.messages && c.messages.data) || []).map((m) => {
        const out = m.from && (m.from.id === ownId || m.from.id === ctx.pageId);
        return {
          external_id: m.id, direction: out ? "out" : "in", from_name: out ? "You" : (m.from && (m.from.name || m.from.username)) || name, from_address: m.from && m.from.id,
          body_text: m.message || ((m.attachments && m.attachments.data) || []).map((a) => `[${a.name || a.mime_type || "attachment"}]`).join(" "),
          attachments: ((m.attachments && m.attachments.data) || []).map((a, i) => ({ id: String(i), filename: a.name || "attachment", type: a.mime_type, url: a.file_url || (a.image_data && a.image_data.url) || null })),
          is_read: true, sent_at: m.created_time,
        };
      });
      const fresh = await upsertMessages(conv, channel, list);
      stored += fresh.length;
      if (alert && fresh.length) await alertNew(conv, channel, fresh, { name });
    }
  }
  await markSynced("meta").catch(() => {});
  return { stored };
}

// Reply to a customer. Meta allows this within 24 hours of their last message (standard messaging window).
export async function sendMetaMessage(channel, recipientId, text) {
  const ctx = await pageContext();
  const r = await graph(`/${ctx.pageId}/messages`, { token: ctx.token, method: "POST", body: { recipient: { id: recipientId }, messaging_type: "RESPONSE", message: { text: text.slice(0, 2000) } } });
  return { mid: r.message_id };
}
