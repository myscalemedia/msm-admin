// Google sign-in (OAuth 2.0 with PKCE) for Gmail and Google Calendar, and authorised calls to Google APIs.
// Each is connected on its own (its own scopes and tokens); they may use the same Google account.
import "server-only";
import { appKeys } from "../appkeys";
import { getSecrets, saveSecrets, markError, NotConnected } from "./store";

export const GOOGLE_SCOPES = {
  // read, label (read/unread) and send mail; no deleting
  gmail: ["openid", "email", "https://www.googleapis.com/auth/gmail.modify"],
  // create, change and cancel events (Google Meet links come with the events)
  google_calendar: ["openid", "email", "https://www.googleapis.com/auth/calendar.events"],
};

export async function googleAuthUrl(provider, { state, challenge, redirectUri }) {
  const { google } = await appKeys();
  const p = new URLSearchParams({
    client_id: google.clientId, redirect_uri: redirectUri, response_type: "code", scope: GOOGLE_SCOPES[provider].join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "false", state, code_challenge: challenge, code_challenge_method: "S256",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body) {
  const { google } = await appKeys();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: google.clientId, client_secret: google.clientSecret, ...body }), signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error_description || data.error || `Google answered ${res.status}`); e.code = data.error; throw e; }
  return data;
}

export async function googleExchange(code, verifier, redirectUri) {
  const t = await tokenRequest({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirectUri });
  const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { Authorization: `Bearer ${t.access_token}` } }).then((r) => r.json()).catch(() => ({}));
  return {
    secrets: { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (t.expires_in || 3600) * 1000 },
    scopes: String(t.scope || "").split(" ").filter(Boolean), email: info.email || "", sub: info.sub || "",
  };
}

export async function googleRevoke(provider) {
  const s = await getSecrets(provider);
  const token = s && (s.refresh_token || s.access_token);
  if (token) await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => {});
}

async function accessToken(provider, force = false) {
  const s = await getSecrets(provider);
  if (!s || !s.access_token) throw new NotConnected(provider);
  if (!force && s.expires_at && s.expires_at > Date.now() + 60000) return s.access_token;
  if (!s.refresh_token) throw new NotConnected(provider, "Google did not give a refresh token. Disconnect and connect again.");
  try {
    const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: s.refresh_token });
    const next = { ...s, access_token: t.access_token, expires_at: Date.now() + (t.expires_in || 3600) * 1000, ...(t.refresh_token ? { refresh_token: t.refresh_token } : {}) };
    await saveSecrets(provider, next);
    return next.access_token;
  } catch (e) {
    if (e.code === "invalid_grant") {
      await markError(provider, "Google access expired or was removed. Reconnect.");
      throw new NotConnected(provider, "Google access expired or was removed. Reconnect it on the Integrations page.");
    }
    throw e;
  }
}

// fetch() to a Google API with the stored token; refreshes it once on 401. Returns parsed JSON (or null for 204).
export async function googleApi(provider, url, init = {}) {
  let token = await accessToken(provider);
  const go = (t) => fetch(url, { ...init, headers: { Authorization: `Bearer ${t}`, ...(init.body && typeof init.body === "string" ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) }, signal: AbortSignal.timeout(25000) });
  let res = await go(token);
  if (res.status === 401) { token = await accessToken(provider, true); res = await go(token); }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (data && data.error && (data.error.message || data.error)) || `Google answered ${res.status}`;
    const e = new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
    e.status = res.status;
    throw e;
  }
  return data;
}
