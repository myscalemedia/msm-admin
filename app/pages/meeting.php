<?php
// One meeting: edit or reschedule, confirm (Meet or Zoom link + email), complete, cancel, emails, delete.
declare(strict_types=1);
require_once APP . '/meetings.php';

$user = require_admin();
$id = $P['id'];
if (is_post()) {
  check_csrf();
  $do = p('do', 20);
  if (!val('SELECT id FROM meetings WHERE id = ?', [$id])) back('bad', 'That meeting no longer exists.', '/meetings');
  if ($do === 'save') { $in = $_POST; $in['id'] = $id; [$type, $msg] = save_meeting($in); back($type, $msg); }
  if ($do === 'status') { [$type, $msg] = set_meeting_status($id, p('status', 20)); back($type, $msg); }
  if ($do === 'delete') { delete_meeting($id); flash('good', 'Meeting deleted.'); redirect('/meetings'); }
  if ($do === 'email') {
    $m = row('SELECT * FROM meetings WHERE id = ?', [$id]);
    if (!$m['attendee_email']) back('bad', "Add the client's email to this meeting first (Edit).");
    try {
      if (p('kind') === 'followup') {
        $body = mb_substr(trim((string) ($_POST['body'] ?? '')), 0, 8000);
        if ($body === '') back('bad', 'Write the follow-up first.');
        $paras = array_values(array_filter(array_map('trim', preg_split('/\n{2,}/', str_replace("\r", '', $body)))));
        send_email(['to' => $m['attendee_email'], 'subject' => 'Thanks for the call · My Scale Media', 'text' => $body, 'html' => branded_html('Thanks for the call', $paras)]);
        q('UPDATE meetings SET followup_sent_at = UTC_TIMESTAMP() WHERE id = ?', [$id]);
        back('good', 'Follow-up sent.');
      }
      if (!$m['starts_at']) back('bad', 'Set a date and time first.');
      send_meeting_confirmation($m);
      back('good', 'Confirmation sent.');
    } catch (Throwable $e) { back('bad', $e->getMessage()); }
  }
  back('bad', 'Unknown action.');
}

$m = row('SELECT m.*, c.name AS client_name, i.ref AS inquiry_ref FROM meetings m LEFT JOIN clients c ON c.id = m.client_id LEFT JOIN website_inquiries i ON i.id = m.inquiry_id WHERE m.id = ?', [$id]);
if (!$m) not_found('meeting');
$clients = rows('SELECT id, name, email FROM clients ORDER BY name LIMIT 1000');
$first = preg_split('/\s+/', trim((string) $m['attendee_name']))[0] ?: 'there';
$followup = "Hi $first,\n\nThanks for your time today. As we discussed, here are the next steps:\n\n- \n\nIf anything is unclear, just reply to this email.\n\nBest,\nMy Scale Media";
$here = "/meetings/$id";
$btn = function (string $status, string $label, string $class, string $ic = '', string $confirm = '') use ($id, $here): string {
  return '<form method="post" action="' . e($here) . '"' . ($confirm ? ' data-confirm="' . e($confirm) . '"' : '') . '>' . csrf_field() . hidden('do', 'status') . hidden('status', $status) . back_field($here) . submit_btn($label, 'Working…', $class, $ic) . '</form>';
};
$s = $m['status'];
$kind = g('email') === 'confirmation' ? 'confirmation' : 'followup';

