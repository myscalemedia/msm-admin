// Zoom (user-managed OAuth app with PKCE): create, move and delete meetings.
// API: https://developers.zoom.us/docs/api/meetings/
import "server-only";
import { env } from "../env";
import { getSecrets, saveSecrets, markError, NotConnected } from "./store";

const basic = () => "Basic " + Buffer.from(`${env.zoom.clientId}:${env.zoom.clientSecret}`).toString("base64");

export function zoomAuthUrl({ state, challenge, redirectUri }) {
  const p = new URLSearchParams({ response_type: "code", client_id: env.zoom.clientId, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: "S256" });
  return `https://zoom.us/oauth/authorize?${p}`;
}

async function token(body) {
  const res = await fetch("https://zoom.us/oauth/token", { method: "POST", headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.reason || data.error_description || data.error || `Zoom answered ${res.status}`); e.code = data.error; throw e; }
  return data;
}

export async function zoomExchange(code, verifier, redirectUri) {
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri, code_verifier: verifier });
  const secrets = { access_token: t.access_token, refresh_token: t.refresh_token, expires_at: Date.now() + (t.expires_in || 3600) * 1000 };
  const me = await fetch("https://api.zoom.us/v2/users/me", { headers: { Authorization: `Bearer ${t.access_token}` } }).then((r) => r.json()).catch(() => ({}));
  return { secrets, email: me.email || "", id: me.id || "", scopes: String(t.scope || "").split(/[ ,]+/).filter(Boolean) };
}

export async function zoomRevoke() {
  const s = await getSecrets("zoom");
  if (s && s.access_token) await fetch(`https://zoom.us/oauth/revoke?token=${encodeURIComponent(s.access_token)}`, { method: "POST", headers: { Authorization: basic() } }).catch(() => {});
}

async function accessToken(force = false) {
  const s = await getSecrets("zoom");
  if (!s || !s.access_token) throw new NotConnected("zoom");
  if (!force && s.expires_at > Date.now() + 60000) return s.access_token;
  try {
    const t = await token({ grant_type: "refresh_token", refresh_token: s.refresh_token });
    await saveSecrets("zoom", { access_token: t.access_token, refresh_token: t.refresh_token || s.refresh_token, expires_at: Date.now() + (t.expires_in || 3600) * 1000 });
    return t.access_token;
  } catch (e) {
    if (e.code === "invalid_grant" || e.code === "invalid_request") { await markError("zoom", "Zoom access expired or was removed. Reconnect."); throw new NotConnected("zoom", "Zoom access expired. Reconnect it on the Integrations page."); }
    throw e;
  }
}

async function zoomApi(path, init = {}) {
  let t = await accessToken();
  const go = (tok) => fetch(`https://api.zoom.us/v2${path}`, { ...init, headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000) });
  let res = await go(t);
  if (res.status === 401) { t = await accessToken(true); res = await go(t); }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error((data && data.message) || `Zoom answered ${res.status}`); e.status = res.status; throw e; }
  return data;
}

export async function createZoomMeeting({ title, start, minutes, agenda }) {
  const m = await zoomApi("/users/me/meetings", { method: "POST", body: JSON.stringify({
    topic: title.slice(0, 200), type: 2, start_time: new Date(start).toISOString().replace(/\.\d{3}Z$/, "Z"), duration: minutes, agenda: (agenda || "").slice(0, 2000),
    settings: { join_before_host: false, waiting_room: true },
  }) });
  return { meetingId: String(m.id), joinUrl: m.join_url };
}

export async function updateZoomMeeting(id, { title, start, minutes }) {
  await zoomApi(`/meetings/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({
    ...(title ? { topic: title.slice(0, 200) } : {}), ...(start ? { start_time: new Date(start).toISOString().replace(/\.\d{3}Z$/, "Z"), duration: minutes } : {}),
  }) });
}

export async function deleteZoomMeeting(id) {
  try { await zoomApi(`/meetings/${encodeURIComponent(id)}`, { method: "DELETE" }); }
  catch (e) { if (e.status !== 404) throw e; }
}
