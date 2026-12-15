<?php
// Every request comes here (see .htaccess). Finds the page or API for the address and runs it.
declare(strict_types=1);
require __DIR__ . '/app/bootstrap.php';

$path = current_path();
$P = []; // values taken from the address, e.g. an id

if ($path === '/install') { require APP . '/pages/install.php'; exit; }
if ($path === '/manifest.webmanifest') { require APP . '/api/manifest.php'; exit; }
if (!installed()) {
  if (str_starts_with($path, '/api/')) json_out(['ok' => false, 'error' => 'The dashboard is not installed yet.'], 503);
  redirect('/install');
}

$exact = [
  '/' => 'pages/overview', '/login' => 'pages/login', '/logout' => 'pages/logout', '/forgot-password' => 'pages/forgot', '/reset-password' => 'pages/reset',
  '/inquiries' => 'pages/inquiries', '/meetings' => 'pages/meetings', '/meetings/new' => 'pages/meeting_edit',
  '/clients' => 'pages/clients', '/clients/new' => 'pages/client_new', '/analytics' => 'pages/analytics', '/notifications' => 'pages/notifications',
  '/integrations' => 'pages/integrations', '/settings' => 'pages/settings',
  '/api/live' => 'api/live', '/api/push' => 'api/push', '/api/cron' => 'api/cron', '/api/gmail/attachment' => 'api/attachment',
  '/api/webhooks/website' => 'api/webhook_website', '/api/webhooks/meta' => 'api/webhook_meta', '/api/webhooks/gmail' => 'api/webhook_gmail',
];
$file = $exact[$path] ?? null;
if (!$file) {
  if (preg_match('#^/inbox(?:/(email|instagram|facebook|website))?$#', $path, $m)) { $file = 'pages/inbox'; $P['channel'] = $m[1] ?? ''; }
  elseif (preg_match('#^/meetings/([0-9a-f-]{36})$#', $path, $m)) { $file = 'pages/meeting'; $P['id'] = $m[1]; }
  elseif (preg_match('#^/meetings/([0-9a-f-]{36})/edit$#', $path, $m)) { $file = 'pages/meeting_edit'; $P['id'] = $m[1]; }
  elseif (preg_match('#^/clients/([0-9a-f-]{36})$#', $path, $m)) { $file = 'pages/client'; $P['id'] = $m[1]; }
  elseif (preg_match('#^/api/integrations/(gmail|google_calendar|zoom|meta)/(connect|callback)$#', $path, $m)) { $file = 'api/oauth'; $P['provider'] = $m[1]; $P['step'] = $m[2]; }
}
if (!$file) not_found();
require APP . '/' . $file . '.php';
