<?php
// Small helpers used everywhere: escaping, requests, redirects, flash messages, CSRF, labels and dates.
declare(strict_types=1);

const CHANNELS = [
  'gmail' => ['label' => 'Email', 'path' => 'email'],
  'instagram' => ['label' => 'Instagram', 'path' => 'instagram'],
  'facebook' => ['label' => 'Facebook', 'path' => 'facebook'],
  'website' => ['label' => 'Website', 'path' => 'website'],
];
const MEETING_STATUS = ['pending' => 'Pending', 'confirmed' => 'Confirmed', 'completed' => 'Completed', 'cancelled' => 'Cancelled'];
const PLATFORMS = ['google_meet' => 'Google Meet', 'zoom' => 'Zoom', 'whatsapp' => 'WhatsApp call', 'phone' => 'Phone', 'other' => 'Other'];
const CLIENT_STATUS = ['lead' => 'Lead', 'active' => 'Active', 'on_hold' => 'On hold', 'completed' => 'Completed', 'lost' => 'Lost'];
const INQUIRY_STATUS = ['new' => 'New', 'in_progress' => 'In progress', 'replied' => 'Replied', 'closed' => 'Closed', 'spam' => 'Spam'];
const FORMS = ['quote' => 'Quote request', 'book' => 'Call request', 'onboard' => 'Plan onboarding', 'meeting' => 'Meeting booking', 'contact' => 'Contact message'];
const SOURCES = ['website' => 'Website', 'gmail' => 'Email', 'instagram' => 'Instagram', 'facebook' => 'Facebook', 'manual' => 'Added by hand'];
const DETAIL_LABELS = ['services' => 'Services', 'budget' => 'Budget', 'timeline' => 'Timeline', 'requested_time' => 'Requested time', 'pakistan_time' => 'Pakistan time', 'meeting_date' => 'Date', 'meeting_time' => 'Time', 'plan_id' => 'Plan id'];

function channel_from_path(string $p): ?string {
  foreach (CHANNELS as $k => $c) if ($c['path'] === $p) return $k;
  return null;
}
function channel_icon(string $ch): string { return ['gmail' => 'mail', 'instagram' => 'instagram', 'facebook' => 'facebook', 'website' => 'globe'][$ch] ?? 'inbox'; }
function activity_icon(string $k): string { return ['email' => 'mail', 'instagram' => 'instagram', 'facebook' => 'facebook', 'inquiry' => 'form', 'meeting_request' => 'calendar', 'meeting' => 'calendar', 'client' => 'user', 'integration' => 'plug'][$k] ?? 'bell'; }

