"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "../auth";
import { CLIENT_STATUS } from "../format";

const s = (fd, k, max = 300) => String(fd.get(k) || "").trim().slice(0, max);
const SOURCES = ["website", "gmail", "instagram", "facebook", "manual"];

function fields(fd) {
  const row = {
    name: s(fd, "name", 200), email: s(fd, "email", 254).toLowerCase() || null, phone: s(fd, "phone", 60) || null, company: s(fd, "company", 200) || null,
    website: s(fd, "website", 300) || null, instagram: s(fd, "instagram", 200) || null, service: s(fd, "service", 200) || null, budget: s(fd, "budget", 100) || null,
    status: CLIENT_STATUS[s(fd, "status")] ? s(fd, "status") : "lead", notes: s(fd, "notes", 10000) || null,
  };
  const src = s(fd, "source");
  if (SOURCES.includes(src)) row.source = src;
  return row;
}
const problem = (row) => (!row.name ? "Enter the client's name." : row.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(row.email) ? "That email address does not look right." : null);
const dup = (e) => e && (e.code === "23505" || /duplicate/i.test(e.message)) ? "Another client already has that email address." : e && e.message;

export async function createClientAction(_prev, fd) {
  const { sb } = await requireAdmin();
  const row = fields(fd);
  const p = problem(row);
  if (p) return { error: p };
  const { data, error } = await sb.from("clients").insert(row).select("id").single();
  if (error) return { error: dup(error) };
  revalidatePath("/clients");
  redirect(`/clients/${data.id}`);
}

export async function updateClientAction(_prev, fd) {
  const { sb } = await requireAdmin();
  const id = s(fd, "id", 40);
  const row = fields(fd);
  const p = problem(row);
  if (p) return { error: p };
  const { error } = await sb.from("clients").update(row).eq("id", id);
  if (error) return { error: dup(error) };
  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  return { message: "Saved." };
}

export async function setClientStatus(id, status) {
  const { sb } = await requireAdmin();
  if (!CLIENT_STATUS[status]) return { error: "Unknown status." };
  const { error } = await sb.from("clients").update({ status }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/clients", "layout");
  return { ok: true };
}

export async function deleteClientAction(id) {
  const { sb } = await requireAdmin();
  await sb.from("clients").delete().eq("id", id);
  revalidatePath("/clients");
  redirect("/clients");
}

export async function addNoteAction(_prev, fd) {
  const { sb, email } = await requireAdmin();
  const clientId = s(fd, "client_id", 40), body = s(fd, "body", 5000);
  if (!body) return { error: "Write the note first." };
  const { error } = await sb.from("client_notes").insert({ client_id: clientId, body, author_email: email });
  if (error) return { error: error.message };
  revalidatePath(`/clients/${clientId}`);
  return { ok: true, message: "Note added." };
}

export async function deleteNoteAction(id, clientId) {
  const { sb } = await requireAdmin();
  await sb.from("client_notes").delete().eq("id", id);
  revalidatePath(`/clients/${clientId}`);
}
