"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "../auth";
import { saveAlertSettings, parseEmails, validEmail, emailAlert } from "../notify";
import { pushToAll } from "../push";

export async function markActivityRead(id) {
  const { sb } = await requireAdmin();
  await sb.from("activity").update({ read_at: new Date().toISOString() }).eq("id", id).is("read_at", null);
  revalidatePath("/", "layout");
}

export async function markAllActivityRead() {
  const { sb } = await requireAdmin();
  await sb.from("activity").update({ read_at: new Date().toISOString() }).eq("alert", true).is("read_at", null);
  revalidatePath("/", "layout");
}

// Email alerts: on/off and who gets them (owner only).
export async function saveEmailAlerts(_prev, formData) {
  const { role } = await requireAdmin();
  if (role !== "owner") return { error: "Only the owner can change this." };
  const emails = parseEmails(formData.get("emails"));
  const bad = emails.filter((e) => !validEmail(e));
  if (bad.length) return { error: `Not an email address: ${bad.slice(0, 3).join(", ")}` };
  if (emails.length > 10) return { error: "Ten addresses at most." };
  await saveAlertSettings({ email_on: formData.get("email_on") === "on", emails });
  revalidatePath("/settings");
  return { message: "Saved." };
}

export async function sendTestEmailAlert() {
  await requireAdmin();
  const r = await emailAlert({ kind: "test", title: "Test alert from your dashboard", body: "If you can read this, email alerts for new client messages work.", link: "/settings", test: true });
  revalidatePath("/settings");
  if (r.skipped === "nobody") return { error: "Nobody to send to: add an address first." };
  if (r.error && !r.sent) return { error: r.error };
  return { message: `Test email sent to ${r.sent} address${r.sent === 1 ? "" : "es"}.${r.error ? ` Some failed: ${r.error}` : ""}` };
}

// Phones and browsers that get push alerts.
export async function sendTestPush(endpoint) {
  await requireAdmin();
  const sent = await pushToAll({ title: "Test alert", body: "Phone and browser alerts work.", link: "/settings", kind: "inquiry" }, endpoint ? { only: endpoint } : {});
  revalidatePath("/settings");
  return sent ? { message: `Sent to ${sent} device${sent === 1 ? "" : "s"}. It should appear in a few seconds.` } : { error: "Not delivered. The device may have switched alerts off; turn them on again on that device." };
}

export async function removeDevice(endpoint) {
  const { sb } = await requireAdmin();
  await sb.from("push_subscriptions").delete().eq("endpoint", String(endpoint || ""));
  revalidatePath("/settings");
  return { message: "Removed." };
}
