<?php
// Gmail: sync the inbox into conversations/messages, read and unread, replies with attachments, push notifications.
// API: https://developers.google.com/gmail/api/reference/rest
declare(strict_types=1);

const GMAIL_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';
const GMAIL_NOISE = ['CATEGORY_PROMOTIONS', 'CATEGORY_SOCIAL', 'CATEGORY_UPDATES', 'CATEGORY_FORUMS'];
const GMAIL_DROP = ['SPAM', 'TRASH', 'DRAFT'];

function gmail_header(array $headers, string $name): string {
  foreach ($headers as $h) if (strcasecmp((string) ($h['name'] ?? ''), $name) === 0) return (string) ($h['value'] ?? '');
  return '';
}
function parse_address(string $s): array {
  $s = trim($s);
  if (preg_match('/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/', $s, $m)) return ['name' => trim($m[1]) ?: trim($m[2]), 'address' => trim($m[2])];
  $a = trim(explode(',', $s)[0]);
  return ['name' => $a, 'address' => $a];
}
function to_utf8(string $bin, string $charset): string {
  $charset = strtolower($charset ?: 'utf-8');
  if ($charset === 'utf-8' || $charset === 'utf8' || $charset === 'us-ascii') return mb_scrub($bin, 'UTF-8');
  $out = @mb_convert_encoding($bin, 'UTF-8', $charset);
  if (!is_string($out) || $out === '') $out = @iconv($charset, 'UTF-8//IGNORE', $bin);
  return is_string($out) && $out !== '' ? $out : mb_scrub($bin, 'UTF-8');
}
function html_to_text(?string $html): string {
  $s = (string) $html;
  $s = preg_replace('#<(style|script|head)[\s\S]*?</\1>#i', ' ', $s);
  $s = preg_replace('#<br\s*/?>#i', "\n", $s);
  $s = preg_replace('#</(p|div|li|tr|h\d)>#i', "\n", $s);
  $s = preg_replace('#<[^>]+>#', ' ', $s);
  $s = html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
  $s = preg_replace('/[ \t\x{00A0}]+/u', ' ', $s);
  $s = preg_replace('/\n\s*\n\s*\n+/', "\n\n", $s);
  return trim((string) $s);
}
function gmail_walk(?array $part, array &$out): void {
  if (!$part) return;
  $mime = strtolower((string) ($part['mimeType'] ?? ''));
  $ct = gmail_header($part['headers'] ?? [], 'Content-Type');
  $charset = preg_match('/charset="?([^";\s]+)/i', $ct, $m) ? $m[1] : 'utf-8';
  $body = $part['body'] ?? [];
  if (!empty($part['filename']) && !empty($body['attachmentId'])) {
    $out['attachments'][] = ['id' => $body['attachmentId'], 'filename' => $part['filename'], 'mimeType' => $part['mimeType'] ?? '', 'size' => (int) ($body['size'] ?? 0)];
  } elseif ($mime === 'text/plain' && !empty($body['data']) && $out['text'] === '') $out['text'] = to_utf8(b64url_decode($body['data']), $charset);
  elseif ($mime === 'text/html' && !empty($body['data']) && $out['html'] === '') $out['html'] = to_utf8(b64url_decode($body['data']), $charset);
  foreach ($part['parts'] ?? [] as $p) gmail_walk($p, $out);
}

// One Gmail API message -> our message row.
function parse_gmail_message(array $m, string $myEmail = ''): array {
  $h = $m['payload']['headers'] ?? [];
  $from = parse_address(gmail_header($h, 'From'));
  $out = ['text' => '', 'html' => '', 'attachments' => []];
  gmail_walk($m['payload'] ?? null, $out);
  $labels = $m['labelIds'] ?? [];
  $mine = $myEmail !== '' && strcasecmp($from['address'], $myEmail) === 0;
  $text = trim($out['text'] !== '' ? $out['text'] : (html_to_text($out['html']) ?: html_entity_decode((string) ($m['snippet'] ?? ''), ENT_QUOTES, 'UTF-8')));
  return [
    'external_id' => $m['id'], 'thread_id' => $m['threadId'] ?? '', 'direction' => in_array('SENT', $labels, true) || $mine ? 'out' : 'in',
    'from_name' => $from['name'], 'from_address' => $from['address'], 'to_address' => gmail_header($h, 'To'), 'subject' => gmail_header($h, 'Subject'),
    'body_text' => $text, 'body_html' => $out['html'] !== '' ? $out['html'] : null,
    'attachments' => array_map(fn($a) => $a + ['message_id' => $m['id']], $out['attachments']), 'is_read' => !in_array('UNREAD', $labels, true),
    'sent_at' => utc_str(((int) ($m['internalDate'] ?? 0)) ? intdiv((int) $m['internalDate'], 1000) : time()),
    'meta' => ['message_id' => gmail_header($h, 'Message-ID'), 'references' => gmail_header($h, 'References'), 'labels' => $labels],
  ];
}

function gmail_integration(): array {
  $i = get_integration('gmail');
  if ($i['status'] === 'disconnected') throw new NotConnected('gmail');
  return $i;
}
function gmail_account(): ?string { $i = get_integration('gmail'); return $i['status'] === 'disconnected' ? null : $i['account_label']; }

