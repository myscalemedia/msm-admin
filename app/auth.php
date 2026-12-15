<?php
// Sign-in: hashed passwords, a random session token in an HttpOnly cookie (only its hash is stored), a limit on
// wrong tries, and one-hour reset links.
declare(strict_types=1);

const SESSION_COOKIE = 'msm_session';
const SESSION_DAYS = 30;
const PASSWORD_MIN = 10;

function current_user(): ?array {
  static $user = false;
  if ($user !== false) return $user;
  $user = null;
  $t = $_COOKIE[SESSION_COOKIE] ?? '';
  if (!installed() || !is_string($t) || !preg_match('/^[A-Za-z0-9_-]{40,}$/', $t)) return null;
  $h = hash('sha256', $t);
  $r = row('SELECT u.id, u.email, u.name, u.role, s.last_seen_at FROM sessions s JOIN admin_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP()', [$h]);
  if (!$r) { set_cookie(SESSION_COOKIE, '', -1); return null; }
  // Sliding expiry, written at most once an hour.
  if (utc_ts($r['last_seen_at']) < time() - 3600) {
    q('UPDATE sessions SET last_seen_at = UTC_TIMESTAMP(), expires_at = ? WHERE token_hash = ?', [utc_str(time() + SESSION_DAYS * 86400), $h]);
    set_cookie(SESSION_COOKIE, $t, SESSION_DAYS * 86400);
  }
  unset($r['last_seen_at']);
  return $user = $r;
}

function require_admin(): array {
  if (!installed()) redirect('/install');
  $u = current_user();
  if ($u) return $u;
  if (wants_json() || str_starts_with((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH), '/api/')) json_out(['ok' => false, 'error' => 'Sign in first.'], 401);
  $next = $_SERVER['REQUEST_URI'] ?? '/';
  redirect(href('/login', ['next' => $next !== '/' ? $next : null]));
}
function require_owner(): array {
  $u = require_admin();
  if ($u['role'] !== 'owner') back('bad', 'Only the owner can do that.');
  return $u;
}

function start_session(string $userId): void {
  $t = random_token(32);
  insert('sessions', ['token_hash' => hash('sha256', $t), 'user_id' => $userId, 'expires_at' => utc_str(time() + SESSION_DAYS * 86400), 'user_agent' => mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200), 'ip' => client_ip()]);
  q('UPDATE admin_users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [$userId]);
  set_cookie(SESSION_COOKIE, $t, SESSION_DAYS * 86400);
  if (random_int(1, 20) === 1) q('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
}
function end_session(): void {
  $t = $_COOKIE[SESSION_COOKIE] ?? '';
  if (is_string($t) && $t !== '') q('DELETE FROM sessions WHERE token_hash = ?', [hash('sha256', $t)]);
  set_cookie(SESSION_COOKIE, '', -1);
}

function too_many_tries(string $email): bool {
  $since = utc_str(time() - 15 * 60);
  $byIp = (int) val('SELECT COUNT(*) FROM login_attempts WHERE ip = ? AND at > ?', [client_ip(), $since]);
  $byEmail = (int) val('SELECT COUNT(*) FROM login_attempts WHERE email = ? AND at > ?', [$email, $since]);
  return $byIp >= 10 || $byEmail >= 6;
}

// Returns null on success, or the message to show.
function sign_in(string $email, string $password): ?string {
  $email = mb_strtolower(trim($email));
  if ($email === '' || $password === '') return 'Enter your email and password.';
  if (too_many_tries($email)) return 'Too many tries. Wait a few minutes and try again.';
  $u = row('SELECT id, password_hash FROM admin_users WHERE email = ?', [$email]);
  // Same work whether or not the account exists.
  $ok = password_verify($password, $u['password_hash'] ?? '$2y$12$Uoxdf/YySgGvi0C0FEQYaeI2qrfn0jQ/1kT59aK246q2otjXaIGnO');
  if (!$u || !$ok) {
    insert('login_attempts', ['ip' => client_ip(), 'email' => $email]);
    if (random_int(1, 20) === 1) q('DELETE FROM login_attempts WHERE at < ?', [utc_str(time() - 86400)]);
    return "That email and password don't match an account.";
  }
  if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) q('UPDATE admin_users SET password_hash = ? WHERE id = ?', [password_hash($password, PASSWORD_DEFAULT), $u['id']]);
  q('DELETE FROM login_attempts WHERE email = ?', [$email]);
  start_session($u['id']);
  return null;
}

function password_problem(string $pw, string $again): ?string {
  if (mb_strlen($pw) < PASSWORD_MIN) return 'The password needs at least ' . PASSWORD_MIN . ' characters.';
  if (mb_strlen($pw) > 200) return 'That password is too long.';
  if ($pw !== $again) return 'The two passwords are different.';
  return null;
}

// A one-time link. Returns the full URL.
function make_reset_link(string $userId, int $hours = 1): string {
  $t = random_token(32);
  insert('password_resets', ['token_hash' => hash('sha256', $t), 'user_id' => $userId, 'expires_at' => utc_str(time() + $hours * 3600)]);
  return base_url() . '/reset-password?token=' . $t;
}
function reset_row(string $token): ?array {
  if (!preg_match('/^[A-Za-z0-9_-]{40,}$/', $token)) return null;
  return row('SELECT r.token_hash, r.user_id, u.email FROM password_resets r JOIN admin_users u ON u.id = r.user_id WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > UTC_TIMESTAMP()', [hash('sha256', $token)]);
}
