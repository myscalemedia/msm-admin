// Gmail: sync the inbox into conversations/messages, read and unread, replies with attachments, push notifications.
// API: https://developers.google.com/gmail/api/reference/rest
import "server-only";
import { env } from "../env";
import { googleApi } from "./google";
import { getIntegration, updateSettings, markSynced, NotConnected } from "./store";
import { upsertConversation, upsertMessages, alertNew } from "../ingest";
import { randomToken } from "../crypto";

const BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
const NOISE = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "CATEGORY_FORUMS"];
const DROP = ["SPAM", "TRASH", "DRAFT"];

const header = (headers, name) => ((headers || []).find((h) => h.name.toLowerCase() === name.toLowerCase()) || {}).value || "";
export function parseAddress(s) {
  s = String(s || "").trim();
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim() || m[2].trim(), address: m[2].trim() };
  const a = s.split(",")[0].trim();
  return { name: a, address: a };
}
function decode(data, charset) {
  const buf = Buffer.from(data, "base64url");
  try { return new TextDecoder(charset || "utf-8").decode(buf); } catch { return buf.toString("utf8"); }
}
const charsetOf = (part) => ((header(part.headers, "Content-Type").match(/charset="?([^";\s]+)/i) || [])[1] || "utf-8").toLowerCase();
export function htmlToText(html) {
  return String(html || "")
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|tr|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();
}
function walk(part, out) {
  if (!part) return;
  const mime = (part.mimeType || "").toLowerCase();
  if (part.filename && part.body && part.body.attachmentId) {
    out.attachments.push({ id: part.body.attachmentId, filename: part.filename, mimeType: part.mimeType, size: part.body.size || 0 });
  } else if (mime === "text/plain" && part.body && part.body.data && !out.text) out.text = decode(part.body.data, charsetOf(part));
  else if (mime === "text/html" && part.body && part.body.data && !out.html) out.html = decode(part.body.data, charsetOf(part));
  (part.parts || []).forEach((p) => walk(p, out));
}

// One Gmail API message -> our message row.
export function parseGmailMessage(m, myEmail = "") {
  const h = (m.payload && m.payload.headers) || [];
  const from = parseAddress(header(h, "From"));
  const out = { text: "", html: "", attachments: [] };
  walk(m.payload, out);
  const labels = m.labelIds || [];
  const mine = myEmail && from.address.toLowerCase() === myEmail.toLowerCase();
  return {
    external_id: m.id, thread_id: m.threadId, direction: labels.includes("SENT") || mine ? "out" : "in",
    from_name: from.name, from_address: from.address, to_address: header(h, "To"), subject: header(h, "Subject"),
    body_text: (out.text || htmlToText(out.html) || m.snippet || "").trim(), body_html: out.html || null,
    attachments: out.attachments.map((a) => ({ ...a, message_id: m.id })), is_read: !labels.includes("UNREAD"),
    sent_at: new Date(Number(m.internalDate) || Date.now()).toISOString(),
    meta: { message_id: header(h, "Message-ID"), references: header(h, "References"), labels },
  };
}

async function account() {
  const integ = await getIntegration("gmail");
  if (integ.status === "disconnected") throw new NotConnected("gmail");
  return integ;
}

// Stores one thread. Returns how many messages were new.
async function importThread(threadId, me, { alert = true } = {}) {
  const t = await googleApi("gmail", `${BASE}/threads/${threadId}?format=full`);
  const msgs = (t.messages || []).filter((m) => !(m.labelIds || []).some((l) => DROP.includes(l)));
  if (!msgs.some((m) => (m.labelIds || []).includes("INBOX"))) return 0; // only threads that reached the inbox
  if (msgs.every((m) => (m.labelIds || []).some((l) => NOISE.includes(l)))) return 0; // newsletters, social, updates
  const parsed = msgs.map((m) => parseGmailMessage(m, me));
  const firstIn = parsed.find((p) => p.direction === "in");
  const contact = firstIn ? { name: firstIn.from_name, address: firstIn.from_address } : parseAddress(parsed[0].to_address);
  const conv = await upsertConversation({ channel: "gmail", externalId: threadId, subject: parsed[0].subject || "(no subject)", contactName: contact.name, contactAddress: contact.address });
  const fresh = await upsertMessages(conv, "gmail", parsed);
  if (alert && fresh.length) await alertNew(conv, "gmail", fresh, { name: contact.name, subject: parsed[0].subject });
  return fresh.length;
}

