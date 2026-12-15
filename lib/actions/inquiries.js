"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "../auth";
import { INQUIRY_STATUS } from "../format";

export async function setInquiryStatus(id, status) {
  const { sb } = await requireAdmin();
  if (!INQUIRY_STATUS[status]) return { error: "Unknown status." };
  const { error } = await sb.from("website_inquiries").update({ status }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
