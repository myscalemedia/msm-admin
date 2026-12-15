"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { query } from "../db";
import { env, dbReady } from "../env";
import { safeEqual } from "../crypto";
import { baseUrl, safeNext } from "../base";
import { sendEmail, brandedHtml, mailReady } from "../mail";
import { schemaState, adminCount } from "../setup";
import {
  getSession, hashPassword, verifyPassword, passwordProblem, startSession, endSession, clientIp, tokenHash, newToken,
} from "../auth";

const str = (fd, k) => String(fd.get(k) || "").trim();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TOO_MANY = "Too many tries. Wait 15 minutes and try again.";

async function tooManyTries(email) {
  const ip = await clientIp();
  const [r] = await query(`select count(*) filter (where ip = $1)::int as by_ip, count(*) filter (where email = $2)::int as by_email
    from public.login_attempts where at > now() - interval '15 minutes'`, [ip, email]);
  return r.by_ip >= 10 || r.by_email >= 6;
}
const noteFailure = async (email) => query("insert into public.login_attempts (ip, email) values ($1, $2)", [await clientIp(), email]).catch(() => {});

export async function signIn(_prev, fd) {
  if (!dbReady() || (await schemaState()) !== "installed") redirect("/setup");
  const email = str(fd, "email").toLowerCase(), password = String(fd.get("password") || "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  if (await tooManyTries(email)) return { error: TOO_MANY, email };
  const [user] = await query("select user_id, password_hash from public.admin_users where lower(email) = $1", [email]);
  // the same work and the same answer whether or not the account exists
  const good = await verifyPassword(password, user ? user.password_hash : "scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA$AAAA");
  if (!user || !good) {
    await noteFailure(email);
    return { error: "That email and password don't match an account.", email };
  }
  await query("delete from public.login_attempts where email = $1", [email]);
  await startSession(user.user_id);
  redirect(safeNext(str(fd, "next")));
}

export async function signOut() {
  await endSession();
  redirect("/login?e=signed-out");
}

// A one-hour reset link for this account. Returns the link (to email or show).
async function makeResetLink(userId, hours = 1) {
  const token = newToken();
  await query("insert into public.password_resets (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(hours => $3))", [tokenHash(token), userId, hours]);
  return `${await baseUrl()}/reset-password?token=${token}`;
}

export async function requestReset(_prev, fd) {
  const email = str(fd, "email").toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter your email address." };
  if (!(await mailReady())) return { error: "Email sending is not set up yet, so no link can be sent. Use the reset code below instead." };
  if (await tooManyTries(email)) return { error: TOO_MANY };
  await noteFailure(email); // counts towards the limit, so links cannot be requested endlessly
  const [user] = await query("select user_id from public.admin_users where lower(email) = $1", [email]);
  if (user) {
    const link = await makeResetLink(user.user_id);
    try {
      await sendEmail({
        to: email, subject: "Reset your password · My Scale Media admin",
        text: `Someone asked to reset the password for the My Scale Media admin.\n\nChoose a new password here (the link works for one hour, once):\n${link}\n\nIf it wasn't you, ignore this email.`,
        html: brandedHtml("Reset your password", ["Someone asked to reset the password for the My Scale Media admin.", "The link works for one hour, once. If it wasn't you, ignore this email."], [["New password", link]]),
      });
    } catch (e) {
      console.error("[reset email]", e.message);
    }
  }
  // the same answer whether or not the account exists
  return { ok: true, message: "If that email has an account, a reset link is on its way. It works for one hour." };
}

// Without email: the RESET_CODE environment variable (set in Netlify by the account owner) proves who is asking.
export async function resetWithCode(_prev, fd) {
  const email = str(fd, "email").toLowerCase(), code = str(fd, "code");
  if (!env.resetCode) return { error: "No reset code is set. In Netlify: Project configuration, Environment variables, add RESET_CODE, redeploy, then try again." };
  if (!EMAIL.test(email) || !code) return { error: "Enter your email and the reset code." };
  if (await tooManyTries(email)) return { error: TOO_MANY };
  const [user] = await query("select user_id from public.admin_users where lower(email) = $1", [email]);
  if (!user || !safeEqual(code, env.resetCode)) {
    await noteFailure(email);
    return { error: "That email and reset code don't match." };
  }
  redirect(await makeResetLink(user.user_id).then((l) => new URL(l).pathname + new URL(l).search));
}

export async function setNewPassword(_prev, fd) {
  const token = str(fd, "token"), password = String(fd.get("password") || ""), confirm = String(fd.get("confirm") || "");
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== confirm) return { error: "The two passwords are different." };
  const [r] = await query("select user_id from public.password_resets where token_hash = $1 and used_at is null and expires_at > now()", [tokenHash(token)]);
  if (!r) return { error: "This link has expired or was already used. Ask for a new one." };
  await query("update public.password_resets set used_at = now() where token_hash = $1", [tokenHash(token)]);
  await query("update public.admin_users set password_hash = $2, password_changed_at = now() where user_id = $1", [r.user_id, await hashPassword(password)]);
  await query("delete from public.sessions where user_id = $1", [r.user_id]); // signs out every browser
  redirect("/login?e=reset");
}

