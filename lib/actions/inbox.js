"use server";
// Inbox actions: reply on the conversation's own channel, read/unread, archive, add to clients, sync.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "../auth";
import { sendGmail, setGmailRead, syncGmail, gmailAccount } from "../integrations/gmail";
import { sendMetaMessage, syncMeta, metaConnected } from "../integrations/meta";
import { NotConnected, getIntegration } from "../integrations/store";
import { sendEmail } from "../mail";
import { upsertMessages } from "../ingest";

const MAX_FILES_BYTES = 3.5 * 1024 * 1024;

function friendly(e, channel) {
  if (e instanceof NotConnected) return channel === "instagram" || channel === "facebook" ? "Connect Instagram and Facebook on the Integrations page first." : "Connect Gmail on the Integrations page first.";
  if (e && (e.subcode === 2018278 || e.code === 10 || /outside of allowed window|24 hour/i.test(e.message || ""))) return "Meta only allows a reply within 24 hours of the customer's last message. Reply in the Instagram or Facebook app instead.";
  if ((channel === "instagram" || channel === "facebook") && e && (e.code === 200 || /permission/i.test(e.message || ""))) return `Meta refused: ${e.message}. The app may still need Advanced Access for messaging (see Integrations).`;
  return (e && e.message) || "Something went wrong.";
}

export async function replyToConversation(_prev, fd) {
  const { sb } = await requireAdmin();
  const id = String(fd.get("conversation_id") || "");
  const text = String(fd.get("text") || "").trim();
  const files = fd.getAll("files").filter((f) => f && typeof f === "object" && f.size > 0);
  if (!text && !files.length) return { error: "Write a reply first." };
  if (files.reduce((a, f) => a + f.size, 0) > MAX_FILES_BYTES) return { error: "Attachments can be 3.5 MB in total. Send bigger files as a link." };
  const { data: conv } = await sb.from("conversations").select("*").eq("id", id).maybeSingle();
  if (!conv) return { error: "That conversation no longer exists." };
  const attachments = await Promise.all(files.map(async (f) => ({ name: f.name || "file", type: f.type || "application/octet-stream", data: Buffer.from(await f.arrayBuffer()) })));
  const now = new Date().toISOString();
  try {
    if (conv.channel === "gmail") {
      const { data: last } = await sb.from("messages").select("subject, meta").eq("conversation_id", id).order("sent_at", { ascending: false }).limit(1).maybeSingle();
      const subject = /^re:/i.test(conv.subject || "") ? conv.subject : `Re: ${conv.subject || ""}`.trim();
      const me = await gmailAccount();
      const r = await sendGmail({ to: conv.contact_address, subject, text, threadId: conv.external_id, inReplyTo: last && last.meta && last.meta.message_id, references: last && last.meta && last.meta.references, attachments });
      await upsertMessages(conv, "gmail", [{ external_id: r.id, direction: "out", from_name: "You", from_address: me, to_address: conv.contact_address, subject, body_text: text, attachments: attachments.map((a) => ({ filename: a.name, size: a.data.length })), sent_at: now }]);
    } else if (conv.channel === "instagram" || conv.channel === "facebook") {
      if (attachments.length) return { error: "Attachments can't be sent here for Instagram or Facebook yet. Send the text, or share a link." };
      const r = await sendMetaMessage(conv.channel, conv.external_id, text);
      await upsertMessages(conv, conv.channel, [{ external_id: r.mid, direction: "out", from_name: "You", body_text: text, sent_at: now }]);
    } else {
      // website inquiry: answer by email
      const { data: inq } = await sb.from("website_inquiries").select("id, ref, status").eq("conversation_id", id).maybeSingle();
      const subject = `Re: your enquiry ${inq ? inq.ref : ""} · My Scale Media`.replace(/\s+·/, " ·");
      const r = await sendEmail({ to: conv.contact_address, subject, text, attachments });
      await upsertMessages(conv, "website", [{ external_id: `out:${r.id}`, direction: "out", from_name: "You", to_address: conv.contact_address, subject, body_text: text, sent_at: now, meta: { via: r.via } }]);
      if (inq && (inq.status === "new" || inq.status === "in_progress")) await sb.from("website_inquiries").update({ status: "replied" }).eq("id", inq.id);
    }
  } catch (e) {
    console.error("[reply]", conv.channel, e && e.message);
    return { error: friendly(e, conv.channel) };
  }
  await sb.from("messages").update({ is_read: true }).eq("conversation_id", id).eq("direction", "in").eq("is_read", false);
  if (conv.client_id) await sb.from("clients").update({ last_contact_at: now }).eq("id", conv.client_id);
  revalidatePath("/inbox", "layout");
  return { ok: true, message: "Sent." };
}

