// Google Calendar events, with a Google Meet link when asked. The client gets Google's calendar invite.
// API: https://developers.google.com/calendar/api/v3/reference/events
import "server-only";
import { googleApi } from "./google";
import { randomToken } from "../crypto";

const EVENTS = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const range = (start, minutes) => ({ start: { dateTime: new Date(start).toISOString() }, end: { dateTime: new Date(new Date(start).getTime() + minutes * 60000).toISOString() } });

export async function createCalendarEvent({ title, start, minutes, attendeeEmail, description, meet }) {
  const body = {
    summary: title, description: description || "", ...range(start, minutes),
    attendees: attendeeEmail ? [{ email: attendeeEmail }] : [],
    ...(meet ? { conferenceData: { createRequest: { requestId: randomToken(12), conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
  };
  const ev = await googleApi("google_calendar", `${EVENTS}?conferenceDataVersion=1&sendUpdates=${attendeeEmail ? "all" : "none"}`, { method: "POST", body: JSON.stringify(body) });
  const video = ev.hangoutLink || ((ev.conferenceData && ev.conferenceData.entryPoints) || []).find((e) => e.entryPointType === "video")?.uri || null;
  return { eventId: ev.id, joinUrl: video, htmlLink: ev.htmlLink };
}

export async function updateCalendarEvent(eventId, { title, start, minutes, description, attendeeEmail }) {
  const body = { ...(title ? { summary: title } : {}), ...(start ? range(start, minutes) : {}), ...(description !== undefined ? { description } : {}) };
  return googleApi("google_calendar", `${EVENTS}/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=${attendeeEmail ? "all" : "none"}`, { method: "PATCH", body: JSON.stringify(body) });
}

export async function cancelCalendarEvent(eventId, { notify = true } = {}) {
  try {
    await googleApi("google_calendar", `${EVENTS}/${encodeURIComponent(eventId)}?sendUpdates=${notify ? "all" : "none"}`, { method: "DELETE" });
  } catch (e) {
    if (e.status !== 404 && e.status !== 410) throw e;
  }
}
