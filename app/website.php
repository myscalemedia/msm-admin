<?php
// Website forms -> the dashboard. The website (api/contact.js on Vercel) posts each saved form to
// /api/webhooks/website, signed with the shared WEBSITE_WEBHOOK_SECRET. Here it becomes: a client (found by email,
// or new), a website inquiry, a conversation in the inbox, a meeting request for booking forms, and an alert.
declare(strict_types=1);

// Header "x-msm-signature: t=<unix seconds>,v1=<hex hmac-sha256 of "<t>.<body>">"; at most 10 minutes old.
function verify_website_signature(string $raw, ?string $header, ?int $now = null): bool {
  $secret = setting('website_webhook_secret');
  if ($secret === '' || !$header) return false;
  $parts = [];
  foreach (explode(',', $header) as $p) { $kv = explode('=', trim($p), 2); if (count($kv) === 2) $parts[$kv[0]] = $kv[1]; }
  $t = isset($parts['t']) && ctype_digit($parts['t']) ? (int) $parts['t'] : null;
  if ($t === null || abs(($now ?? time()) - $t) > 600) return false;
  return safe_equal($parts['v1'] ?? '', hash_hmac('sha256', "$t.$raw", $secret));
}

function form_str($v, int $max = 500): string { return is_string($v) || is_int($v) || is_float($v) ? mb_substr(trim((string) $v), 0, $max) : ''; }
function platform_from(string $p): string { return preg_match('/zoom/i', $p) ? 'zoom' : (preg_match('/whatsapp/i', $p) ? 'whatsapp' : 'google_meet'); }

function ingest_website_form(array $p): array {
  $ref = form_str($p['ref'] ?? '', 20); $form = form_str($p['form'] ?? '', 20); $name = form_str($p['name'] ?? '', 200); $email = mb_strtolower(form_str($p['email'] ?? '', 254));
  if (!preg_match('/^MSM-[A-Z0-9]{4,12}$/', $ref) || !isset(FORMS[$form]) || $name === '' || !valid_email($email)) throw new InvalidArgumentException('Invalid form payload');
  $seen = val('SELECT id FROM website_inquiries WHERE ref = ?', [$ref]);
  if ($seen) return ['duplicate' => true, 'id' => $seen];

  $details = [];
  if (isset($p['details']) && is_array($p['details']) && !array_is_list($p['details'])) {
    foreach (array_slice($p['details'], 0, 20, true) as $k => $v) { $k = form_str((string) $k, 40); if ($k !== '' && is_scalar($v)) $details[$k] = form_str((string) $v, 500); }
  }
  $v = [];
  foreach (['phone' => 60, 'company' => 200, 'website' => 300, 'instagram' => 200, 'service' => 300, 'plan' => 200, 'plan_price' => 60, 'message' => 5000] as $k => $max) {
    $s = form_str($p[$k] ?? '', $max);
    $v[$k] = $s !== '' ? $s : null;
  }
  $meetingAt = !empty($p['meeting_at']) ? to_utc(form_str($p['meeting_at'], 60)) : null;
  $receivedAt = (!empty($p['received_at']) ? to_utc(form_str($p['received_at'], 60)) : null) ?? now_utc();
  if (utc_ts($receivedAt) > time() + 600) $receivedAt = now_utc();
  $platformText = form_str($p['meeting_platform'] ?? '', 60);
  $zone = form_str($p['meeting_timezone'] ?? '', 60);

  db()->beginTransaction();
  try {
    // client: by email, else a new lead
    $clientId = find_client($email);
    if (!$clientId) {
      $clientId = uuid();
      insert('clients', ['id' => $clientId, 'name' => $name, 'email' => $email, 'phone' => $v['phone'], 'company' => $v['company'], 'website' => $v['website'], 'instagram' => $v['instagram'],
        'service' => $v['service'] ?? $v['plan'], 'budget' => isset($details['budget']) ? mb_substr($details['budget'], 0, 100) : null, 'source' => 'website', 'status' => 'lead', 'last_contact_at' => $receivedAt]);
      record_activity('client', "New client: $name", 'Added from a website form', "/clients/$clientId", false);
    } else {
      q('UPDATE clients SET last_contact_at = ? WHERE id = ? AND (last_contact_at IS NULL OR last_contact_at < ?)', [$receivedAt, $clientId, $receivedAt]);
    }

    // the inbox conversation, with the form as its first message
    $subject = FORMS[$form] . ' · ' . $ref;
    $pairs = [['Service', $v['service']], ['Plan', $v['plan'] ? $v['plan'] . ($v['plan_price'] ? " ({$v['plan_price']})" : '') : null], ['Company', $v['company']], ['Phone / WhatsApp', $v['phone']], ['Website', $v['website']], ['Instagram', $v['instagram']],
      ['Meeting', $meetingAt ? date_time($meetingAt) . ' (Pakistan time)' . ($platformText !== '' ? " · $platformText" : '') : null]];
    foreach ($details as $k => $val) $pairs[] = [DETAIL_LABELS[$k] ?? $k, $val];
    $lines = [];
    foreach ($pairs as [$k, $val]) if ($val !== null && $val !== '') $lines[] = "$k: $val";
    $body = trim(($v['message'] ?? '') . ($lines ? "\n\n" . implode("\n", $lines) : ''));
    $conv = upsert_conversation('website', $ref, ['subject' => $subject, 'contact_name' => $name, 'contact_address' => $email, 'client_id' => $clientId]);
    upsert_messages($conv, 'website', [['external_id' => $ref, 'direction' => 'in', 'from_name' => $name, 'from_address' => $email, 'subject' => $subject, 'body_text' => $body !== '' ? $body : '(no message)', 'is_read' => false, 'sent_at' => $receivedAt]]);

    $inqId = uuid();
    insert('website_inquiries', array_merge(['id' => $inqId, 'ref' => $ref, 'form' => $form, 'name' => $name, 'email' => $email], $v, [
      'details' => jencode($details ?: (object) []), 'meeting_at' => $meetingAt, 'meeting_timezone' => $zone ?: null, 'meeting_platform' => $platformText ?: null,
      'client_id' => $clientId, 'conversation_id' => $conv['id'], 'received_at' => $receivedAt,
    ]));

    // booking forms become meeting requests
    $booking = $form === 'meeting' || $form === 'book';
    if ($booking) {
      insert('meetings', ['id' => uuid(), 'client_id' => $clientId, 'inquiry_id' => $inqId, 'title' => "Call with $name", 'starts_at' => $meetingAt, 'duration_min' => 30, 'timezone' => $zone ?: null,
        'platform' => platform_from($platformText), 'status' => 'pending', 'attendee_name' => $name, 'attendee_email' => $email, 'notes' => $v['message']]);
    }
    db()->commit();
  } catch (Throwable $e) {
    db()->rollBack();
    if ($e instanceof PDOException && ($e->errorInfo[1] ?? 0) == 1062 && val('SELECT id FROM website_inquiries WHERE ref = ?', [$ref])) return ['duplicate' => true];
    throw $e;
  }
  record_activity(
    $booking ? 'meeting_request' : 'inquiry',
    $booking ? "Meeting request from $name" : "New website inquiry from $name",
    $booking && $meetingAt ? date_time($meetingAt) . ' · ' . FORMS[$form] : FORMS[$form] . (($v['plan'] ?? $v['service']) ? ' · ' . ($v['plan'] ?? $v['service']) : ''),
    $booking ? '/meetings?tab=requests' : "/inquiries?id=$inqId"
  );
  return ['id' => $inqId];
}
