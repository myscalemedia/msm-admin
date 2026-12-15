// The short-lived cookie that carries an OAuth sign-in's state and PKCE verifier between "connect" and "callback".
import "server-only";
import { seal, unseal, randomToken, sha256b64url, safeEqual } from "./crypto";

export const OAUTH_COOKIE = "msm_oauth";

export function newOAuthState(provider) {
  const state = randomToken(24), verifier = randomToken(48);
  return { state, verifier, challenge: sha256b64url(verifier), cookie: seal({ provider, state, verifier, exp: Date.now() + 10 * 60000 }) };
}

export function readOAuthState(cookieValue, provider, state) {
  let s = null;
  try { s = unseal(cookieValue); } catch { return null; }
  if (!s || s.provider !== provider || s.exp < Date.now() || !safeEqual(s.state, state)) return null;
  return s;
}
