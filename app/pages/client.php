<?php
// One client: details, status, notes, and everything that happened with them (messages, inquiries, meetings).
declare(strict_types=1);
require_once APP . '/clients.php';

$user = require_admin();
$id = $P['id'];
if (is_post()) {
  check_csrf();
  if (!val('SELECT id FROM clients WHERE id = ?', [$id])) back('bad', 'That client no longer exists.', '/clients');
  $do = p('do', 20);
  if ($do === 'save') { [$err] = save_client($_POST, $id); back($err ? 'bad' : 'good', $err ?: 'Saved.'); }
  if ($do === 'status') {
    if (!isset(CLIENT_STATUS[p('status')])) back('bad', 'Unknown status.');
    q('UPDATE clients SET status = ? WHERE id = ?', [p('status'), $id]);
    back('good', 'Status saved: ' . CLIENT_STATUS[p('status')] . '.');
  }
  if ($do === 'note') {
    $body = mb_substr(trim((string) ($_POST['body'] ?? '')), 0, 5000);
    if ($body === '') back('bad', 'Write the note first.');
    insert('client_notes', ['id' => uuid(), 'client_id' => $id, 'body' => $body, 'author_email' => $user['email']]);
    back('good', 'Note added.');
  }
  if ($do === 'delete_note') { q('DELETE FROM client_notes WHERE id = ? AND client_id = ?', [p('note', 36), $id]); back('good', 'Note deleted.'); }
  if ($do === 'delete') {
    q('DELETE FROM clients WHERE id = ?', [$id]);
    flash('good', 'Client deleted. Their messages and meetings stay, unlinked.');
    redirect('/clients');
  }
  back('bad', 'Unknown action.');
}

$c = row('SELECT * FROM clients WHERE id = ?', [$id]);
if (!$c) not_found('client');
$here = "/clients/$id";
$items = [];
foreach (rows('SELECT m.conversation_id, m.channel, m.direction, m.body_text, m.subject, m.sent_at FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.client_id = ? ORDER BY m.sent_at DESC LIMIT 60', [$id]) as $m)
  $items[] = ['at' => $m['sent_at'], 'icon' => channel_icon($m['channel']), 'title' => ($m['direction'] === 'in' ? 'Message from them' : 'You replied') . ' · ' . CHANNELS[$m['channel']]['label'], 'text' => clip($m['body_text'] ?: $m['subject'], 280), 'href' => '/inbox?c=' . $m['conversation_id']];
foreach (rows('SELECT id, ref, form, service, plan, received_at FROM website_inquiries WHERE client_id = ? ORDER BY received_at DESC LIMIT 50', [$id]) as $i)
  $items[] = ['at' => $i['received_at'], 'icon' => 'form', 'title' => (FORMS[$i['form']] ?? 'Website form') . ' · ' . $i['ref'], 'text' => implode(' · ', array_filter([$i['service'], $i['plan']])), 'href' => '/inquiries?id=' . $i['id']];
foreach (rows('SELECT id, starts_at, status, platform, created_at FROM meetings WHERE client_id = ? ORDER BY starts_at IS NULL, starts_at DESC LIMIT 50', [$id]) as $m)
  $items[] = ['at' => $m['starts_at'] ?: $m['created_at'], 'icon' => 'calendar', 'title' => 'Meeting · ' . MEETING_STATUS[$m['status']], 'text' => ($m['starts_at'] ? date_time($m['starts_at']) : 'Time to be agreed') . ' · ' . (PLATFORMS[$m['platform']] ?? ''), 'href' => '/meetings/' . $m['id']];
foreach (rows('SELECT id, body, author_email, created_at FROM client_notes WHERE client_id = ? ORDER BY created_at DESC LIMIT 100', [$id]) as $n)
  $items[] = ['at' => $n['created_at'], 'icon' => 'note', 'title' => 'Note' . ($n['author_email'] ? ' · ' . $n['author_email'] : ''), 'text' => $n['body'], 'note' => $n['id']];
