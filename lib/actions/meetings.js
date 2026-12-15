"use server";
// Meetings: create, edit/reschedule, confirm (with a Google Meet or Zoom link), cancel, complete, emails.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "../auth";
import { record } from "../activity";
import { fromLocal, dateTime, PLATFORMS, MEETING_STATUS, TZ } from "../format";
import { getIntegration } from "../integrations/store";
import { createCalendarEvent, updateCalendarEvent, cancelCalendarEvent } from "../integrations/calendar";
import { createZoomMeeting, updateZoomMeeting, deleteZoomMeeting } from "../integrations/zoom";
import { sendEmail, brandedHtml } from "../mail";

const s = (fd, k, max = 500) => String(fd.get(k) || "").trim().slice(0, max);
const connected = async (p) => (await getIntegration(p)).status === "connected";

// Makes or moves the online meeting (Google Calendar event with Meet, or Zoom). Returns fields to save and a warning.
async function syncOnline(m, { moved }) {
  const out = {}, warn = [];
  const title = m.title, minutes = m.duration_min, start = m.starts_at;
  const desc = [m.notes, m.attendee_email ? `Client: ${m.attendee_name || ""} <${m.attendee_email}>` : ""].filter(Boolean).join("\n\n");
  if (!start || m.status === "cancelled") return { out, warn };
  try {
    if (m.platform === "google_meet") {
      if (!(await connected("google_calendar"))) warn.push("Google Calendar is not connected, so no Meet link was made");
      else if (!m.calendar_event_id) { const ev = await createCalendarEvent({ title, start, minutes, attendeeEmail: m.attendee_email, description: desc, meet: true }); out.calendar_event_id = ev.eventId; out.join_url = ev.joinUrl; }
      else if (moved) await updateCalendarEvent(m.calendar_event_id, { title, start, minutes, description: desc, attendeeEmail: m.attendee_email });
    } else if (m.platform === "zoom") {
      if (!(await connected("zoom"))) warn.push("Zoom is not connected, so no Zoom link was made");
      else if (!m.zoom_meeting_id) { const z = await createZoomMeeting({ title, start, minutes, agenda: desc }); out.zoom_meeting_id = z.meetingId; out.join_url = z.joinUrl; }
      else if (moved) await updateZoomMeeting(m.zoom_meeting_id, { title, start, minutes });
      if ((await connected("google_calendar")) && !m.calendar_event_id) { const ev = await createCalendarEvent({ title, start, minutes, attendeeEmail: null, description: `${desc}\n\nZoom: ${out.join_url || m.join_url || ""}`.trim(), meet: false }); out.calendar_event_id = ev.eventId; }
      else if (moved && m.calendar_event_id) await updateCalendarEvent(m.calendar_event_id, { title, start, minutes });
    } else if (await connected("google_calendar")) {
      if (!m.calendar_event_id) { const ev = await createCalendarEvent({ title, start, minutes, attendeeEmail: null, description: `${desc}\n\n${PLATFORMS[m.platform]}`, meet: false }); out.calendar_event_id = ev.eventId; }
      else if (moved) await updateCalendarEvent(m.calendar_event_id, { title, start, minutes });
    }
  } catch (e) {
    warn.push(`${m.platform === "zoom" ? "Zoom" : "Google Calendar"} said: ${e.message}`);
  }
  return { out, warn };
}

