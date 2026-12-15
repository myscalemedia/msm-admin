<?php
// Keys for outside services. The owner pastes them on the Integrations and Settings pages; secret ones are encrypted
// in the database. Secrets made by the installer (webhook, cron, push keys) live in storage/config.php.
declare(strict_types=1);

const SETTING_KEYS = [
  // key => [label, secret?]
  'google_client_id' => ['Google OAuth client ID', false],
  'google_client_secret' => ['Google OAuth client secret', true],
  'gmail_pubsub_topic' => ['Gmail Pub/Sub topic (optional)', false],
  'meta_app_id' => ['Meta app ID', false],
  'meta_app_secret' => ['Meta app secret', true],
  'meta_login_config_id' => ['Facebook Login for Business configuration ID (optional)', false],
  'meta_page_id' => ['Facebook Page ID (optional)', false],
  'zoom_client_id' => ['Zoom client ID', false],
  'zoom_client_secret' => ['Zoom client secret', true],
  'smtp_host' => ['SMTP server', false],
  'smtp_port' => ['SMTP port', false],
  'smtp_user' => ['SMTP username', false],
  'smtp_pass' => ['SMTP password', true],
  'mail_from' => ['Send emails as', false],
  'resend_api_key' => ['Resend API key', true],
];

function settings_all(bool $fresh = false): array {
  static $cache = null;
  if ($cache !== null && !$fresh) return $cache;
  $cache = [];
  try {
    foreach (rows('SELECT k, v, is_secret FROM settings') as $r) {
      try { $cache[$r['k']] = $r['is_secret'] ? unseal($r['v']) : $r['v']; } catch (Throwable) { $cache[$r['k']] = ''; }
    }
  } catch (Throwable) { /* not installed yet */ }
  return $cache;
}
function setting(string $k, string $default = ''): string {
  $all = settings_all();
  if (isset($all[$k]) && $all[$k] !== '') return (string) $all[$k];
  $c = config()[$k] ?? null;
  return is_scalar($c) && (string) $c !== '' ? (string) $c : $default;
}
function setting_set(string $k, string $v): void {
  if (!isset(SETTING_KEYS[$k])) throw new InvalidArgumentException("Unknown setting $k");
  if ($v === '') { q('DELETE FROM settings WHERE k = ?', [$k]); settings_all(true); return; }
  $secret = SETTING_KEYS[$k][1];
  q('INSERT INTO settings (k, v, is_secret) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v), is_secret = VALUES(is_secret)', [$k, $secret ? seal($v) : $v, (int) $secret]);
  settings_all(true);
}
function setting_has(string $k): bool { return setting($k) !== ''; }

function graph_version(): string { $v = setting('meta_graph_version', 'v24.0'); return preg_match('/^v\d+\.\d+$/', $v) ? $v : 'v24.0'; }

// Which parts are ready (values are never shown).
function config_status(): array {
  return [
    'tokens' => !empty(config()['app_key']),
    'website' => setting_has('website_webhook_secret'),
    'google' => setting_has('google_client_id') && setting_has('google_client_secret'),
    'gmailPush' => setting_has('gmail_pubsub_topic') && setting_has('gmail_push_token'),
    'meta' => setting_has('meta_app_id') && setting_has('meta_app_secret') && setting_has('meta_verify_token'),
    'zoom' => setting_has('zoom_client_id') && setting_has('zoom_client_secret'),
    'push' => setting_has('vapid_public') && setting_has('vapid_private_pem'),
    'cron' => setting_has('cron_secret'),
    'smtp' => setting_has('smtp_host') && setting_has('smtp_user') && setting_has('smtp_pass'),
    'resend' => setting_has('resend_api_key'),
  ];
}
