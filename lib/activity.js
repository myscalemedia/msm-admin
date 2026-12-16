// Records an event for the activity feed, the bell (when alert), phone/browser push, and, for a client getting in
// touch (new email, Instagram or Facebook message, website inquiry, meeting request), an alert email.
import "server-only";
import { db } from "./db";
import { pushToAll } from "./push";

export async function record({ kind, title, body = null, link = null, alert = true }) {
  const { error } = await db().from("activity").insert({ kind, title: title.slice(0, 200), body: body ? String(body).slice(0, 400) : null, link, alert });
  if (error) console.error("[activity]", error.message);
  if (!alert) return;
  const short = body ? String(body).slice(0, 160) : "";
  const { CLIENT_KINDS, emailAlert } = await import("./notify"); // loaded here: notify -> mail -> gmail -> ingest -> activity
  await Promise.all([
    pushToAll({ title, body: short, link: link || "/", kind }).catch((e) => console.error("[push]", e.message)),
    CLIENT_KINDS.has(kind) ? emailAlert({ kind, title, body: body ? String(body).slice(0, 400) : "", link }) : null,
  ]);
}
