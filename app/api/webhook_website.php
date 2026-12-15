<?php
// POST from the website's form handler, signed with the shared secret (header X-MSM-Signature: t=..,v1=..).
declare(strict_types=1);

header('Cache-Control: no-store');
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') json_out(['ok' => false, 'message' => 'Method not allowed'], 405);
$raw = (string) file_get_contents('php://input', false, null, 0, 100001);
if (strlen($raw) > 100000) json_out(['ok' => false, 'message' => 'Too large'], 413);
if (!verify_website_signature($raw, $_SERVER['HTTP_X_MSM_SIGNATURE'] ?? null)) json_out(['ok' => false, 'message' => 'Bad signature'], 401);
$payload = json_decode($raw, true);
if (!is_array($payload)) json_out(['ok' => false, 'message' => 'Invalid JSON'], 400);
try {
  json_out(['ok' => true] + ingest_website_form($payload));
} catch (InvalidArgumentException $e) {
  json_out(['ok' => false, 'message' => $e->getMessage()], 400);
} catch (Throwable $e) {
  log_error('website webhook', $e->getMessage());
  json_out(['ok' => false, 'message' => 'Could not store'], 500);
}
