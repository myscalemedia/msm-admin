<?php
// Loaded first on every request: paths, the private config file, errors, security headers and the app's code.
declare(strict_types=1);

define('ROOT', dirname(__DIR__));
define('APP', __DIR__);
// The private config (database login and generated secrets). Written by /install, never in Git.
define('CONFIG_FILE', ROOT . '/storage/config.php');
define('APP_VERSION', '1.0.0');

if (PHP_VERSION_ID < 80100) {
  http_response_code(500);
  exit('This dashboard needs PHP 8.1 or newer. In Hostinger: Websites, Advanced, PHP Configuration, choose PHP 8.2 or 8.3.');
}

ini_set('display_errors', '0');
ini_set('log_errors', '1');
error_reporting(E_ALL);
mb_internal_encoding('UTF-8');
date_default_timezone_set('UTC');

function config(): array {
  static $c = null;
  if ($c === null) {
    $c = [];
    if (is_file(CONFIG_FILE)) { $v = require CONFIG_FILE; if (is_array($v)) $c = $v; }
  }
  return $c;
}
function installed(): bool { return !empty(config()['db']['name']) && !empty(config()['app_key']); }

require APP . '/util.php';
require APP . '/db.php';
require APP . '/crypto.php';
require APP . '/settings.php';
require APP . '/auth.php';
require APP . '/icons.php';
require APP . '/view.php';
require APP . '/activity.php';
require APP . '/push.php';
require APP . '/mail.php';
require APP . '/ingest.php';
require APP . '/website.php';
require APP . '/sync.php';
require APP . '/integrations/store.php';
require APP . '/integrations/oauth.php';
require APP . '/integrations/google.php';
require APP . '/integrations/gmail.php';
require APP . '/integrations/calendar.php';
require APP . '/integrations/zoom.php';
require APP . '/integrations/meta.php';

// Run work after the answer has gone to the browser (Hostinger's LiteSpeed and PHP-FPM both support this).
function after_response(callable $fn): void {
  static $queue = null;
  if ($queue === null) {
    $queue = [];
    register_shutdown_function(function () use (&$queue) {
      if (!$queue) return;
      ignore_user_abort(true);
      if (function_exists('litespeed_finish_request')) litespeed_finish_request();
      elseif (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
      foreach ($queue as $f) { try { $f(); } catch (Throwable $e) { log_error('after', $e->getMessage()); } }
    });
  }
  $queue[] = $fn;
}

function send_security_headers(string $nonce): void {
  header('X-Content-Type-Options: nosniff');
  header('X-Frame-Options: DENY');
  header('Referrer-Policy: same-origin');
  header('X-Robots-Tag: noindex, nofollow');
  header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
  header("Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-$nonce'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https: http:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
  if (is_https()) header('Strict-Transport-Security: max-age=31536000');
}

set_exception_handler(function (Throwable $e) {
  log_error('fatal', get_class($e) . ': ' . $e->getMessage() . ' @ ' . basename($e->getFile()) . ':' . $e->getLine());
  if (!headers_sent()) http_response_code(500);
  if (str_starts_with((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH), '/api/') || wants_json()) {
    if (!headers_sent()) header('Content-Type: application/json');
    echo json_encode(['ok' => false, 'error' => 'Something went wrong on the server.']);
    return;
  }
  $msg = $e instanceof PDOException ? 'The database did not answer. Check that MySQL is running and the login in storage/config.php is right.' : 'Something went wrong on the server. The details are in storage/logs/app.log.';
  echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Error</title><link rel="stylesheet" href="/assets/app.css"><main class="auth"><section class="auth__form" style="grid-column:1/-1"><div class="auth__card"><h1>Something went wrong</h1><p class="lead">' . e($msg) . '</p><p><a class="btn" href="/">Back to the dashboard</a></p></div></section></main>';
});
