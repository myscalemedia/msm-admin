<?php
// Meta webhooks (Messenger and Instagram). GET: Meta checks the verify token when you save the webhook.
// POST: new messages, signed with the app secret (X-Hub-Signature-256).
declare(strict_types=1);

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
  $token = setting('meta_verify_token');
  // PHP turns "hub.mode" into "hub_mode"
  if (($_GET['hub_mode'] ?? '') === 'subscribe' && $token !== '' && safe_equal((string) ($_GET['hub_verify_token'] ?? ''), $token)) text_out((string) ($_GET['hub_challenge'] ?? ''));
  text_out('Forbidden', 403);
}
$raw = (string) file_get_contents('php://input', false, null, 0, 1000001);
if (!verify_meta_signature($raw, $_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? null)) text_out('Bad signature', 401);
try {
  json_out(['ok' => true] + handle_meta_webhook(json_decode($raw, true) ?: []));
} catch (Throwable $e) {
  log_error('meta webhook', $e->getMessage());
  json_out(['ok' => false]); // 200 so Meta does not switch the webhook off; the background sync catches up
}
