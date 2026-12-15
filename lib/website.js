// Website forms -> the dashboard. The website (api/contact.js) posts each saved form to /api/webhooks/website,
// signed with WEBSITE_WEBHOOK_SECRET. Here it becomes: a client (found by email, or new), a website inquiry,
// a conversation in the inbox, a meeting request for booking forms, and an alert.
import "server-only";
import { secrets } from "./secrets";
import { hmacHex, safeEqual } from "./crypto";
import { db } from "./db";
import { findClient, upsertConversation, upsertMessages } from "./ingest";
import { record } from "./activity";
import { FORMS, dateTime } from "./format";

// Header "x-msm-signature: t=<unix seconds>,v1=<hex hmac-sha256 of `${t}.${body}`>"; at most 10 minutes old.
export async function verifyWebsiteSignature(raw, header, now = Date.now(), secret) {
  secret = secret || (await secrets()).website_secret;
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(",").map((p) => p.trim().split("=")));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(now / 1000 - t) > 600) return false;
  return safeEqual(parts.v1, hmacHex(secret, `${t}.${raw}`));
}

const str = (v, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const PLATFORM = (p) => (/zoom/i.test(p || "") ? "zoom" : /whatsapp/i.test(p || "") ? "whatsapp" : "google_meet");
const LABELS = { services: "Services", budget: "Budget", timeline: "Timeline", requested_time: "Requested time", pakistan_time: "Pakistan time" };

export async function ingestWebsiteForm(p) {
  const ref = str(p.ref, 20), form = str(p.form, 20), name = str(p.name, 200), email = str(p.email, 254).toLowerCase();
  if (!/^MSM-[A-Z0-9]{4,12}$/.test(ref) || !FORMS[form] || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("Invalid form payload");
  const { data: seen } = await db().from("website_inquiries").select("id").eq("ref", ref).maybeSingle();
  if (seen) return { duplicate: true, id: seen.id };
  const details = p.details && typeof p.details === "object" && !Array.isArray(p.details) ? Object.fromEntries(Object.entries(p.details).slice(0, 20).map(([k, v]) => [str(k, 40), str(String(v), 500)])) : {};
  const v = {
    phone: str(p.phone, 60) || null, company: str(p.company, 200) || null, website: str(p.website, 300) || null, instagram: str(p.instagram, 200) || null,
    service: str(p.service, 300) || null, plan: str(p.plan, 200) || null, plan_price: str(p.plan_price, 60) || null, message: str(p.message, 5000) || null,
  };
  const meetingAt = p.meeting_at && !Number.isNaN(Date.parse(p.meeting_at)) ? new Date(p.meeting_at).toISOString() : null;
  const receivedAt = p.received_at && !Number.isNaN(Date.parse(p.received_at)) ? new Date(p.received_at).toISOString() : new Date().toISOString();

  // client: by email, else a new lead
  let clientId = await findClient({ email });
  if (!clientId) {
    const { data, error } = await db().from("clients").insert({ name, email, phone: v.phone, company: v.company, website: v.website, instagram: v.instagram, service: v.service || v.plan, budget: details.budget || null, source: "website", status: "lead", last_contact_at: receivedAt }).select("id").single();
    clientId = data ? data.id : await findClient({ email });
    if (error && !clientId) throw new Error(`client: ${error.message}`);
  } else {
    await db().from("clients").update({ last_contact_at: receivedAt }).eq("id", clientId);
  }

  // the inbox conversation, with the form as its first message
  const subject = `${FORMS[form]} · ${ref}`;
  const lines = [
    v.message, "",
    ...[["Service", v.service], ["Plan", v.plan && `${v.plan}${v.plan_price ? ` (${v.plan_price})` : ""}`], ["Company", v.company], ["Phone / WhatsApp", v.phone], ["Website", v.website], ["Instagram", v.instagram],
      ["Meeting", meetingAt && `${dateTime(meetingAt)}${p.meeting_platform ? ` · ${str(p.meeting_platform, 60)}` : ""}`], ...Object.entries(details).map(([k, val]) => [LABELS[k] || k, val])]
      .filter(([, val]) => val).map(([k, val]) => `${k}: ${val}`),
  ].filter((x, i) => i > 0 || x);
  const conv = await upsertConversation({ channel: "website", externalId: ref, subject, contactName: name, contactAddress: email, clientId });
  await upsertMessages(conv, "website", [{ external_id: ref, direction: "in", from_name: name, from_address: email, subject, body_text: lines.join("\n").trim() || "(no message)", is_read: false, sent_at: receivedAt }]);

  const { data: inq, error: inqErr } = await db().from("website_inquiries").insert({
    ref, form, name, email, ...v, details, meeting_at: meetingAt, meeting_timezone: str(p.meeting_timezone, 60) || null, meeting_platform: str(p.meeting_platform, 60) || null,
    client_id: clientId, conversation_id: conv.id, received_at: receivedAt,
  }).select("id").single();
  if (inqErr) {
    if (inqErr.code === "23505") return { duplicate: true };
    throw new Error(`inquiry: ${inqErr.message}`);
  }

  // booking forms become meeting requests
  const booking = form === "meeting" || form === "book";
  if (booking) {
    await db().from("meetings").insert({
      client_id: clientId, inquiry_id: inq.id, title: `Call with ${name}`, starts_at: meetingAt, duration_min: 30, timezone: str(p.meeting_timezone, 60) || null,
      platform: PLATFORM(p.meeting_platform), status: "pending", attendee_name: name, attendee_email: email, notes: v.message,
    });
  }
  await record({
    kind: booking ? "meeting_request" : "inquiry",
    title: booking ? `Meeting request from ${name}` : `New website inquiry from ${name}`,
    body: booking && meetingAt ? `${dateTime(meetingAt)} · ${FORMS[form]}` : `${FORMS[form]}${v.service || v.plan ? ` · ${v.plan || v.service}` : ""}`,
    link: booking ? "/meetings?tab=requests" : `/inquiries?id=${inq.id}`,
  });
  return { id: inq.id };
}
