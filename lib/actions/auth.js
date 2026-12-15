"use server";
import { redirect } from "next/navigation";
import { supabaseServer } from "../supabase/server";
import { getSession } from "../auth";
import { baseUrl, safeNext } from "../base";
import { supabaseReady } from "../env";

const str = (fd, k) => String(fd.get(k) || "").trim();

export async function signIn(_prev, fd) {
  if (!supabaseReady()) return { error: "The dashboard is not set up yet. Open /setup." };
  const email = str(fd, "email").toLowerCase(), password = String(fd.get("password") || "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    const down = error.name === "AuthRetryableFetchError" || error.status === 0 || /fetch failed|network/i.test(error.message || "");
    const msg = down ? "The sign-in service could not be reached. Check the Supabase settings, or try again in a minute."
      : /rate|too many/i.test(error.message) ? "Too many tries. Wait a few minutes and try again." : "That email and password don't match an account.";
    return { error: msg, email };
  }
  const s = await getSession();
  if (s.state === "schema") redirect("/setup");
  if (s.state !== "admin") {
    await sb.auth.signOut();
    return { error: "This account is not allowed to use the dashboard.", email };
  }
  redirect(safeNext(str(fd, "next")));
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/login?e=signed-out");
}

export async function requestReset(_prev, fd) {
  const email = str(fd, "email").toLowerCase();
  if (!email) return { error: "Enter your email address." };
  const sb = await supabaseServer();
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${await baseUrl()}/auth/callback?next=/reset-password` });
  if (error && /rate/i.test(error.message)) return { error: "Too many reset emails. Wait a while and try again." };
  // Same answer whether or not the account exists.
  return { ok: true, message: "If that email has an account, a reset link is on its way. It works for one hour." };
}

export async function setNewPassword(_prev, fd) {
  const password = String(fd.get("password") || ""), confirm = String(fd.get("confirm") || "");
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password !== confirm) return { error: "The two passwords are different." };
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data?.user) return { error: "The reset link has expired. Ask for a new one." };
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: error.message };
  redirect("/?password=changed");
}

export async function changePassword(_prev, fd) {
  const current = String(fd.get("current") || ""), password = String(fd.get("password") || ""), confirm = String(fd.get("confirm") || "");
  const s = await getSession();
  if (s.state !== "admin") return { error: "Sign in again." };
  if (password.length < 10) return { error: "Use at least 10 characters." };
  if (password !== confirm) return { error: "The two new passwords are different." };
  const sb = await supabaseServer();
  const check = await sb.auth.signInWithPassword({ email: s.email, password: current });
  if (check.error) return { error: "Your current password is not right." };
  const { error } = await sb.auth.updateUser({ password });
  if (error) return { error: error.message };
  return { ok: true, message: "Password changed." };
}
