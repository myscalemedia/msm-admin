// Stores conversations and messages from every channel in one shape, links them to clients, and raises alerts.
import "server-only";
import { db } from "./db";
import { record } from "./activity";
import { CHANNELS, clip } from "./format";

export async function findClient({ email, instagramId, facebookId }) {
  let q = null;
  if (email) q = db().from("clients").select("id").ilike("email", email.replace(/[%_\\]/g, "\\$&"));
  else if (instagramId) q = db().from("clients").select("id").eq("instagram_id", instagramId);
  else if (facebookId) q = db().from("clients").select("id").eq("facebook_id", facebookId);
  if (!q) return null;
  const { data } = await q.limit(1).maybeSingle();
  return data ? data.id : null;
}

// Creates the conversation if new; updates its subject and contact. Returns { id, client_id, archived }.
export async function upsertConversation({ channel, externalId, subject, contactName, contactAddress, clientId = null, meta }) {
  const row = { channel, external_id: externalId };
  if (subject !== undefined) row.subject = subject ? clip(subject, 300) : null;
  if (contactName) row.contact_name = clip(contactName, 200);
  if (contactAddress) row.contact_address = clip(contactAddress, 300);
  if (meta) row.meta = meta;
  const { data, error } = await db().from("conversations").upsert(row, { onConflict: "channel,external_id" }).select("id, client_id, archived").single();
  if (error) throw new Error(`conversation: ${error.message}`);
  if (!data.client_id) {
    const cid = clientId || (await findClient(channel === "instagram" ? { instagramId: externalId } : channel === "facebook" ? { facebookId: externalId } : { email: contactAddress }));
    if (cid) { await db().from("conversations").update({ client_id: cid }).eq("id", data.id); data.client_id = cid; }
  }
  return data;
}

// Adds messages that are not stored yet (by channel + external id) and updates read state of the others.
// Returns the rows that were new.
export async function upsertMessages(conv, channel, list) {
  if (!list.length) return [];
  const rows = list.map((m) => ({
    conversation_id: conv.id, channel, external_id: m.external_id, direction: m.direction,
    from_name: m.from_name || null, from_address: m.from_address || null, to_address: m.to_address || null, subject: m.subject || null,
    body_text: m.body_text != null ? String(m.body_text).slice(0, 100000) : null, body_html: m.body_html ? String(m.body_html).slice(0, 400000) : null,
    attachments: m.attachments || [], is_read: m.direction === "out" ? true : Boolean(m.is_read), sent_at: m.sent_at || new Date().toISOString(), meta: m.meta || {},
  }));
  const { data: added, error } = await db().from("messages").upsert(rows, { onConflict: "channel,external_id", ignoreDuplicates: true }).select("id, external_id, direction, body_text, from_name, sent_at");
  if (error) throw new Error(`messages: ${error.message}`);
  const fresh = new Set((added || []).map((r) => r.external_id));
  // read/unread changed in Gmail itself (Meta's API does not say whether you read a message, so only Gmail)
  for (const r of channel === "gmail" ? rows : []) {
    if (!fresh.has(r.external_id) && r.direction === "in") {
      await db().from("messages").update({ is_read: r.is_read }).eq("channel", channel).eq("external_id", r.external_id).neq("is_read", r.is_read);
    }
  }
  const inbound = (added || []).filter((r) => r.direction === "in");
  if (inbound.length) {
    if (conv.archived) await db().from("conversations").update({ archived: false }).eq("id", conv.id);
    if (conv.client_id) {
      const last = inbound.reduce((a, b) => (a.sent_at > b.sent_at ? a : b));
      await db().from("clients").update({ last_contact_at: last.sent_at }).eq("id", conv.client_id).or(`last_contact_at.is.null,last_contact_at.lt."${last.sent_at}"`);
    }
  }
  return added || [];
}

// One alert per conversation for new inbound messages (not one per message).
export async function alertNew(conv, channel, fresh, { name, subject } = {}) {
  const inbound = fresh.filter((m) => m.direction === "in");
  if (!inbound.length) return;
  const latest = inbound[inbound.length - 1];
  const who = name || latest.from_name || "Someone";
  const label = CHANNELS[channel].label;
  const title = channel === "gmail" ? `New email from ${who}` : `New ${label} message from ${who}`;
  const body = channel === "gmail" && subject ? `${subject}: ${clip(latest.body_text, 120)}` : clip(latest.body_text, 160);
  await record({ kind: channel === "gmail" ? "email" : channel, title, body, link: `/inbox?c=${conv.id}` });
}
