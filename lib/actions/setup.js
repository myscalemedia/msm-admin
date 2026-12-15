"use server";
import { revalidatePath } from "next/cache";
import { schemaState, installSchema } from "../setup";
import { getSession } from "../auth";

// Allowed while the tables are missing (nothing to protect yet), or for a signed-in admin.
export async function installSchemaAction() {
  const state = await schemaState();
  if (state === "no_supabase") return { error: "Add the Supabase settings first." };
  if (state === "installed") {
    const s = await getSession();
    if (s.state !== "admin") return { message: "The database is already set up." };
  }
  try {
    await installSchema();
  } catch (e) {
    return { error: e.message };
  }
  revalidatePath("/setup");
  return { message: "Database tables are ready." };
}