export async function changePassword(_prev, fd) {
  const current = String(fd.get("current") || ""), password = String(fd.get("password") || ""), confirm = String(fd.get("confirm") || "");
  const s = await getSession();
  if (s.state !== "admin") return { error: "Sign in again." };
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  if (password !== confirm) return { error: "The two new passwords are different." };
  const [u] = await query("select password_hash from public.admin_users where user_id = $1", [s.user.id]);
  if (!u || !(await verifyPassword(current, u.password_hash))) return { error: "Your current password is not right." };
  await query("update public.admin_users set password_hash = $2, password_changed_at = now() where user_id = $1", [s.user.id, await hashPassword(password)]);
  await query("delete from public.sessions where user_id = $1", [s.user.id]);
  await startSession(s.user.id); // this browser stays signed in, every other one is signed out
  return { ok: true, message: "Password changed. Other browsers are signed out." };
}

// The setup page: the first account, which becomes the owner. Only while there is no account at all.
export async function createOwner(_prev, fd) {
  if ((await schemaState()) !== "installed") return { error: "Set up the database first." };
  const name = str(fd, "name").slice(0, 120), email = str(fd, "email").toLowerCase(), password = String(fd.get("password") || ""), confirm = String(fd.get("confirm") || "");
  if (!EMAIL.test(email)) return { error: "Enter a valid email address.", name, email };
  if (env.adminEmails.length && !env.adminEmails.includes(email)) return { error: "This email is not in ADMIN_EMAILS.", name, email };
  const problem = passwordProblem(password);
  if (problem) return { error: problem, name, email };
  if (password !== confirm) return { error: "The two passwords are different.", name, email };
  const hash = await hashPassword(password);
  // inserted only if there is still no account (two people racing cannot both become owner)
  const rows = await query(`insert into public.admin_users (email, name, role, password_hash)
    select $1, $2, 'owner', $3 where not exists (select 1 from public.admin_users) returning user_id`, [email, name || null, hash]);
  if (!rows.length) return { error: "An owner already exists. Sign in instead." };
  await startSession(rows[0].user_id);
  redirect("/?welcome=1");
}

// Settings, owner only: add a team member. They get a link (72 hours) to choose their own password.
export async function addAdmin(_prev, fd) {
  const s = await getSession();
  if (s.state !== "admin" || s.role !== "owner") return { error: "Only the owner can add people." };
  const email = str(fd, "email").toLowerCase();
  if (!EMAIL.test(email)) return { error: "Enter a valid email address.", email };
  const rows = await query(`insert into public.admin_users (email, role, password_hash) values ($1, 'admin', $2)
    on conflict do nothing returning user_id`, [email, `locked$${newToken()}`]);
  if (!rows.length) return { error: "That email can already sign in.", email };
  const link = await makeResetLink(rows[0].user_id, 72);
  revalidatePath("/settings");
  try {
    await sendEmail({
      to: email, subject: "You can now use the My Scale Media admin",
      text: `You were added to the My Scale Media admin.\n\nChoose your password here (the link works for 72 hours, once):\n${link}`,
      html: brandedHtml("You were added to the admin", ["You were added to the My Scale Media admin. Choose your password with the link below; it works for 72 hours, once."], [["Choose a password", link]]),
    });
    return { ok: true, message: `Added. ${email} was emailed a link to choose a password.`, link };
  } catch {
    return { ok: true, message: `Added. Email could not be sent, so send ${email} this link yourself (it works for 72 hours, once):`, link };
  }
}

export async function removeAdmin(fd) {
  const s = await getSession();
  if (s.state !== "admin" || s.role !== "owner") return;
  const id = String(fd.get("user_id") || "");
  if (!id || id === s.user.id) return;
  await query("delete from public.admin_users where user_id = $1 and role <> 'owner'", [id]);
  revalidatePath("/settings");
}

export async function ownerExists() {
  return (await adminCount()) > 0;
}
