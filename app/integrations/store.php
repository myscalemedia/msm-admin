<?php
// Connection status (integrations table) and tokens (integration_secrets, encrypted), plus a small HTTP client.
declare(strict_types=1);

const PROVIDERS = ['gmail', 'google_calendar', 'zoom', 'meta'];
const PROVIDER_NAMES = ['gmail' => 'Gmail', 'google_calendar' => 'Google Calendar', 'zoom' => 'Zoom', 'meta' => 'Instagram and Facebook'];

// Thrown when an integration is not connected, or its access was withdrawn.
class NotConnected extends RuntimeException {
  public string $provider;
  public function __construct(string $provider, ?string $msg = null) { $this->provider = $provider; parent::__construct($msg ?? ((PROVIDER_NAMES[$provider] ?? $provider) . ' is not connected')); }
}
// An outside API said no.
class ApiError extends RuntimeException {
  public int $status; public string $errCode; public array $data;
  public function __construct(string $msg, int $status = 0, string $errCode = '', array $data = []) { parent::__construct($msg); $this->status = $status; $this->errCode = $errCode; $this->data = $data; }
}

// HTTP with curl. $o: headers (list), json (array), form (array), body (string), timeout (s).
// Returns ['status' => int, 'body' => string, 'json' => array|null].
function http(string $method, string $url, array $o = []): array {
  $headers = $o['headers'] ?? [];
  $body = null;
  if (array_key_exists('json', $o)) { $body = json_encode($o['json'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE); $headers[] = 'Content-Type: application/json'; }
  elseif (isset($o['form'])) { $body = http_build_query($o['form'], '', '&', PHP_QUERY_RFC3986); $headers[] = 'Content-Type: application/x-www-form-urlencoded'; }
  elseif (isset($o['body'])) $body = $o['body'];
  $ch = curl_init($url);
  curl_setopt_array($ch, [
    CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $o['timeout'] ?? 25, CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_HTTPHEADER => array_merge(['Accept: application/json', 'User-Agent: MSM-Admin/1.0'], $headers), CURLOPT_FOLLOWLOCATION => false,
  ]);
  if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
  elseif (in_array($method, ['POST', 'PUT', 'PATCH'], true)) curl_setopt($ch, CURLOPT_POSTFIELDS, '');
  $res = curl_exec($ch);
  $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  $err = curl_error($ch);
  curl_close($ch);
  if ($res === false) throw new ApiError('Could not reach ' . (parse_url($url, PHP_URL_HOST) ?: 'the service') . ($err ? ": $err" : ''), 0);
  $json = json_decode((string) $res, true);
  return ['status' => $status, 'body' => (string) $res, 'json' => is_array($json) ? $json : null];
}

function get_integration(string $provider): array {
  $r = row('SELECT * FROM integrations WHERE provider = ?', [$provider]);
  if (!$r) return ['provider' => $provider, 'status' => 'disconnected', 'settings' => [], 'scopes' => [], 'account_label' => null, 'account_id' => null, 'last_sync_at' => null, 'last_error' => null, 'connected_at' => null];
  $r['settings'] = jdecode($r['settings']);
  $r['scopes'] = jdecode($r['scopes']);
  return $r;
}
function get_secrets(string $provider): ?array {
  $p = val('SELECT payload FROM integration_secrets WHERE provider = ?', [$provider]);
  if (!$p) return null;
  try { return unseal_json($p); } catch (Throwable $e) { log_error($provider, 'stored token unreadable: ' . $e->getMessage()); return null; }
}
function save_secrets(string $provider, array $secrets): void {
  q('INSERT INTO integration_secrets (provider, payload) VALUES (?, ?) ON DUPLICATE KEY UPDATE payload = VALUES(payload)', [$provider, seal_json($secrets)]);
}
function save_connection(string $provider, array $secrets, ?string $label, ?string $accountId, array $scopes = [], array $settings = []): void {
  q("INSERT INTO integrations (provider, status, account_label, account_id, scopes, settings, connected_at, last_error) VALUES (?, 'connected', ?, ?, ?, ?, UTC_TIMESTAMP(), NULL)
     ON DUPLICATE KEY UPDATE status = 'connected', account_label = VALUES(account_label), account_id = VALUES(account_id), scopes = VALUES(scopes), settings = VALUES(settings), connected_at = VALUES(connected_at), last_error = NULL",
    [$provider, $label ?: null, $accountId ?: null, jencode($scopes), jencode($settings ?: (object) [])]);
  save_secrets($provider, $secrets);
}
function update_integration_settings(string $provider, array $patch): void {
  $cur = get_integration($provider);
  q('UPDATE integrations SET settings = ? WHERE provider = ?', [jencode(array_merge($cur['settings'] ?: [], $patch)), $provider]);
}
function mark_error(string $provider, string $message): void { q("UPDATE integrations SET status = 'error', last_error = ? WHERE provider = ?", [mb_substr($message, 0, 300), $provider]); }
function mark_synced(string $provider): void { q("UPDATE integrations SET last_sync_at = UTC_TIMESTAMP(), last_error = NULL, status = 'connected' WHERE provider = ?", [$provider]); }
function clear_connection(string $provider): void {
  q('DELETE FROM integration_secrets WHERE provider = ?', [$provider]);
  q("INSERT INTO integrations (provider, status) VALUES (?, 'disconnected') ON DUPLICATE KEY UPDATE status = 'disconnected', account_label = NULL, account_id = NULL, scopes = NULL, settings = NULL, connected_at = NULL, last_error = NULL", [$provider]);
}
function is_connected(string $provider): bool { return get_integration($provider)['status'] !== 'disconnected'; }
