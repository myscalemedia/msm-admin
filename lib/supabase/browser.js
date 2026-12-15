"use client";
// Supabase in the browser: only for live updates (Realtime). The URL and public key come from the server layout.
import { createBrowserClient } from "@supabase/ssr";

let client = null;
export const browserSupabase = (url, key) => (client ||= createBrowserClient(url, key));
