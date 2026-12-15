<?php
// Google sign-in (OAuth 2.0 with PKCE) for Gmail and Google Calendar, and authorised calls to Google APIs.
// Each is connected on its own (its own scopes and tokens); they may use the same Google account.
declare(strict_types=1);

const GOOGLE_SCOPES = [
  // read, label (read/unread) and send mail; no deleting
  'gmail' => ['openid', 'email', 'https://www.googleapis.com/auth/gmail.modify'],
  // create, change and cancel events (Google Meet links come with the events)
  'google_calendar' => ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'],
];

function google_auth_url(string $provider, array $st): string {
  return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
    'client_id' => setting('google_client_id'), 'redirect_uri' => oauth_redirect_uri($provider), 'response_type' => 'code', 'scope' => implode(' ', GOOGLE_SCOPES[$provider]),
    'access_type' => 'offline', 'prompt' => 'consent', 'include_granted_scopes' => 'false', 'state' => $st['state'], 'code_challenge' => $st['challenge'], 'code_challenge_method' => 'S256',
  ], '', '&', PHP_QUERY_RFC3986);
}

function google_token_request(array $body): array {
  $r = http('POST', 'https://oauth2.googleapis.com/token', ['form' => array_merge(['client_id' => setting('google_client_id'), 'client_secret' => setting('google_client_secret')], $body), 'timeout' => 15]);
  $d = $r['json'] ?? [];
  if ($r['status'] >= 400) throw new ApiError((string) ($d['error_description'] ?? $d['error'] ?? "Google answered {$r['status']}"), $r['status'], (string) ($d['error'] ?? ''));
  return $d;
}

function google_exchange(string $provider, string $code, string $verifier): array {
  $t = google_token_request(['grant_type' => 'authorization_code', 'code' => $code, 'code_verifier' => $verifier, 'redirect_uri' => oauth_redirect_uri($provider)]);
  $info = [];
  try { $info = http('GET', 'https://openidconnect.googleapis.com/v1/userinfo', ['headers' => ['Authorization: Bearer ' . $t['access_token']]])['json'] ?? []; } catch (Throwable) {}
  return [
    'secrets' => ['access_token' => $t['access_token'], 'refresh_token' => $t['refresh_token'] ?? null, 'expires_at' => time() + (int) ($t['expires_in'] ?? 3600)],
    'scopes' => array_values(array_filter(explode(' ', (string) ($t['scope'] ?? '')))), 'email' => (string) ($info['email'] ?? ''), 'sub' => (string) ($info['sub'] ?? ''),
  ];
}

function google_revoke(string $provider): void {
  $s = get_secrets($provider);
  $token = $s['refresh_token'] ?? $s['access_token'] ?? null;
  if ($token) { try { http('POST', 'https://oauth2.googleapis.com/revoke?token=' . rawurlencode($token), ['timeout' => 8]); } catch (Throwable) {} }
}

function google_access_token(string $provider, bool $force = false): string {
  $s = get_secrets($provider);
  if (!$s || empty($s['access_token'])) throw new NotConnected($provider);
  if (!$force && !empty($s['expires_at']) && $s['expires_at'] > time() + 60) return $s['access_token'];
  if (empty($s['refresh_token'])) throw new NotConnected($provider, 'Google did not give a refresh token. Disconnect and connect again.');
  try {
    $t = google_token_request(['grant_type' => 'refresh_token', 'refresh_token' => $s['refresh_token']]);
  } catch (ApiError $e) {
    if ($e->errCode === 'invalid_grant') {
      mark_error($provider, 'Google access expired or was removed. Reconnect.');
      throw new NotConnected($provider, 'Google access expired or was removed. Reconnect it on the Integrations page.');
    }
    throw $e;
  }
  $s['access_token'] = $t['access_token'];
  $s['expires_at'] = time() + (int) ($t['expires_in'] ?? 3600);
  if (!empty($t['refresh_token'])) $s['refresh_token'] = $t['refresh_token'];
  save_secrets($provider, $s);
  return $s['access_token'];
}

// A Google API call with the stored token; refreshes it once on 401. Returns the JSON (or [] for an empty answer).
function google_api(string $provider, string $method, string $url, ?array $json = null): array {
  $go = function (string $t) use ($method, $url, $json) {
    $o = ['headers' => ["Authorization: Bearer $t"]];
    if ($json !== null) $o['json'] = $json;
    return http($method, $url, $o);
  };
  $r = $go(google_access_token($provider));
  if ($r['status'] === 401) $r = $go(google_access_token($provider, true));
  if ($r['status'] >= 400) {
    $err = $r['json']['error'] ?? null;
    $msg = is_array($err) ? (string) ($err['message'] ?? 'Google error') : (string) ($err ?: "Google answered {$r['status']}");
    throw new ApiError($msg, $r['status']);
  }
  return $r['json'] ?? [];
}
