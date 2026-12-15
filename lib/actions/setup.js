"use server";
import { revalidatePath } from "next/cache";
import { schemaState, installSchema } from "../setup";
import { getSession } from "../auth";

// Allowed while the tables are missing (nothing to protect yet), or for a signed-in admin.
export async function installSchemaAction() {
  const state = await schemaState();
  if (state === "no_db") return { error: "There is no database yet. In Netlify: Data & Storage, Database, create one, then redeploy." };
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
  return { message: "The database is ready." };
}