// ---------------------------------------------------------------- output
function e($v): string { return htmlspecialchars((string) ($v ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function sel($a, $b): string { return (string) $a === (string) $b ? ' selected' : ''; }
function cur(bool $on, string $value = 'page'): string { return $on ? ' aria-current="' . $value . '"' : ''; }
function clip($s, int $n): string { $s = (string) ($s ?? ''); return mb_strlen($s) > $n ? mb_substr($s, 0, $n - 1) . '…' : $s; }
function num($n): string { return number_format((int) $n); }
function plural(int $n, string $one, ?string $many = null): string { return $n === 1 ? $one : ($many ?? $one . 's'); }
function initials($name): string {
  $words = preg_split('/\s+/u', trim((string) $name), -1, PREG_SPLIT_NO_EMPTY) ?: [];
  $out = '';
  foreach (array_slice($words, 0, 2) as $w) $out .= mb_substr($w, 0, 1);
  return $out !== '' ? mb_strtoupper($out) : '?';
}

// /inbox/email + ['filter' => 'unread', 'q' => ''] -> /inbox/email?filter=unread
function href(string $base, array $params = []): string {
  $params = array_filter($params, fn($v) => $v !== null && $v !== '' && $v !== false);
  return $params ? $base . '?' . http_build_query($params) : $base;
}

// ---------------------------------------------------------------- requests
function is_post(): bool { return ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST'; }
function p(string $k, int $max = 500): string { $v = $_POST[$k] ?? ''; return is_string($v) ? mb_substr(trim($v), 0, $max) : ''; }
function g(string $k, int $max = 200): string { $v = $_GET[$k] ?? ''; return is_string($v) ? mb_substr(trim($v), 0, $max) : ''; }
function is_uuid($v): bool { return is_string($v) && (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $v); }
function valid_email(string $s): bool { return (bool) preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/', $s) && strlen($s) <= 254; }
function wants_json(): bool { return str_contains($_SERVER['HTTP_ACCEPT'] ?? '', 'application/json'); }
function client_ip(): string { return substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45); }
function is_https(): bool {
  return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') || (($_SERVER['SERVER_PORT'] ?? '') == 443);
}
// The dashboard's own address, e.g. https://admin.myscalemedia.com
function base_url(): string {
  $fixed = rtrim((string) (config()['app_url'] ?? ''), '/');
  if ($fixed !== '') return $fixed;
  $host = preg_replace('/[^A-Za-z0-9.\-:\[\]]/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'localhost'));
  return (is_https() ? 'https' : 'http') . '://' . $host;
}
// Only paths on this site, never another site.
function safe_next($n): string { return is_string($n) && preg_match('#^/(?!/)[\w\-./?=&%]*$#', $n) ? $n : '/'; }

function redirect(string $to, int $code = 303): never {
  header('Location: ' . $to, true, $code);
  exit;
}
function json_out($data, int $code = 200): never {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  exit;
}
function text_out(string $text, int $code = 200): never {
  http_response_code($code);
  header('Content-Type: text/plain; charset=utf-8');
  echo $text;
  exit;
}

function set_cookie(string $name, string $value, int $maxAge, bool $httpOnly = true, string $path = '/'): void {
  setcookie($name, $value, ['expires' => $maxAge > 0 ? time() + $maxAge : ($maxAge < 0 ? time() - 3600 : 0), 'path' => $path, 'secure' => is_https(), 'httponly' => $httpOnly, 'samesite' => 'Lax']);
}

// ---------------------------------------------------------------- flash messages (one-time notes after a redirect)
function flash(string $type, string $text): void { set_cookie('msm_flash', json_encode([$type, mb_substr($text, 0, 400)]), 120); }
// Read once per request, before any output (it clears the cookie); later calls return the same note.
function take_flash(): ?array {
  static $done = false, $v = null;
  if ($done) return $v;
  $done = true;
  $raw = $_COOKIE['msm_flash'] ?? null;
  if (!$raw) return null;
  if (!headers_sent()) set_cookie('msm_flash', '', -1);
  $d = json_decode((string) $raw, true);
  return $v = is_array($d) && count($d) === 2 && in_array($d[0], ['good', 'warn', 'bad'], true) ? $d : null;
}
// After a form: back to the page it came from, with a note.
function back(string $type, string $text, ?string $to = null): never {
  if (wants_json()) json_out(['ok' => $type !== 'bad', $type === 'bad' ? 'error' : ($type === 'warn' ? 'warning' : 'message') => $text, 'redirect' => $to], $type === 'bad' ? 400 : 200);
  flash($type, $text);
  redirect($to ?? safe_next($_POST['back'] ?? '/'));
}

// ---------------------------------------------------------------- CSRF (double-submit cookie, plus SameSite cookies)
function csrf_token(): string {
  static $t = null;
  if ($t) return $t;
  $t = $_COOKIE['msm_csrf'] ?? '';
  if (!preg_match('/^[A-Za-z0-9_-]{32,}$/', $t)) { $t = random_token(24); set_cookie('msm_csrf', $t, 0, false); $_COOKIE['msm_csrf'] = $t; }
  return $t;
}
function csrf_field(): string { return '<input type="hidden" name="_csrf" value="' . e(csrf_token()) . '">'; }
function check_csrf(): void {
  $sent = (string) ($_POST['_csrf'] ?? $_SERVER['HTTP_X_CSRF'] ?? '');
  $have = (string) ($_COOKIE['msm_csrf'] ?? '');
  if ($have === '' || !hash_equals($have, $sent)) {
    if (wants_json() || str_starts_with((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH), '/api/')) json_out(['ok' => false, 'error' => 'This page expired. Reload it and try again.'], 403);
    flash('bad', 'This page expired. Please try again.');
    redirect(safe_next($_POST['back'] ?? (parse_url((string) ($_SERVER['HTTP_REFERER'] ?? '/'), PHP_URL_PATH) ?: '/')));
  }
}

// ---------------------------------------------------------------- dates (stored as UTC "Y-m-d H:i:s", shown in the agency time zone)
function tz_name(): string { static $z = null; return $z ??= (function () { $t = (string) (config()['timezone'] ?? 'Asia/Karachi'); return in_array($t, timezone_identifiers_list(), true) ? $t : 'Asia/Karachi'; })(); }
function tz(?string $name = null): DateTimeZone {
  $name = $name ?: tz_name();
  try { return new DateTimeZone($name); } catch (Throwable) { return new DateTimeZone(tz_name()); }
}
function now_utc(): string { return gmdate('Y-m-d H:i:s'); }
function utc_ts($v): ?int {
  if ($v === null || $v === '') return null;
  if (is_int($v)) return $v;
  $t = strtotime((string) $v . (preg_match('/[zZ]|[+-]\d\d:?\d\d$/', (string) $v) ? '' : ' UTC'));
  return $t === false ? null : $t;
}
function utc_str($ts): string { return gmdate('Y-m-d H:i:s', (int) $ts); }
// Any date string with a zone (ISO 8601 etc.) -> UTC "Y-m-d H:i:s", or null.
function to_utc($v): ?string { $t = utc_ts($v); return $t === null ? null : utc_str($t); }
function local(string $fmt, $v, ?string $zone = null): string {
  $t = utc_ts($v);
  if ($t === null) return '';
  return (new DateTimeImmutable('@' . $t))->setTimezone(tz($zone))->format($fmt);
}
function date_time($v, ?string $zone = null): string { return local('D j M, H:i', $v, $zone); }
function date_only($v): string { return local('j M Y', $v); }
function time_only($v): string { return local('H:i', $v); }
function day_key($v): string { return local('Y-m-d', $v); }
function iso($v): string { $t = utc_ts($v); return $t === null ? '' : gmdate('Y-m-d\TH:i:s\Z', $t); }
// "Just now", "4 min ago", "3 h ago", "Yesterday", "Monday", "12 Dec"
function ago($v): string {
  $t = utc_ts($v);
  if ($t === null) return '';
  $s = time() - $t;
  if ($s < 45) return 'Just now';
  if ($s < 3600) return round($s / 60) . ' min ago';
  if ($s < 86400) return round($s / 3600) . ' h ago';
  if ($s < 172800) return 'Yesterday';
  if ($s < 604800) return local('l', $t);
  return local('j M', $t);
}
// "2026-12-15" + "14:30" in a time zone -> UTC string, or null if not a real date and time.
function from_local(string $date, string $time, ?string $zone = null): ?string {
  if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || !preg_match('/^\d{2}:\d{2}$/', $time)) return null;
  $d = DateTimeImmutable::createFromFormat('!Y-m-d H:i', "$date $time", tz($zone));
  if (!$d || $d->format('Y-m-d H:i') !== "$date $time") return null;
  return utc_str($d->getTimestamp());
}
function to_local_parts($v): array {
  if (!$v) return ['date' => '', 'time' => ''];
  return ['date' => local('Y-m-d', $v), 'time' => local('H:i', $v)];
}
function zone_label(?string $z = null): string { $z = $z ?: tz_name(); $parts = explode('/', $z); return str_replace('_', ' ', end($parts)); }

function log_error(string $where, string $msg): void {
  $line = '[' . gmdate('c') . "] [$where] " . str_replace(["\r", "\n"], ' ', $msg) . "\n";
  @file_put_contents(ROOT . '/storage/logs/app.log', $line, FILE_APPEND | LOCK_EX);
}

// Inbound messages per day for the last $days days (agency time zone), oldest first, and totals by channel.
function messages_per_day(int $days = 30): array {
  $buckets = [];
  for ($i = $days - 1; $i >= 0; $i--) $buckets[day_key(time() - $i * 86400)] = 0;
  $byChannel = ['gmail' => 0, 'instagram' => 0, 'facebook' => 0, 'website' => 0];
  foreach (rows("SELECT sent_at, channel FROM messages WHERE direction = 'in' AND sent_at >= ? ORDER BY sent_at LIMIT 20000", [utc_str(time() - $days * 86400)]) as $r) {
    $k = day_key($r['sent_at']);
    if (isset($buckets[$k])) $buckets[$k]++;
    $byChannel[$r['channel']] = ($byChannel[$r['channel']] ?? 0) + 1;
  }
  $series = [];
  foreach ($buckets as $k => $v) { $t = strtotime("$k 12:00:00 UTC"); $series[] = ['label' => gmdate('j M', $t), 'title' => gmdate('D j M', $t), 'value' => $v]; }
  return ['series' => $series, 'byChannel' => $byChannel];
}
// Start of today in the agency time zone, as a UTC timestamp.
function local_day_start(?int $ts = null): int { return (new DateTimeImmutable('@' . ($ts ?? time())))->setTimezone(tz())->setTime(0, 0)->getTimestamp(); }
