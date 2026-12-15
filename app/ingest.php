<?php
// Stores conversations and messages from every channel in one shape, links them to clients, and raises alerts.
declare(strict_types=1);

function find_client(?string $email = null, ?string $instagramId = null, ?string $facebookId = null): ?string {
  $id = null;
  if ($email) $id = val('SELECT id FROM clients WHERE email = ? LIMIT 1', [mb_strtolower(trim($email))]);
  elseif ($instagramId) $id = val('SELECT id FROM clients WHERE instagram_id = ? LIMIT 1', [$instagramId]);
  elseif ($facebookId) $id = val('SELECT id FROM clients WHERE facebook_id = ? LIMIT 1', [$facebookId]);
  return $id ?: null;
}

// Creates the conversation if new; updates its subject and contact. Returns ['id', 'client_id', 'archived'].
function upsert_conversation(string $channel, string $externalId, array $o = []): array {
  $subject = array_key_exists('subject', $o) ? ($o['subject'] ? clip($o['subject'], 300) : null) : false;
  $name = !empty($o['contact_name']) ? clip($o['contact_name'], 200) : null;
  $addr = !empty($o['contact_address']) ? clip($o['contact_address'], 300) : null;
  $meta = isset($o['meta']) ? jencode($o['meta']) : null;
  q('INSERT INTO conversations (id, channel, external_id, subject, contact_name, contact_address, meta) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE subject = IF(?, VALUES(subject), subject), contact_name = COALESCE(VALUES(contact_name), contact_name),
       contact_address = COALESCE(VALUES(contact_address), contact_address), meta = COALESCE(VALUES(meta), meta)',
    [uuid(), $channel, $externalId, $subject === false ? null : $subject, $name, $addr, $meta, (int) ($subject !== false)]);
  $c = row('SELECT id, client_id, archived FROM conversations WHERE channel = ? AND external_id = ?', [$channel, $externalId]);
  if (!$c['client_id']) {
    $cid = $o['client_id'] ?? null;
    if (!$cid) $cid = $channel === 'instagram' ? find_client(null, $externalId) : ($channel === 'facebook' ? find_client(null, null, $externalId) : find_client($addr));
    if ($cid) { q('UPDATE conversations SET client_id = ? WHERE id = ?', [$cid, $c['id']]); $c['client_id'] = $cid; }
  }
  return $c;
}

// Keeps unread count, last time and preview of a conversation in step with its messages.
function refresh_conversation(string $id): void {
  $last = row('SELECT body_text, subject, sent_at FROM messages WHERE conversation_id = ? ORDER BY sent_at DESC, created_at DESC LIMIT 1', [$id]);
  $unread = (int) val("SELECT COUNT(*) FROM messages WHERE conversation_id = ? AND direction = 'in' AND is_read = 0", [$id]);
  $preview = null;
  if ($last) {
    $t = trim((string) ($last['body_text'] ?? '')) !== '' ? $last['body_text'] : ($last['subject'] ?? '');
    $preview = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) $t) ?? ''), 0, 180);
  }
  q('UPDATE conversations SET unread_count = ?, last_message_at = ?, preview = ? WHERE id = ?', [$unread, $last['sent_at'] ?? null, $preview, $id]);
}

// Adds messages not stored yet (by channel + external id) and updates the read state of the others.
// Each message: external_id, direction in|out, from_name, from_address, to_address, subject, body_text, body_html,
// attachments (array), is_read, sent_at (any date string), meta (array). Returns the new ones.
function upsert_messages(array $conv, string $channel, array $list): array {
  if (!$list) return [];
  $fresh = [];
  foreach ($list as $m) {
    $dir = $m['direction'] === 'out' ? 'out' : 'in';
    $sent = to_utc($m['sent_at'] ?? null) ?? now_utc();
    $isRead = $dir === 'out' ? 1 : (int) !empty($m['is_read']);
    $added = insert('messages', [
      'id' => uuid(), 'conversation_id' => $conv['id'], 'channel' => $channel, 'external_id' => mb_substr((string) $m['external_id'], 0, 255), 'direction' => $dir,
      'from_name' => !empty($m['from_name']) ? clip($m['from_name'], 200) : null, 'from_address' => !empty($m['from_address']) ? clip($m['from_address'], 300) : null,
      'to_address' => !empty($m['to_address']) ? mb_substr((string) $m['to_address'], 0, 2000) : null, 'subject' => !empty($m['subject']) ? clip($m['subject'], 500) : null,
      'body_text' => isset($m['body_text']) ? mb_substr((string) $m['body_text'], 0, 100000) : null, 'body_html' => !empty($m['body_html']) ? mb_substr((string) $m['body_html'], 0, 400000) : null,
      'attachments' => jencode($m['attachments'] ?? []), 'is_read' => $isRead, 'sent_at' => $sent, 'meta' => jencode($m['meta'] ?? (object) []),
    ], true);
    if ($added) $fresh[] = ['external_id' => $m['external_id'], 'direction' => $dir, 'body_text' => $m['body_text'] ?? '', 'from_name' => $m['from_name'] ?? null, 'sent_at' => $sent];
    elseif ($dir === 'in') q('UPDATE messages SET is_read = ? WHERE channel = ? AND external_id = ? AND is_read <> ?', [$isRead, $channel, $m['external_id'], $isRead]);
  }
  refresh_conversation($conv['id']);
  $inbound = array_values(array_filter($fresh, fn($r) => $r['direction'] === 'in'));
  if ($inbound) {
    if (!empty($conv['archived'])) q('UPDATE conversations SET archived = 0 WHERE id = ?', [$conv['id']]);
    if (!empty($conv['client_id'])) {
      $lastAt = max(array_column($inbound, 'sent_at'));
      q('UPDATE clients SET last_contact_at = ? WHERE id = ? AND (last_contact_at IS NULL OR last_contact_at < ?)', [$lastAt, $conv['client_id'], $lastAt]);
    }
  }
  return $fresh;
}

// One alert per conversation for new inbound messages (not one per message).
function alert_new(array $conv, string $channel, array $fresh, ?string $name = null, ?string $subject = null): void {
  $inbound = array_values(array_filter($fresh, fn($m) => $m['direction'] === 'in'));
  if (!$inbound) return;
  $latest = end($inbound);
  $who = $name ?: ($latest['from_name'] ?: 'Someone');
  $label = CHANNELS[$channel]['label'];
  $title = $channel === 'gmail' ? "New email from $who" : "New $label message from $who";
  $body = $channel === 'gmail' && $subject ? $subject . ': ' . clip($latest['body_text'], 120) : clip($latest['body_text'], 160);
  record_activity($channel === 'gmail' ? 'email' : $channel, $title, $body, '/inbox?c=' . $conv['id']);
}
