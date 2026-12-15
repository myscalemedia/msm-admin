<?php
// Downloads a Gmail attachment through the server (admins only). Always as a download, never shown inline.
declare(strict_types=1);

require_admin();
$m = g('m', 64); $a = (string) ($_GET['a'] ?? '');
$name = substr(preg_replace('/[^\w.\- ()]/', '_', g('n', 300)) ?: 'attachment', 0, 150) ?: 'attachment';
if (!preg_match('/^[\w-]{6,64}$/', $m) || $a === '' || strlen($a) > 2000) text_out('Bad request', 400);
try { $data = gmail_attachment($m, $a); }
catch (Throwable $e) { text_out('Could not get the file: ' . $e->getMessage(), 502); }
header('Content-Type: application/octet-stream');
header('Content-Disposition: attachment; filename="' . $name . '"');
header('Content-Length: ' . strlen($data));
header('Cache-Control: private, no-store');
header('X-Content-Type-Options: nosniff');
echo $data;
exit;