usort($items, fn($a, $b) => utc_ts($b['at']) <=> utc_ts($a['at']));

ob_start(); ?>
<main class="page">
  <a href="/clients" class="btn btn--ghost btn--sm" style="margin-bottom:12px"><?= icon('back') ?>Clients</a>
  <header class="row" style="margin-bottom:18px;flex-wrap:wrap">
    <span class="avatar avatar--lg"><?= e(initials($c['name'])) ?></span>
    <div class="grow"><h2 style="font-size:22px"><?= e($c['name']) ?></h2><p class="mute"><?= e(implode(' · ', array_filter([$c['company'], $c['email'], $c['phone']])) ?: 'No contact details yet') ?></p></div>
    <?= status_form($here, 'status', $id, $c['status'], CLIENT_STATUS, 'Client status') ?>
    <a href="/meetings/new?client=<?= e($id) ?>" class="btn btn--sm"><?= icon('calendar') ?>Plan a meeting</a>
    <?php if ($c['email']): ?><a href="mailto:<?= e($c['email']) ?>" class="btn btn--sm"><?= icon('mail') ?>Email</a><?php endif; ?>
  </header>
  <div class="split" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)">
    <section class="panel">
      <div class="panel__head"><h2>Communication history</h2><span class="mute" style="font-size:13px"><?= count($items) ?> <?= plural(count($items), 'item') ?></span></div>
      <div class="panel__body">
        <form method="post" action="<?= e($here) ?>" class="stack" style="gap:8px">
          <?= csrf_field() ?><?= hidden('do', 'note') ?><?= back_field($here) ?>
          <textarea class="textarea" name="body" placeholder="Add a note: a call summary, a decision, a reminder" style="min-height:76px" aria-label="New note"></textarea>
          <div><?= submit_btn('Add note', 'Adding…', 'btn btn--sm', 'note') ?></div>
        </form>
        <hr class="divider">
        <?php if ($items): ?>
          <div class="timeline-list">
            <?php foreach ($items as $it): ?>
              <div class="tli">
                <span class="tli__icon"><?= icon($it['icon']) ?></span>
                <div class="tli__body">
                  <div class="tli__top">
                    <?php if (!empty($it['href'])): ?><a class="rowlink" href="<?= e($it['href']) ?>"><?= e($it['title']) ?></a><?php else: ?><b style="font-weight:600"><?= e($it['title']) ?></b><?php endif; ?>
                    <time datetime="<?= e(iso($it['at'])) ?>"><?= e(date_time($it['at'])) ?></time>
                    <?php if (!empty($it['note'])): ?><form method="post" action="<?= e($here) ?>" data-confirm="Delete this note?"><?= csrf_field() ?><?= hidden('do', 'delete_note') ?><?= hidden('note', $it['note']) ?><?= back_field($here) ?><button type="submit" class="btn btn--ghost btn--sm" aria-label="Delete note"><?= icon('trash', 14) ?></button></form><?php endif; ?>
                  </div>
                  <?php if ($it['text']): ?><p><?= e($it['text']) ?></p><?php endif; ?>
                </div>
              </div>
            <?php endforeach; ?>
          </div>
        <?php else: ?>
          <div class="empty" style="padding:8px 0"><b>Nothing yet</b>Messages, inquiries, meetings and notes for this client will appear here.</div>
        <?php endif; ?>
      </div>
    </section>
    <section class="panel">
      <div class="panel__head"><h2>Details</h2><div class="grow"></div>
        <form method="post" action="<?= e($here) ?>" data-confirm="Delete this client? Their messages and meetings stay, unlinked."><?= csrf_field() ?><?= hidden('do', 'delete') ?><?= submit_btn('Delete client', 'Deleting…', 'btn btn--ghost btn--danger btn--sm', 'trash') ?></form>
      </div>
      <div class="panel__body"><?= client_form($c) ?></div>
    </section>
  </div>
</main>
<?php render($c['name'], (string) ob_get_clean(), $user);
