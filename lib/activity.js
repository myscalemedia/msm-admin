// Records an event for the activity feed, the bell (when alert) and browser push.
import "server-only";
import { db } from "./supabase/admin";
import { pushToAll } from "./push";

export async function record({ kind, title, body = null, link = null, alert = true }) {
  const { error } = await db().from("activity").insert({ kind, title: title.slice(0, 200), body: body ? String(body).slice(0, 400) : null, link, alert });
  if (error) console.error("[activity]", error.message);
  if (alert) await pushToAll({ title, body: body ? String(body).slice(0, 160) : "", link: link || "/" }).catch((e) => console.error("[push]", e.message));
}