ob_start(); ?>
<main class="page">
  <a href="/meetings" class="btn btn--ghost btn--sm" style="margin-bottom:12px"><?= icon('back') ?>Meetings</a>
  <div class="split">
    <section class="panel">
      <div class="panel__head"><h2>Edit or reschedule</h2></div>
      <div class="panel__body"><?= meeting_form($m, $clients) ?></div>
    </section>
    <aside class="stack detail" style="gap:16px">
      <section class="panel"><div class="panel__body" style="padding-top:18px">
        <div class="row" style="align-items:flex-start">
          <div class="grow"><h2 style="font-size:19px"><?= e($m['attendee_name'] ?: $m['title']) ?></h2><p class="mute" style="font-size:13.5px"><?= e(($m['starts_at'] ? date_time($m['starts_at']) : 'Time to be agreed') . ' · ' . $m['duration_min'] . ' min · ' . (PLATFORMS[$m['platform']] ?? '')) ?></p></div>
          <?= pill_for('meeting', $s) ?>
        </div>
        <?php if ($m['timezone'] && $m['starts_at'] && $m['timezone'] !== tz_name() && in_array($m['timezone'], timezone_identifiers_list(), true)): ?><p class="mute" style="font-size:13px;margin-top:6px">Client's time: <?= e(date_time($m['starts_at'], $m['timezone']) . ' (' . str_replace('_', ' ', $m['timezone']) . ')') ?></p><?php endif; ?>
        <?php if ($m['join_url']): ?><div class="row" style="margin-top:12px"><a class="btn btn--sm btn--primary" href="<?= e($m['join_url']) ?>" target="_blank" rel="noreferrer"><?= icon('video') ?>Join</a><span class="mono mute truncate" style="font-size:12px"><?= e($m['join_url']) ?></span></div><?php endif; ?>
        <div class="row" style="gap:6px;margin-top:10px;flex-wrap:wrap">
          <?php if ($m['client_name']): ?><a class="btn btn--ghost btn--sm" href="/clients/<?= e($m['client_id']) ?>"><?= icon('user') ?><?= e($m['client_name']) ?></a><?php endif; ?>
          <?php if ($m['inquiry_ref']): ?><a class="btn btn--ghost btn--sm" href="/inquiries?id=<?= e($m['inquiry_id']) ?>"><?= icon('form') ?><?= e($m['inquiry_ref']) ?></a><?php endif; ?>
        </div>
        <hr class="divider">
        <div class="btn-row">
          <?php if ($s !== 'confirmed' && $s !== 'completed'): ?><?= $btn('confirmed', 'Confirm and email the client', 'btn btn--primary', 'check') ?><?php endif; ?>
          <?php if ($s === 'confirmed'): ?><?= $btn('completed', 'Mark completed', 'btn', 'checkCircle') ?><?php endif; ?>
          <?php if ($s !== 'cancelled' && $s !== 'completed'): ?><?= $btn('cancelled', 'Cancel meeting', 'btn btn--danger', 'x', 'Cancel this meeting? The calendar invite and Zoom meeting are cancelled too.') ?><?php endif; ?>
          <?php if ($s === 'cancelled' || $s === 'completed'): ?><?= $btn('pending', 'Reopen as pending', 'btn') ?><?php endif; ?>
          <form method="post" action="<?= e($here) ?>" data-confirm="Delete this meeting from the dashboard?"><?= csrf_field() ?><?= hidden('do', 'delete') ?><?= submit_btn('Delete', 'Deleting…', 'btn btn--ghost btn--danger', 'trash') ?></form>
        </div>
      </div></section>
      <section class="panel"><div class="panel__head"><h2>Emails to the client</h2></div><div class="panel__body">
        <?php if (!$m['attendee_email']): ?>
          <p class="mute" style="font-size:13.5px">Add the client's email (Edit) to send a confirmation or follow-up.</p>
        <?php else: ?>
          <div class="stack" style="gap:10px">
            <nav class="tabs" aria-label="Which email">
              <a class="tab" href="<?= e($here) ?>"<?= cur($kind === 'followup') ?>>Follow-up</a>
              <a class="tab" href="<?= e($here) ?>?email=confirmation"<?= cur($kind === 'confirmation') ?>>Confirmation</a>
            </nav>
            <form method="post" action="<?= e($here) ?>" class="stack" style="gap:10px">
              <?= csrf_field() ?><?= hidden('do', 'email') ?><?= hidden('kind', $kind) ?><?= back_field($here . ($kind === 'confirmation' ? '?email=confirmation' : '')) ?>
              <?php if ($kind === 'followup'): ?>
                <textarea class="textarea" name="body" style="min-height:150px" aria-label="Follow-up email"><?= e($followup) ?></textarea>
                <small class="mute"><?= $m['followup_sent_at'] ? 'Last follow-up sent ' . e(mb_strtolower(ago($m['followup_sent_at']))) . '.' : 'Not sent yet.' ?></small>
              <?php else: ?>
                <small class="mute">Sends the time, length, place and join link. <?= $m['confirmation_sent_at'] ? 'Last sent ' . e(mb_strtolower(ago($m['confirmation_sent_at']))) . '.' : 'Not sent yet.' ?></small>
              <?php endif; ?>
              <div><?= submit_btn($kind === 'followup' ? 'Send follow-up' : 'Send confirmation', 'Sending…', 'btn btn--primary', 'send') ?></div>
            </form>
          </div>
        <?php endif; ?>
      </div></section>
    </aside>
  </div>
</main>
<?php render('Meeting', (string) ob_get_clean(), $user);
