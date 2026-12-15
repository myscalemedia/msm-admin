<?php
// Browser push subscriptions for the signed-in admin. POST saves this browser, DELETE removes it, PUT sends a test.
declare(strict_types=1);

$user = require_admin();
check_csrf();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$b = json_decode((string) file_get_contents('php://input', false, null, 0, 20000), true);
if ($method === 'POST') {
  $endpoint = is_array($b) ? ($b['endpoint'] ?? null) : null; $keys = is_array($b) ? ($b['keys'] ?? []) : [];
  if (!is_string($endpoint) || !preg_match('#^https://#', $endpoint) || strlen($endpoint) > 1000 || empty($keys['p256dh']) || empty($keys['auth'])) json_out(['ok' => false, 'error' => 'Invalid subscription.'], 400);
  q('INSERT INTO push_subscriptions (endpoint_hash, endpoint, user_id, p256dh, auth, user_agent) VALUES (?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), p256dh = VALUES(p256dh), auth = VALUES(auth), user_agent = VALUES(user_agent)',
    [hash('sha256', $endpoint), $endpoint, $user['id'], substr((string) $keys['p256dh'], 0, 200), substr((string) $keys['auth'], 0, 100), substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200)]);
  json_out(['ok' => true]);
}
if ($method === 'DELETE') {
  if (is_array($b) && is_string($b['endpoint'] ?? null)) q('DELETE FROM push_subscriptions WHERE endpoint_hash = ?', [hash('sha256', $b['endpoint'])]);
  json_out(['ok' => true]);
}
if ($method === 'PUT') {
  $sent = push_to_all(['title' => 'Test notification', 'body' => 'Browser notifications work.', 'link' => '/settings']);
  json_out($sent ? ['ok' => true, 'sent' => $sent] : ['ok' => false, 'error' => 'No browser is subscribed, or the push service refused. Turn it off and on again.'], $sent ? 200 : 500);
}
json_out(['ok' => false, 'error' => 'Method not allowed.'], 405);