// Stores one thread. Returns how many messages were new.
function gmail_import_thread(string $threadId, string $me, bool $alert = true): int {
  $t = google_api('gmail', 'GET', GMAIL_BASE . '/threads/' . rawurlencode($threadId) . '?format=full');
  $msgs = array_values(array_filter($t['messages'] ?? [], fn($m) => !array_intersect($m['labelIds'] ?? [], GMAIL_DROP)));
  if (!$msgs) return 0;
  if (!array_filter($msgs, fn($m) => in_array('INBOX', $m['labelIds'] ?? [], true))) return 0; // only threads that reached the inbox
  if (!array_filter($msgs, fn($m) => !array_intersect($m['labelIds'] ?? [], GMAIL_NOISE))) return 0; // newsletters, social, updates
  $parsed = array_map(fn($m) => parse_gmail_message($m, $me), $msgs);
  $firstIn = null;
  foreach ($parsed as $p) if ($p['direction'] === 'in') { $firstIn = $p; break; }
  $contact = $firstIn ? ['name' => $firstIn['from_name'], 'address' => $firstIn['from_address']] : parse_address($parsed[0]['to_address']);
  $subject = $parsed[0]['subject'] ?: '(no subject)';
  $conv = upsert_conversation('gmail', $threadId, ['subject' => $subject, 'contact_name' => $contact['name'], 'contact_address' => $contact['address']]);
  $fresh = upsert_messages($conv, 'gmail', $parsed);
  if ($alert && $fresh) alert_new($conv, 'gmail', $fresh, $contact['name'], $subject);
  return count($fresh);
}

// Pulls what changed since the last sync (or the latest 30 inbox threads the first time).
function sync_gmail(bool $full = false, bool $alert = true): array {
  $integ = gmail_integration();
  $me = (string) ($integ['account_label'] ?? '');
  $ids = [];
  $historyId = !$full ? ($integ['settings']['history_id'] ?? null) : null;
  $newest = null;
  if ($historyId) {
    try {
      $page = '';
      do {
        $h = google_api('gmail', 'GET', GMAIL_BASE . '/history?startHistoryId=' . rawurlencode((string) $historyId) . '&historyTypes=messageAdded&historyTypes=labelAdded&historyTypes=labelRemoved&maxResults=200' . ($page ? '&pageToken=' . rawurlencode($page) : ''));
        foreach ($h['history'] ?? [] as $rec) {
          foreach (array_merge($rec['messagesAdded'] ?? [], $rec['labelsAdded'] ?? [], $rec['labelsRemoved'] ?? []) as $x) if (!empty($x['message']['threadId'])) $ids[$x['message']['threadId']] = true;
        }
        $newest = $h['historyId'] ?? $newest;
        $page = $h['nextPageToken'] ?? '';
      } while ($page);
    } catch (ApiError $e) {
      if ($e->status === 404) return sync_gmail(true, $alert); // history too old: start again
      throw $e;
    }
  } else {
    $list = google_api('gmail', 'GET', GMAIL_BASE . '/threads?labelIds=INBOX&maxResults=30&q=' . rawurlencode('-category:promotions -category:social -category:updates -category:forums'));
    foreach ($list['threads'] ?? [] as $t) $ids[$t['id']] = true;
    $newest = google_api('gmail', 'GET', GMAIL_BASE . '/profile')['historyId'] ?? null;
    $alert = $alert && !empty($integ['settings']['history_id']); // no alerts for the first import
  }
  $added = 0;
  foreach (array_slice(array_keys($ids), 0, 60) as $id) $added += gmail_import_thread((string) $id, $me, $alert);
  update_integration_settings('gmail', ['history_id' => $newest ?? $historyId]);
  mark_synced('gmail');
  return ['threads' => count($ids), 'added' => $added];
}

// Mark a whole thread read or unread in Gmail.
function gmail_set_read(string $threadId, bool $read): void {
  google_api('gmail', 'POST', GMAIL_BASE . '/threads/' . rawurlencode($threadId) . '/modify', $read ? ['removeLabelIds' => ['UNREAD']] : ['addLabelIds' => ['UNREAD']]);
}

function gmail_attachment(string $messageId, string $attachmentId): string {
  $a = google_api('gmail', 'GET', GMAIL_BASE . '/messages/' . rawurlencode($messageId) . '/attachments/' . rawurlencode($attachmentId));
  return b64url_decode((string) ($a['data'] ?? ''));
}

// Sends from the connected Gmail account. Returns ['id', 'threadId'].
function gmail_send(array $msg): array {
  $integ = gmail_integration();
  $raw = build_mime(array_merge($msg, ['from' => $integ['account_label']]));
  $body = ['raw' => b64url($raw)];
  if (!empty($msg['threadId'])) $body['threadId'] = $msg['threadId'];
  return google_api('gmail', 'POST', GMAIL_BASE . '/messages/send', $body);
}

// Gmail tells Google Pub/Sub about new mail; Pub/Sub calls /api/webhooks/gmail. Lasts 7 days, renewed by the daily job.
function gmail_start_watch(): ?array {
  $topic = setting('gmail_pubsub_topic');
  if ($topic === '') return null;
  $r = google_api('gmail', 'POST', GMAIL_BASE . '/watch', ['topicName' => $topic, 'labelIds' => ['INBOX'], 'labelFilterBehavior' => 'include']);
  update_integration_settings('gmail', ['watch_expires' => isset($r['expiration']) ? (int) $r['expiration'] : null]);
  return $r;
}
function gmail_stop_watch(): void { try { google_api('gmail', 'POST', GMAIL_BASE . '/stop'); } catch (Throwable) {} }