export async function setConversationRead(id, read) {
  const { sb } = await requireAdmin();
  const { data: conv } = await sb.from("conversations").select("id, channel, external_id").eq("id", id).maybeSingle();
  if (!conv) return { error: "Not found." };
  let warning = null;
  if (conv.channel === "gmail") {
    try { await setGmailRead(conv.external_id, read); } catch (e) { warning = `Changed here, but not in Gmail: ${e.message}`; }
  }
  if (read) await sb.from("messages").update({ is_read: true }).eq("conversation_id", id).eq("direction", "in").eq("is_read", false);
  else {
    const { data: last } = await sb.from("messages").select("id").eq("conversation_id", id).eq("direction", "in").order("sent_at", { ascending: false }).limit(1).maybeSingle();
    if (last) await sb.from("messages").update({ is_read: false }).eq("id", last.id);
  }
  revalidatePath("/", "layout");
  return warning ? { warning } : { ok: true };
}

export async function setArchived(id, archived) {
  const { sb } = await requireAdmin();
  await sb.from("conversations").update({ archived }).eq("id", id);
  revalidatePath("/inbox", "layout");
  return { ok: true };
}

// Creates a client from the conversation's contact (or links the one with the same email), then opens it.
export async function addConversationToClients(id) {
  const { sb } = await requireAdmin();
  const { data: conv } = await sb.from("conversations").select("*").eq("id", id).maybeSingle();
  if (!conv) return { error: "Not found." };
  if (conv.client_id) redirect(`/clients/${conv.client_id}`);
  const email = conv.channel === "gmail" || conv.channel === "website" ? conv.contact_address : null;
  let clientId = null;
  if (email) {
    const { data } = await sb.from("clients").select("id").ilike("email", email.replace(/[%_\\]/g, "\\$&")).limit(1).maybeSingle();
    clientId = data && data.id;
  }
  if (!clientId) {
    const row = { name: conv.contact_name || conv.contact_address || "New client", source: conv.channel, status: "lead", last_contact_at: conv.last_message_at,
      email, instagram: conv.channel === "instagram" && conv.contact_address && conv.contact_address.startsWith("@") ? conv.contact_address : null,
      instagram_id: conv.channel === "instagram" ? conv.external_id : null, facebook_id: conv.channel === "facebook" ? conv.external_id : null };
    const { data, error } = await sb.from("clients").insert(row).select("id").single();
    if (error) return { error: error.message };
    clientId = data.id;
  }
  await sb.from("conversations").update({ client_id: clientId }).eq("id", id);
  if (conv.channel === "website") await sb.from("website_inquiries").update({ client_id: clientId }).eq("conversation_id", id);
  revalidatePath("/", "layout");
  redirect(`/clients/${clientId}`);
}

// "Sync now": fetches new mail and messages from every connected channel.
export async function syncAll() {
  await requireAdmin();
  const done = [], problems = [];
  if (await gmailAccount()) {
    try { const r = await syncGmail(); done.push(`Gmail: ${r.added} new`); } catch (e) { problems.push(`Gmail: ${e.message}`); }
  }
  if ((await getIntegration("meta")).status !== "disconnected" && (await metaConnected())) {
    try { const r = await syncMeta({ alert: true }); done.push(`Instagram/Facebook: ${r.stored} new`); } catch (e) { problems.push(`Meta: ${e.message}`); }
  }
  revalidatePath("/", "layout");
  if (!done.length && !problems.length) return { warning: "No channel is connected yet. Connect Gmail, Instagram or Facebook on the Integrations page." };
  return problems.length ? { warning: [...done, ...problems].join(" · ") } : { message: done.join(" · ") };
}

