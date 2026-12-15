// Supabase with the server key (service role). It bypasses Row Level Security, so it is used only where no person
// is signed in: webhooks, syncing, stored tokens. Never import this from a client component.
import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "../env";

let client = null;
export const db = () =>
  (client ||= createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false, autoRefreshToken: false } }));
