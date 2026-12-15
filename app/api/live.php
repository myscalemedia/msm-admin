<?php
// Live updates for open dashboards: the sidebar and bell counts, and alerts newer than ?since=<seq>.
// "stamp" changes when anything in the inbox, inquiries or meetings changes, so the page can refresh itself.
declare(strict_types=1);

require_admin();
$since = max(0, (int) g('since', 20));
$counts = shell_counts();
$alerts = $since > 0 ? rows('SELECT id, kind, title, body, link, created_at FROM activity WHERE alert = 1 AND seq > ? ORDER BY seq LIMIT 5', [$since]) : [];
$stamp = implode('|', [
  val("SELECT CONCAT(COUNT(*), '-', COALESCE(MAX(created_at), '')) FROM messages"),
  val("SELECT CONCAT(COALESCE(SUM(unread_count), 0), '-', COALESCE(SUM(archived), 0)) FROM conversations"),
  val("SELECT COALESCE(MAX(updated_at), '') FROM meetings"),
  val("SELECT CONCAT(COUNT(*), '-', COALESCE(SUM(status = 'new'), 0)) FROM website_inquiries"),
]);
$seq = $counts['seq'];
unset($counts['seq']);
json_out(['ok' => true, 'seq' => $seq, 'counts' => $counts, 'alerts' => array_map(fn($a) => $a + ['at' => iso($a['created_at'])], $alerts), 'stamp' => substr(hash('sha256', $stamp), 0, 16)]);
