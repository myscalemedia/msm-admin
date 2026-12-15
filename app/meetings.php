<?php
// Meetings: create, edit/reschedule, confirm (with a Google Meet or Zoom link), cancel, complete, emails.
declare(strict_types=1);

const MEETING_ZONES = ['Asia/Karachi', 'Asia/Dubai', 'Asia/Riyadh', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Toronto', 'Australia/Sydney', 'Asia/Singapore'];

function integration_live(string $p): bool { return get_integration($p)['status'] === 'connected'; }

// Makes or moves the online meeting (Google Calendar event with Meet, or Zoom). Returns [fields to save, warnings].
function meeting_sync_online(array $m, bool $moved): array {
  $out = []; $warn = [];
  $title = $m['title']; $minutes = (int) $m['duration_min']; $start = $m['starts_at'];
  $desc = implode("\n\n", array_filter([$m['notes'] ?? '', $m['attendee_email'] ? 'Client: ' . ($m['attendee_name'] ?? '') . ' <' . $m['attendee_email'] . '>' : '']));
  if (!$start || $m['status'] === 'cancelled') return [$out, $warn];
  try {
    if ($m['platform'] === 'google_meet') {
      if (!integration_live('google_calendar')) $warn[] = 'Google Calendar is not connected, so no Meet link was made';
      elseif (empty($m['calendar_event_id'])) { $ev = calendar_create($title, $start, $minutes, $m['attendee_email'] ?: null, $desc, true); $out['calendar_event_id'] = $ev['eventId']; $out['join_url'] = $ev['joinUrl']; }
      elseif ($moved) calendar_update($m['calendar_event_id'], ['title' => $title, 'start' => $start, 'minutes' => $minutes, 'description' => $desc, 'attendeeEmail' => $m['attendee_email']]);
    } elseif ($m['platform'] === 'zoom') {
      if (!integration_live('zoom')) $warn[] = 'Zoom is not connected, so no Zoom link was made';
      elseif (empty($m['zoom_meeting_id'])) { $z = zoom_create($title, $start, $minutes, $desc); $out['zoom_meeting_id'] = $z['meetingId']; $out['join_url'] = $z['joinUrl']; }
      elseif ($moved) zoom_update($m['zoom_meeting_id'], $title, $start, $minutes);
      if (integration_live('google_calendar') && empty($m['calendar_event_id'])) { $ev = calendar_create($title, $start, $minutes, null, trim($desc . "\n\nZoom: " . ($out['join_url'] ?? $m['join_url'] ?? '')), false); $out['calendar_event_id'] = $ev['eventId']; }
      elseif ($moved && !empty($m['calendar_event_id']) && integration_live('google_calendar')) calendar_update($m['calendar_event_id'], ['title' => $title, 'start' => $start, 'minutes' => $minutes]);
    } elseif (integration_live('google_calendar')) {
      if (empty($m['calendar_event_id'])) { $ev = calendar_create($title, $start, $minutes, null, trim($desc . "\n\n" . PLATFORMS[$m['platform']]), false); $out['calendar_event_id'] = $ev['eventId']; }
      elseif ($moved) calendar_update($m['calendar_event_id'], ['title' => $title, 'start' => $start, 'minutes' => $minutes]);
    }
  } catch (Throwable $e) {
    $warn[] = ($m['platform'] === 'zoom' ? 'Zoom' : 'Google Calendar') . ' said: ' . $e->getMessage();
  }
  return [$out, $warn];
}

function meeting_confirmation(array $m): array {
  $first = preg_split('/\s+/', trim((string) ($m['attendee_name'] ?? '')))[0] ?: 'there';
  $rows = [['When', date_time($m['starts_at']) . ' (' . zone_label() . ' time)']];
  if (!empty($m['timezone']) && $m['timezone'] !== tz_name() && in_array($m['timezone'], timezone_identifiers_list(), true)) $rows[] = ['Your time', date_time($m['starts_at'], $m['timezone']) . ' (' . str_replace('_', ' ', $m['timezone']) . ')'];
  $rows[] = ['Length', $m['duration_min'] . ' minutes'];
  $rows[] = ['Where', PLATFORMS[$m['platform']] ?? 'Online'];
  if (!empty($m['join_url'])) $rows[] = ['Join link', $m['join_url']];
  $paras = ["Hi $first, your call with My Scale Media is confirmed.", !empty($m['join_url']) ? 'Use the link below to join at the time shown.' : ($m['platform'] === 'whatsapp' ? "We'll call you on WhatsApp at that time." : "We'll be in touch at that time."), 'Need another time? Just reply to this email.'];
  return ['subject' => 'Confirmed: your call with My Scale Media, ' . date_time($m['starts_at']), 'paras' => $paras, 'rows' => $rows];
}
function send_meeting_confirmation(array $m): void {
  $c = meeting_confirmation($m);
  $text = implode("\n", array_merge($c['paras'], [''], array_map(fn($r) => "{$r[0]}: {$r[1]}", $c['rows'])));
  send_email(['to' => $m['attendee_email'], 'subject' => $c['subject'], 'text' => $text, 'html' => branded_html('Your call is confirmed', $c['paras'], $c['rows'])]);
  q('UPDATE meetings SET confirmation_sent_at = UTC_TIMESTAMP() WHERE id = ?', [$m['id']]);
}

// Returns [type, message, id].
function save_meeting(array $in): array {
  $id = is_uuid($in['id'] ?? '') ? $in['id'] : '';
  $date = mb_substr(trim((string) ($in['date'] ?? '')), 0, 10); $time = mb_substr(trim((string) ($in['time'] ?? '')), 0, 5);
  $startsAt = $date !== '' || $time !== '' ? from_local($date, $time) : null;
  if (($date !== '' || $time !== '') && !$startsAt) return ['bad', 'Pick a date and a time.', $id];
  $s = fn($k, $max = 500) => mb_substr(trim((string) ($in[$k] ?? '')), 0, $max);
  $row = [
    'title' => $s('title', 200), 'duration_min' => min(600, max(5, (int) ($in['duration_min'] ?? 30) ?: 30)),
    'platform' => isset(PLATFORMS[$in['platform'] ?? '']) ? $in['platform'] : 'google_meet', 'status' => isset(MEETING_STATUS[$in['status'] ?? '']) ? $in['status'] : 'pending',
    'attendee_name' => $s('attendee_name', 200) ?: null, 'attendee_email' => mb_strtolower($s('attendee_email', 254)) ?: null,
    'timezone' => $s('timezone', 60) ?: null, 'notes' => $s('notes', 5000) ?: null, 'client_id' => is_uuid($in['client_id'] ?? '') ? $in['client_id'] : null,
    'inquiry_id' => is_uuid($in['inquiry_id'] ?? '') ? $in['inquiry_id'] : null, 'starts_at' => $startsAt,
  ];
  if ($row['title'] === '') $row['title'] = $row['attendee_name'] ? 'Call with ' . $row['attendee_name'] : 'Meeting';
  if ($row['attendee_email'] && !valid_email($row['attendee_email'])) return ['bad', 'That email address does not look right.', $id];
  if ($row['timezone'] && !in_array($row['timezone'], timezone_identifiers_list(), true)) return ['bad', 'Pick the time zone from the list (for example Europe/London).', $id];
  if ($row['status'] === 'confirmed' && !$row['starts_at']) return ['bad', 'A confirmed meeting needs a date and time.', $id];
  $before = null;
  if ($id) { $before = row('SELECT * FROM meetings WHERE id = ?', [$id]); if (!$before) return ['bad', 'That meeting no longer exists.', $id]; }
  if ($row['client_id'] && !val('SELECT id FROM clients WHERE id = ?', [$row['client_id']])) $row['client_id'] = null;
  if ($row['inquiry_id'] && !val('SELECT id FROM website_inquiries WHERE id = ?', [$row['inquiry_id']])) $row['inquiry_id'] = null;
  if (!$row['client_id'] && $row['attendee_email']) $row['client_id'] = find_client($row['attendee_email']);
  $moved = $before && ($before['starts_at'] !== $row['starts_at'] || (int) $before['duration_min'] !== $row['duration_min']);
  $merged = array_merge($before ?? ['calendar_event_id' => null, 'zoom_meeting_id' => null, 'join_url' => null], $row);
  if ($before && $before['platform'] !== $row['platform']) {
    if ($before['zoom_meeting_id'] && $row['platform'] !== 'zoom') { try { zoom_delete($before['zoom_meeting_id']); } catch (Throwable) {} $merged['zoom_meeting_id'] = null; $merged['join_url'] = null; }
    if ($before['calendar_event_id']) { try { calendar_cancel($before['calendar_event_id'], false); } catch (Throwable) {} $merged['calendar_event_id'] = null; if ($row['platform'] !== 'zoom') $merged['join_url'] = null; }
  }
  $warn = [];
  if ($merged['status'] === 'confirmed') { [$out, $warn] = meeting_sync_online($merged, (bool) $moved); $merged = array_merge($merged, $out); }
  $save = $row + ['calendar_event_id' => $merged['calendar_event_id'] ?: null, 'zoom_meeting_id' => $merged['zoom_meeting_id'] ?: null, 'join_url' => $merged['join_url'] ?: null];
  if ($id) update('meetings', $save, 'id = ?', [$id]);
  else { $id = uuid(); insert('meetings', ['id' => $id] + $save); }
  if ($moved && $before['status'] === 'confirmed') record_activity('meeting', 'Meeting moved: ' . ($row['attendee_name'] ?: $row['title']), $row['starts_at'] ? date_time($row['starts_at']) : null, "/meetings/$id", false);
  if ($warn) return ['warn', 'Saved. ' . implode('. ', $warn) . '.', $id];
  return ['good', $before ? ($moved ? 'Saved. The new time is on the calendar.' : 'Saved.') : 'Meeting created.', $id];
}

function confirm_meeting(string $id): array {
  $m = row('SELECT * FROM meetings WHERE id = ?', [$id]);
  if (!$m) return ['bad', 'Not found.'];
  if (!$m['starts_at']) return ['bad', 'Set a date and time first (Edit).'];
  $m['status'] = 'confirmed';
  [$out, $warn] = meeting_sync_online($m, false);
  $m = array_merge($m, $out);
  q("UPDATE meetings SET status = 'confirmed', calendar_event_id = ?, zoom_meeting_id = ?, join_url = ? WHERE id = ?", [$m['calendar_event_id'], $m['zoom_meeting_id'], $m['join_url'], $id]);
  if ($m['inquiry_id']) q("UPDATE website_inquiries SET status = 'in_progress' WHERE id = ? AND status = 'new'", [$m['inquiry_id']]);
  $sent = false;
  if ($m['attendee_email']) {
    try { send_meeting_confirmation($m); $sent = true; } catch (Throwable $e) { $warn[] = 'The confirmation email was not sent: ' . $e->getMessage(); }
  } else $warn[] = 'No client email on this meeting, so no confirmation was sent';
  record_activity('meeting', 'Meeting confirmed: ' . ($m['attendee_name'] ?: $m['title']), date_time($m['starts_at']), "/meetings/$id", false);
  if ($warn) return ['warn', 'Confirmed. ' . implode('. ', $warn) . '.'];
  return ['good', $sent ? 'Confirmed, and the client has been emailed.' : 'Confirmed.'];
}

function set_meeting_status(string $id, string $status): array {
  if (!isset(MEETING_STATUS[$status])) return ['bad', 'Unknown status.'];
  if ($status === 'confirmed') return confirm_meeting($id);
  $m = row('SELECT * FROM meetings WHERE id = ?', [$id]);
  if (!$m) return ['bad', 'Not found.'];
  $warn = []; $patch = ['status' => $status];
  if ($status === 'cancelled') {
    if ($m['calendar_event_id']) { try { calendar_cancel($m['calendar_event_id']); $patch['calendar_event_id'] = null; if ($m['platform'] === 'google_meet') $patch['join_url'] = null; } catch (Throwable $e) { $warn[] = 'Calendar: ' . $e->getMessage(); } }
    if ($m['zoom_meeting_id']) { try { zoom_delete($m['zoom_meeting_id']); $patch['zoom_meeting_id'] = null; $patch['join_url'] = null; } catch (Throwable $e) { $warn[] = 'Zoom: ' . $e->getMessage(); } }
  }
  update('meetings', $patch, 'id = ?', [$id]);
  if ($status === 'cancelled') record_activity('meeting', 'Meeting cancelled: ' . ($m['attendee_name'] ?: $m['title']), $m['starts_at'] ? date_time($m['starts_at']) : null, "/meetings/$id", false);
  if ($warn) return ['warn', 'Saved, but: ' . implode('. ', $warn)];
  return ['good', 'Marked ' . mb_strtolower(MEETING_STATUS[$status]) . '.'];
}

function delete_meeting(string $id): void {
  $m = row('SELECT calendar_event_id, zoom_meeting_id, status FROM meetings WHERE id = ?', [$id]);
  if ($m && $m['status'] !== 'completed') {
    if ($m['calendar_event_id']) { try { calendar_cancel($m['calendar_event_id']); } catch (Throwable) {} }
    if ($m['zoom_meeting_id']) { try { zoom_delete($m['zoom_meeting_id']); } catch (Throwable) {} }
  }
  q('DELETE FROM meetings WHERE id = ?', [$id]);
}

// The meeting form (new and edit).
function meeting_form(array $m, array $clients): string {
  $local = to_local_parts($m['starts_at'] ?? null);
  ob_start(); ?>
<form method="post" action="<?= e(!empty($m['id']) ? '/meetings/' . $m['id'] : '/meetings/new') ?>" class="stack">
  <?= csrf_field() ?><?= hidden('do', 'save') ?><?= back_field() ?>
  <?php if (!empty($m['id'])): ?><?= hidden('id', $m['id']) ?><?php endif; ?>
  <?= hidden('inquiry_id', $m['inquiry_id'] ?? '') ?>
  <div class="form-grid">
    <label class="field full"><span>Title</span><input class="input" name="title" value="<?= e($m['title'] ?? '') ?>" placeholder="Call with the client" maxlength="200"></label>
    <label class="field"><span>Client name</span><input class="input" name="attendee_name" value="<?= e($m['attendee_name'] ?? '') ?>" maxlength="200"></label>
    <label class="field"><span>Client email</span><input class="input" type="email" name="attendee_email" value="<?= e($m['attendee_email'] ?? '') ?>"><small>Gets the calendar invite and emails.</small></label>
    <label class="field"><span>Date</span><input class="input" type="date" name="date" value="<?= e($local['date']) ?>"></label>
    <label class="field"><span>Time (<?= e(zone_label()) ?> time)</span><input class="input" type="time" name="time" step="300" value="<?= e($local['time']) ?>"></label>
    <label class="field"><span>Length</span><select class="select" name="duration_min"><?php foreach ([15, 30, 45, 60, 90, 120] as $n): ?><option value="<?= $n ?>"<?= sel($n, $m['duration_min'] ?? 30) ?>><?= $n ?> minutes</option><?php endforeach; ?></select></label>
    <label class="field"><span>Where</span><select class="select" name="platform"><?= options(PLATFORMS, $m['platform'] ?? 'google_meet') ?></select></label>
    <label class="field"><span>Status</span><select class="select" name="status"><?= options(MEETING_STATUS, $m['status'] ?? 'pending') ?></select><small>Confirmed meetings get a Meet or Zoom link when that app is connected.</small></label>
    <label class="field"><span>Client's time zone</span><input class="input" name="timezone" list="zones" value="<?= e($m['timezone'] ?? '') ?>" placeholder="e.g. Europe/London"><datalist id="zones"><?php foreach (MEETING_ZONES as $z): ?><option value="<?= e($z) ?>"><?php endforeach; ?></datalist></label>
    <label class="field full"><span>Client in the CRM</span><select class="select" name="client_id"><option value="">Not linked (matched by email when possible)</option><?php foreach ($clients as $c): ?><option value="<?= e($c['id']) ?>"<?= sel($c['id'], $m['client_id'] ?? '') ?>><?= e($c['name'] . ($c['email'] ? ' · ' . $c['email'] : '')) ?></option><?php endforeach; ?></select></label>
    <label class="field full"><span>Notes</span><textarea class="textarea" name="notes" maxlength="5000" placeholder="Agenda, what they asked about, links"><?= e($m['notes'] ?? '') ?></textarea></label>
  </div>
  <div class="btn-row"><?= submit_btn(!empty($m['id']) ? 'Save changes' : 'Create meeting', 'Saving…') ?></div>
</form>
<?php return (string) ob_get_clean();
}