// Pulls what changed since the last sync (or the latest 30 inbox threads the first time).
export async function syncGmail({ full = false, alert = true } = {}) {
  const integ = await account();
  const me = integ.account_label || "";
  const ids = new Set();
  let historyId = !full && integ.settings && integ.settings.history_id;
  let newest = null;
  if (historyId) {
    try {
      let pageToken = "";
      do {
        const h = await googleApi("gmail", `${BASE}/history?startHistoryId=${historyId}&historyTypes=messageAdded&historyTypes=labelAdded&historyTypes=labelRemoved&maxResults=200${pageToken ? `&pageToken=${pageToken}` : ""}`);
        for (const rec of h.history || []) {
          for (const x of [...(rec.messagesAdded || []), ...(rec.labelsAdded || []), ...(rec.labelsRemoved || [])]) if (x.message && x.message.threadId) ids.add(x.message.threadId);
        }
        newest = h.historyId || newest;
        pageToken = h.nextPageToken || "";
      } while (pageToken);
    } catch (e) {
      if (e.status === 404) return syncGmail({ full: true, alert }); // history too old: start again
      throw e;
    }
  } else {
    const q = encodeURIComponent("-category:promotions -category:social -category:updates -category:forums");
    const list = await googleApi("gmail", `${BASE}/threads?labelIds=INBOX&maxResults=30&q=${q}`);
    (list.threads || []).forEach((t) => ids.add(t.id));
    newest = (await googleApi("gmail", `${BASE}/profile`)).historyId;
    alert = alert && Boolean(integ.settings && integ.settings.history_id); // no alerts for the first import
  }
  let added = 0;
  for (const id of [...ids].slice(0, 60)) added += await importThread(id, me, { alert });
  await updateSettings("gmail", { history_id: newest || historyId });
  await markSynced("gmail");
  return { threads: ids.size, added };
}

// Mark a whole thread read or unread in Gmail.
export async function setGmailRead(threadId, read) {
  await googleApi("gmail", `${BASE}/threads/${threadId}/modify`, { method: "POST", body: JSON.stringify(read ? { removeLabelIds: ["UNREAD"] } : { addLabelIds: ["UNREAD"] }) });
}

export async function gmailAttachment(messageId, attachmentId) {
  const a = await googleApi("gmail", `${BASE}/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`);
  return Buffer.from(a.data || "", "base64url");
}

// ---- sending
const clean = (s) => String(s || "").replace(/[\r\n]+/g, " ").trim();
const word = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
const b64 = (buf) => buf.toString("base64").replace(/.{76}(?=.)/g, "$&\r\n");
const fileName = (n) => clean(n).replace(/["\\]/g, "_").slice(0, 150) || "file";

export function buildMime({ from, to, subject, text, html, inReplyTo, references, attachments = [] }) {
  const head = [`From: ${clean(from)}`, `To: ${clean(to)}`, `Subject: ${word(clean(subject))}`, "MIME-Version: 1.0", `Date: ${new Date().toUTCString()}`];
  if (inReplyTo) head.push(`In-Reply-To: ${clean(inReplyTo)}`, `References: ${clean([references, inReplyTo].filter(Boolean).join(" "))}`);
  const textPart = ["Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(Buffer.from(text || ""))].join("\r\n");
  let body;
  if (html) {
    const alt = "alt_" + randomToken(9);
    const htmlPart = ["Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(Buffer.from(html))].join("\r\n");
    body = [`Content-Type: multipart/alternative; boundary="${alt}"`, "", `--${alt}`, textPart, `--${alt}`, htmlPart, `--${alt}--`].join("\r\n");
  } else body = textPart;
  if (attachments.length) {
    const mix = "mix_" + randomToken(9);
    const parts = attachments.map((a) => {
      const n = fileName(a.name), star = /^[\x20-\x7e]*$/.test(n) ? `filename="${n}"` : `filename*=UTF-8''${encodeURIComponent(n)}`;
      return [`Content-Type: ${clean(a.type) || "application/octet-stream"}; name="${n.replace(/[^\x20-\x7e]/g, "_")}"`, `Content-Disposition: attachment; ${star}`, "Content-Transfer-Encoding: base64", "", b64(a.data)].join("\r\n");
    });
    body = [`Content-Type: multipart/mixed; boundary="${mix}"`, "", `--${mix}`, body, ...parts.flatMap((p) => [`--${mix}`, p]), `--${mix}--`].join("\r\n");
  }
  return Buffer.from(head.join("\r\n") + "\r\n" + body).toString("base64url");
}

// Sends from the connected Gmail account. Returns { id, threadId }.
export async function sendGmail({ to, subject, text, html, threadId, inReplyTo, references, attachments }) {
  const integ = await account();
  const raw = buildMime({ from: integ.account_label, to, subject, text, html, inReplyTo, references, attachments });
  return googleApi("gmail", `${BASE}/messages/send`, { method: "POST", body: JSON.stringify({ raw, ...(threadId ? { threadId } : {}) }) });
}

export async function gmailAccount() {
  const integ = await getIntegration("gmail");
  return integ.status === "disconnected" ? null : integ.account_label;
}

// Gmail tells Google Pub/Sub about new mail; Pub/Sub calls /api/webhooks/gmail. Lasts 7 days, renewed by the daily job.
export async function startGmailWatch() {
  if (!env.google.pubsubTopic) return null;
  const r = await googleApi("gmail", `${BASE}/watch`, { method: "POST", body: JSON.stringify({ topicName: env.google.pubsubTopic, labelIds: ["INBOX"], labelFilterBehavior: "include" }) });
  await updateSettings("gmail", { watch_expires: Number(r.expiration) || null });
  return r;
}
export async function stopGmailWatch() {
  await googleApi("gmail", `${BASE}/stop`, { method: "POST" }).catch(() => {});
}
