<?php
// Background sync, run by the cron job: catches up Gmail and Meta, renews Gmail's push watch,
// and clears old sign-in records. Used by app/cron-cli.php (Hostinger cron) and /api/cron (by address).
declare(strict_types=1);

function background_sync(): array {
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
  return $out;
}
