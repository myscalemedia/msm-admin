<?php
// Notifications: every alert (new email, DM, website inquiry, meeting request). POST marks one or all as read.
declare(strict_types=1);

$user = require_admin();
if (is_post()) {
  check_csrf();
  if (p('do') === 'read' && is_uuid(p('id'))) { q('UPDATE activity SET read_at = UTC_TIMESTAMP() WHERE id = ? AND read_at IS NULL', [p('id')]); back('good', 'Marked as read.'); }
  if (p('do') === 'read_all') { $n = q('UPDATE activity SET read_at = UTC_TIMESTAMP() WHERE alert = 1 AND read_at IS NULL')->rowCount(); back('good', $n ? 'All notifications marked as read.' : 'Nothing unread.'); }
  back('bad', 'Unknown action.');
}
$unreadOnly = g('filter') === 'unread';
$list = rows('SELECT id, kind, title, body, link, read_at, created_at FROM activity WHERE alert = 1' . ($unreadOnly ? ' AND read_at IS NULL' : '') . ' ORDER BY seq DESC LIMIT 300');
$here = $unreadOnly ? '/notifications?filter=unread' : '/notifications';
ob_start(); ?>
<main class="page" style="max-width:900px">
  <div class="toolbar">
    <nav class="tabs"><a class="tab" href="/notifications"<?= cur(!$unreadOnly) ?>>All</a><a class="tab" href="/notifications?filter=unread"<?= cur($unreadOnly) ?>>Unread</a></nav>
    <div class="grow"></div>
    <form method="post" action="/notifications"><?= csrf_field() ?><?= hidden('do', 'read_all') ?><?= back_field($here) ?><?= submit_btn('Mark all read', 'Working…', 'btn btn--sm', 'check') ?></form>
  </div>
  <section class="panel">
    <?php if ($list): ?>
      <div class="note-list--page"><?php foreach ($list as $n) echo note_html($n, true, ' note--page'); ?></div>
    <?php else: ?>
      <div class="empty"><b><?= $unreadOnly ? 'No unread notifications' : 'No notifications yet' ?></b>New emails, direct messages, website inquiries and meeting requests are listed here.</div>
    <?php endif; ?>
  </section>
</main>
<?php render('Notifications', (string) ob_get_clean(), $user);
