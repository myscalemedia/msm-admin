<?php
// Hostinger cron job (hPanel, Advanced, Cron Jobs, type PHP): runs the background sync on the server itself,
// so no address, key or special characters are needed. This folder is blocked from the web.
declare(strict_types=1);

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/bootstrap.php';
if (!installed()) { fwrite(STDERR, "The dashboard is not installed yet.\n"); exit(1); }
echo json_encode(['ok' => true, 'at' => gmdate('c')] + background_sync(), JSON_UNESCAPED_SLASHES), "\n";