export async function saveMeeting(_prev, fd) {
  const { sb } = await requireAdmin();
  const id = s(fd, "id", 40);
  const date = s(fd, "date", 10), time = s(fd, "time", 5);
  const startsAt = date || time ? fromLocal(date, time, TZ) : null;
  if ((date || time) && !startsAt) return { error: "Pick a date and a time." };
  const row = {
    title: s(fd, "title", 200), duration_min: Math.min(600, Math.max(5, Number(fd.get("duration_min")) || 30)),
    platform: PLATFORMS[s(fd, "platform")] ? s(fd, "platform") : "google_meet", status: MEETING_STATUS[s(fd, "status")] ? s(fd, "status") : "pending",
    attendee_name: s(fd, "attendee_name", 200) || null, attendee_email: s(fd, "attendee_email", 254).toLowerCase() || null,
    timezone: s(fd, "timezone", 60) || null, notes: s(fd, "notes", 5000) || null, client_id: s(fd, "client_id", 40) || null,
    inquiry_id: s(fd, "inquiry_id", 40) || null, starts_at: startsAt ? startsAt.toISOString() : null,
  };
  if (!row.title) row.title = row.attendee_name ? `Call with ${row.attendee_name}` : "Meeting";
  if (row.attendee_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(row.attendee_email)) return { error: "That email address does not look right." };
  if (row.status === "confirmed" && !row.starts_at) return { error: "A confirmed meeting needs a date and time." };
  let before = null;
  if (id) {
    const { data } = await sb.from("meetings").select("*").eq("id", id).maybeSingle();
    if (!data) return { error: "That meeting no longer exists." };
    before = data;
  }
  if (!row.client_id && row.attendee_email) {
    const { data: c } = await sb.from("clients").select("id").ilike("email", row.attendee_email.replace(/[%_\\]/g, "\\$&")).limit(1).maybeSingle();
    if (c) row.client_id = c.id;
  }
  const moved = Boolean(before && (before.starts_at !== row.starts_at || before.duration_min !== row.duration_min));
  const platformChanged = before && before.platform !== row.platform;
  const merged = { ...(before || {}), ...row };
  if (platformChanged) {
    if (before.zoom_meeting_id && row.platform !== "zoom") { await deleteZoomMeeting(before.zoom_meeting_id).catch(() => {}); merged.zoom_meeting_id = null; merged.join_url = null; }
    if (before.calendar_event_id) { await cancelCalendarEvent(before.calendar_event_id, { notify: false }).catch(() => {}); merged.calendar_event_id = null; merged.join_url = row.platform === "zoom" ? merged.join_url : null; }
  }
  let warn = [];
  if (merged.status === "confirmed") {
    const r = await syncOnline(merged, { moved });
    Object.assign(merged, r.out);
    warn = r.warn;
  }
  const save = { ...row, calendar_event_id: merged.calendar_event_id || null, zoom_meeting_id: merged.zoom_meeting_id || null, join_url: merged.join_url || null };
  let savedId = id;
  if (id) {
    const { error } = await sb.from("meetings").update(save).eq("id", id);
    if (error) return { error: error.message };
  } else {
    const { data, error } = await sb.from("meetings").insert(save).select("id").single();
    if (error) return { error: error.message };
    savedId = data.id;
  }
  if (moved && before && before.status === "confirmed") await record({ kind: "meeting", title: `Meeting moved: ${row.attendee_name || row.title}`, body: dateTime(row.starts_at), link: `/meetings/${savedId}`, alert: false });
  revalidatePath("/", "layout");
  if (!id) redirect(`/meetings/${savedId}?saved=1${warn.length ? `&warn=${encodeURIComponent(warn.join(". "))}` : ""}`);
  return warn.length ? { warning: `Saved. ${warn.join(". ")}.` } : { message: moved ? "Saved. The new time is on the calendar." : "Saved." };
}

function confirmationText(m) {
  const first = (m.attendee_name || "").split(/\s+/)[0] || "there";
  const yours = m.timezone && m.timezone !== TZ ? dateTime(m.starts_at, m.timezone) + ` (${m.timezone.replace(/_/g, " ")})` : null;
  const rows = [["When", `${dateTime(m.starts_at)} (Pakistan time)`], ...(yours ? [["Your time", yours]] : []), ["Length", `${m.duration_min} minutes`], ["Where", PLATFORMS[m.platform]], ...(m.join_url ? [["Join link", m.join_url]] : [])];
  const paras = [`Hi ${first}, your call with My Scale Media is confirmed.`, m.join_url ? "Use the link below to join at the time shown." : m.platform === "whatsapp" ? "We'll call you on WhatsApp at that time." : "We'll be in touch at that time.", "Need another time? Just reply to this email."];
  return { subject: `Confirmed: your call with My Scale Media, ${dateTime(m.starts_at)}`, paras, rows };
}

