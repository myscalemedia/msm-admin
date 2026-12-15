<?php
// Google Pub/Sub push: Gmail says something changed in the inbox; fetch what is new.
// The push subscription URL ends with ?token=<gmail push token> (shown on the Integrations page).
declare(strict_types=1);

$token = setting('gmail_push_token');
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST' || $token === '' || !safe_equal((string) ($_GET['token'] ?? ''), $token)) text_out('Forbidden', 403);
http_response_code(204);
// answer Google at once, then sync
after_response(function () { try { if (gmail_account()) sync_gmail(); } catch (Throwable $e) { log_error('gmail push', $e->getMessage()); } });
exit;
