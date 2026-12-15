<?php
// New meeting (prefilled from ?inquiry= or ?client=). /meetings/{id}/edit goes to the meeting page, which has the form.
declare(strict_types=1);
require_once APP . '/meetings.php';

$user = require_admin();
if (!empty($P['id'])) redirect('/meetings/' . $P['id']);
if (is_post()) {
  check_csrf();
  $in = $_POST; unset($in['id']);
  [$type, $msg, $id] = save_meeting($in);
  if ($type === 'bad') back('bad', $msg);
  flash($type, $msg);
  redirect("/meetings/$id");
}
$clients = rows('SELECT id, name, email FROM clients ORDER BY name LIMIT 1000');
$m = [];
if (is_uuid(g('inquiry', 36)) && ($i = row('SELECT id, name, email, client_id, meeting_at, meeting_timezone, meeting_platform, message FROM website_inquiries WHERE id = ?', [g('inquiry', 36)]))) {
  $pf = (string) $i['meeting_platform'];
  $m = ['inquiry_id' => $i['id'], 'attendee_name' => $i['name'], 'attendee_email' => $i['email'], 'client_id' => $i['client_id'], 'starts_at' => $i['meeting_at'], 'timezone' => $i['meeting_timezone'], 'title' => 'Call with ' . $i['name'], 'notes' => $i['message'] ?? '',
    'platform' => preg_match('/zoom/i', $pf) ? 'zoom' : (preg_match('/whatsapp/i', $pf) ? 'whatsapp' : 'google_meet')];
}
if (is_uuid(g('client', 36)) && ($c = row('SELECT id, name, email FROM clients WHERE id = ?', [g('client', 36)]))) {
  $m = array_merge($m, ['client_id' => $c['id'], 'attendee_name' => $c['name'], 'attendee_email' => $c['email'], 'title' => 'Call with ' . $c['name']]);
}
ob_start(); ?>
<main class="page" style="max-width:860px">
  <a href="/meetings" class="btn btn--ghost btn--sm" style="margin-bottom:12px"><?= icon('back') ?>Meetings</a>
  <section class="panel"><div class="panel__head"><h2>New meeting</h2></div><div class="panel__body"><?= meeting_form($m, $clients) ?></div></section>
</main>
<?php render('New meeting', (string) ob_get_clean(), $user);