export async function confirmMeeting(id) {
  const { sb } = await requireAdmin();
  const { data: m } = await sb.from("meetings").select("*").eq("id", id).maybeSingle();
  if (!m) return { error: "Not found." };
  if (!m.starts_at) return { error: "Set a date and time first (Edit)." };
  const merged = { ...m, status: "confirmed" };
  const r = await syncOnline(merged, { moved: false });
  Object.assign(merged, r.out);
  await sb.from("meetings").update({ status: "confirmed", calendar_event_id: merged.calendar_event_id, zoom_meeting_id: merged.zoom_meeting_id, join_url: merged.join_url }).eq("id", id);
  if (m.inquiry_id) await sb.from("website_inquiries").update({ status: "in_progress" }).eq("id", m.inquiry_id).eq("status", "new");
  const warn = [...r.warn];
  let sent = false;
  if (merged.attendee_email) {
    const c = confirmationText(merged);
    try {
      await sendEmail({ to: merged.attendee_email, subject: c.subject, text: [...c.paras, "", ...c.rows.map(([k, v]) => `${k}: ${v}`)].join("\n"), html: brandedHtml("Your call is confirmed", c.paras, c.rows) });
      await sb.from("meetings").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", id);
      sent = true;
    } catch (e) { warn.push(`The confirmation email was not sent: ${e.message}`); }
  } else warn.push("No client email on this meeting, so no confirmation was sent");
  await record({ kind: "meeting", title: `Meeting confirmed: ${m.attendee_name || m.title}`, body: dateTime(m.starts_at), link: `/meetings/${id}`, alert: false });
  revalidatePath("/", "layout");
  return warn.length ? { warning: `Confirmed. ${warn.join(". ")}.` } : { message: sent ? "Confirmed, and the client has been emailed." : "Confirmed." };
}

export async function setMeetingStatus(id, status) {
  const { sb } = await requireAdmin();
  if (!MEETING_STATUS[status]) return { error: "Unknown status." };
  if (status === "confirmed") return confirmMeeting(id);
  const { data: m } = await sb.from("meetings").select("*").eq("id", id).maybeSingle();
  if (!m) return { error: "Not found." };
  const warn = [];
  const patch = { status };
  if (status === "cancelled") {
    if (m.calendar_event_id) { try { await cancelCalendarEvent(m.calendar_event_id); patch.calendar_event_id = null; } catch (e) { warn.push(`Calendar: ${e.message}`); } }
    if (m.zoom_meeting_id) { try { await deleteZoomMeeting(m.zoom_meeting_id); patch.zoom_meeting_id = null; patch.join_url = null; } catch (e) { warn.push(`Zoom: ${e.message}`); } }
    if (m.platform === "google_meet" && patch.calendar_event_id === null) patch.join_url = null;
  }
  await sb.from("meetings").update(patch).eq("id", id);
  if (status === "cancelled") await record({ kind: "meeting", title: `Meeting cancelled: ${m.attendee_name || m.title}`, body: m.starts_at ? dateTime(m.starts_at) : null, link: `/meetings/${id}`, alert: false });
  revalidatePath("/", "layout");
  return warn.length ? { warning: `Saved, but: ${warn.join(". ")}` } : { ok: true, message: `Marked ${MEETING_STATUS[status].toLowerCase()}.` };
}

export async function sendMeetingEmail(_prev, fd) {
  const { sb } = await requireAdmin();
  const id = s(fd, "id", 40), kind = s(fd, "kind", 20), body = s(fd, "body", 8000);
  const { data: m } = await sb.from("meetings").select("*").eq("id", id).maybeSingle();
  if (!m) return { error: "Not found." };
  if (!m.attendee_email) return { error: "Add the client's email to this meeting first (Edit)." };
  try {
    if (kind === "followup") {
      if (!body) return { error: "Write the follow-up first." };
      const paras = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
      await sendEmail({ to: m.attendee_email, subject: "Thanks for the call · My Scale Media", text: body, html: brandedHtml("Thanks for the call", paras) });
      await sb.from("meetings").update({ followup_sent_at: new Date().toISOString() }).eq("id", id);
    } else {
      if (!m.starts_at) return { error: "Set a date and time first." };
      const c = confirmationText(m);
      await sendEmail({ to: m.attendee_email, subject: c.subject, text: [...c.paras, "", ...c.rows.map(([k, v]) => `${k}: ${v}`)].join("\n"), html: brandedHtml("Your call is confirmed", c.paras, c.rows) });
      await sb.from("meetings").update({ confirmation_sent_at: new Date().toISOString() }).eq("id", id);
    }
  } catch (e) { return { error: e.message }; }
  revalidatePath(`/meetings/${id}`);
  return { message: kind === "followup" ? "Follow-up sent." : "Confirmation sent." };
}

export async function deleteMeeting(id) {
  const { sb } = await requireAdmin();
  const { data: m } = await sb.from("meetings").select("calendar_event_id, zoom_meeting_id, status").eq("id", id).maybeSingle();
  if (m && m.status !== "completed") {
    if (m.calendar_event_id) await cancelCalendarEvent(m.calendar_event_id).catch(() => {});
    if (m.zoom_meeting_id) await deleteZoomMeeting(m.zoom_meeting_id).catch(() => {});
  }
  await sb.from("meetings").delete().eq("id", id);
  revalidatePath("/", "layout");
  redirect("/meetings");
}
