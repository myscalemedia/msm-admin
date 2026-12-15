<?php
// Zoom (user-managed OAuth app with PKCE): create, move and delete meetings.
// API: https://developers.zoom.us/docs/api/meetings/
declare(strict_types=1);

function zoom_basic(): string { return 'Authorization: Basic ' . base64_encode(setting('zoom_client_id') . ':' . setting('zoom_client_secret')); }

function zoom_auth_url(array $st): string {
  return 'https://zoom.us/oauth/authorize?' . http_build_query(['response_type' => 'code', 'client_id' => setting('zoom_client_id'), 'redirect_uri' => oauth_redirect_uri('zoom'), 'state' => $st['state'], 'code_challenge' => $st['challenge'], 'code_challenge_method' => 'S256'], '', '&', PHP_QUERY_RFC3986);
}

function zoom_token(array $body): array {
  $r = http('POST', 'https://zoom.us/oauth/token', ['headers' => [zoom_basic()], 'form' => $body, 'timeout' => 15]);
  $d = $r['json'] ?? [];
  if ($r['status'] >= 400) throw new ApiError((string) ($d['reason'] ?? $d['error_description'] ?? $d['error'] ?? "Zoom answered {$r['status']}"), $r['status'], (string) ($d['error'] ?? ''));
  return $d;
}

function zoom_exchange(string $code, string $verifier): array {
  $t = zoom_token(['grant_type' => 'authorization_code', 'code' => $code, 'redirect_uri' => oauth_redirect_uri('zoom'), 'code_verifier' => $verifier]);
  $me = [];
  try { $me = http('GET', 'https://api.zoom.us/v2/users/me', ['headers' => ['Authorization: Bearer ' . $t['access_token']]])['json'] ?? []; } catch (Throwable) {}
  return [
    'secrets' => ['access_token' => $t['access_token'], 'refresh_token' => $t['refresh_token'] ?? null, 'expires_at' => time() + (int) ($t['expires_in'] ?? 3600)],
    'email' => (string) ($me['email'] ?? ''), 'id' => (string) ($me['id'] ?? ''), 'scopes' => array_values(array_filter(preg_split('/[ ,]+/', (string) ($t['scope'] ?? '')))),
  ];
}

function zoom_revoke(): void {
  $s = get_secrets('zoom');
  if (!empty($s['access_token'])) { try { http('POST', 'https://zoom.us/oauth/revoke?token=' . rawurlencode($s['access_token']), ['headers' => [zoom_basic()], 'timeout' => 8]); } catch (Throwable) {} }
}

function zoom_access_token(bool $force = false): string {
  $s = get_secrets('zoom');
  if (!$s || empty($s['access_token'])) throw new NotConnected('zoom');
  if (!$force && ($s['expires_at'] ?? 0) > time() + 60) return $s['access_token'];
  try {
    $t = zoom_token(['grant_type' => 'refresh_token', 'refresh_token' => (string) ($s['refresh_token'] ?? '')]);
  } catch (ApiError $e) {
    if (in_array($e->errCode, ['invalid_grant', 'invalid_request'], true)) { mark_error('zoom', 'Zoom access expired or was removed. Reconnect.'); throw new NotConnected('zoom', 'Zoom access expired. Reconnect it on the Integrations page.'); }
    throw $e;
  }
  save_secrets('zoom', ['access_token' => $t['access_token'], 'refresh_token' => $t['refresh_token'] ?? $s['refresh_token'], 'expires_at' => time() + (int) ($t['expires_in'] ?? 3600)]);
  return $t['access_token'];
}

function zoom_api(string $method, string $path, ?array $json = null): array {
  $go = function (string $t) use ($method, $path, $json) { $o = ['headers' => ["Authorization: Bearer $t"], 'timeout' => 20]; if ($json !== null) $o['json'] = $json; return http($method, "https://api.zoom.us/v2$path", $o); };
  $r = $go(zoom_access_token());
  if ($r['status'] === 401) $r = $go(zoom_access_token(true));
  if ($r['status'] >= 400) throw new ApiError((string) ($r['json']['message'] ?? "Zoom answered {$r['status']}"), $r['status']);
  return $r['json'] ?? [];
}

function zoom_create(string $title, string $startUtc, int $minutes, string $agenda = ''): array {
  $m = zoom_api('POST', '/users/me/meetings', ['topic' => mb_substr($title, 0, 200), 'type' => 2, 'start_time' => gmdate('Y-m-d\TH:i:s\Z', utc_ts($startUtc)), 'duration' => $minutes, 'agenda' => mb_substr($agenda, 0, 2000), 'settings' => ['join_before_host' => false, 'waiting_room' => true]]);
  return ['meetingId' => (string) ($m['id'] ?? ''), 'joinUrl' => $m['join_url'] ?? null];
}
function zoom_update(string $id, string $title, string $startUtc, int $minutes): void {
  zoom_api('PATCH', '/meetings/' . rawurlencode($id), ['topic' => mb_substr($title, 0, 200), 'start_time' => gmdate('Y-m-d\TH:i:s\Z', utc_ts($startUtc)), 'duration' => $minutes]);
}
function zoom_delete(string $id): void {
  try { zoom_api('DELETE', '/meetings/' . rawurlencode($id)); } catch (ApiError $e) { if ($e->status !== 404) throw $e; }
}
