"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "../auth";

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
