<?php
// Background sync (a Hostinger cron job every 15 minutes): catches up Gmail and Meta, renews Gmail's push watch,
// and clears old sign-in records. Needs the cron key, as ?key= or "Authorization: Bearer <key>".
declare(strict_types=1);

$secret = setting('cron_secret');
$given = (string) ($_GET['key'] ?? '');
if ($given === '' && preg_match('/^Bearer\s+(\S+)$/', (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? ''), $m)) $given = $m[1];
if ($secret === '' || !safe_equal($given, $secret)) text_out('Forbidden', 403);
@set_time_limit(120);
$out = [];
$gmail = get_integration('gmail');
if ($gmail['status'] !== 'disconnected') {
  try { $out['gmail'] = sync_gmail(); } catch (Throwable $e) { $out['gmail'] = $e->getMessage(); }
  $exp = $gmail['settings']['watch_expires'] ?? null;
  if (setting_has('gmail_pubsub_topic') && (!$exp || $exp < (time() + 2 * 86400) * 1000)) { try { gmail_start_watch(); $out['watch'] = 'renewed'; } catch (Throwable $e) { $out['watch'] = $e->getMessage(); } }
}
if (get_integration('meta')['status'] !== 'disconnected') { try { $out['meta'] = sync_meta(true); } catch (Throwable $e) { $out['meta'] = $e->getMessage(); } }
// housekeeping
q('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
q('DELETE FROM password_resets WHERE expires_at < UTC_TIMESTAMP() - INTERVAL 7 DAY');
q('DELETE FROM login_attempts WHERE at < UTC_TIMESTAMP() - INTERVAL 1 DAY');
json_out(['ok' => true] + $out);
