<?php
// Background sync by address, for hosts whose cron can only call a URL. Needs the cron key, as ?key= or
// "Authorization: Bearer <key>". On Hostinger, app/cron-cli.php is simpler (see Settings, Background sync).
declare(strict_types=1);

$secret = setting('cron_secret');
$given = (string) ($_GET['key'] ?? '');
if ($given === '' && preg_match('/^Bearer\s+(\S+)$/', (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? ''), $m)) $given = $m[1];
if ($secret === '' || !safe_equal($given, $secret)) text_out('Forbidden', 403);
json_out(['ok' => true] + background_sync());
