<?php
// Unified inbox: /inbox (every channel), /inbox/email, /inbox/instagram, /inbox/facebook, /inbox/website.
// ?c=<id> opens a conversation; ?filter=unread|archived; ?q= searches names, addresses, subjects and previews.
declare(strict_types=1);

$user = require_admin();
const MAX_FILES_BYTES = 3670016; // 3.5 MB

function inbox_friendly(Throwable $e, string $channel): string {
  if ($e instanceof NotConnected) return in_array($channel, ['instagram', 'facebook'], true) ? 'Connect Instagram and Facebook on the Integrations page first.' : ($channel === 'gmail' ? 'Connect Gmail on the Integrations page first.' : $e->getMessage());
  $m = $e->getMessage();
  if (in_array($channel, ['instagram', 'facebook'], true)) {
    if ($e instanceof ApiError && ($e->errCode === '10' || preg_match('/outside of allowed window|24 hour/i', $m))) return "Meta only allows a reply within 24 hours of the customer's last message. Reply in the Instagram or Facebook app instead.";
    if ($e instanceof ApiError && ($e->errCode === '200' || preg_match('/permission/i', $m))) return "Meta refused: $m. The app may still need Advanced Access for messaging (see Integrations).";
  }
  return $m ?: 'Something went wrong.';
}
function set_conversation_read(array $conv, bool $read, bool $remoteNow = true): ?string {
  $warning = null;
  if ($read) q("UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND direction = 'in' AND is_read = 0", [$conv['id']]);
  else {
    $last = val("SELECT id FROM messages WHERE conversation_id = ? AND direction = 'in' ORDER BY sent_at DESC LIMIT 1", [$conv['id']]);
    if ($last) q('UPDATE messages SET is_read = 0 WHERE id = ?', [$last]);
  }
  refresh_conversation($conv['id']);
  if ($conv['channel'] === 'gmail' && gmail_account()) {
    $fn = function () use ($conv, $read) { gmail_set_read($conv['external_id'], $read); };
    if ($remoteNow) { try { $fn(); } catch (Throwable $e) { $warning = 'Changed here, but not in Gmail: ' . $e->getMessage(); } }
    else after_response($fn);
  }
  return $warning;
}

// ---------------------------------------------------------------- actions
if (is_post()) {
  check_csrf();
  $do = p('do', 20);
  if ($do === 'sync') {
    $done = []; $problems = [];
    if (gmail_account()) { try { $r = sync_gmail(); $done[] = "Gmail: {$r['added']} new"; } catch (Throwable $e) { $problems[] = 'Gmail: ' . $e->getMessage(); } }
    if (is_connected('meta')) { try { $r = sync_meta(true); $done[] = "Instagram/Facebook: {$r['stored']} new"; } catch (Throwable $e) { $problems[] = 'Meta: ' . $e->getMessage(); } }
    if (!$done && !$problems) back('warn', 'No channel is connected yet. Connect Gmail, Instagram or Facebook on the Integrations page.');
    back($problems ? 'warn' : 'good', implode(' · ', array_merge($done, $problems)));
  }
  $id = p('id', 36);
  $conv = is_uuid($id) ? row('SELECT * FROM conversations WHERE id = ?', [$id]) : null;
  if (!$conv) back('bad', 'That conversation no longer exists.');

  if ($do === 'reply') {
    $text = trim((string) ($_POST['text'] ?? ''));
    $text = mb_substr($text, 0, 20000);
    $files = [];
    if (!empty($_FILES['files']['name']) && is_array($_FILES['files']['name'])) {
      foreach ($_FILES['files']['name'] as $i => $n) {
        if (($_FILES['files']['error'][$i] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_NO_FILE) continue;
        if ($_FILES['files']['error'][$i] !== UPLOAD_ERR_OK) back('bad', 'A file could not be uploaded. Try a smaller one.');
        $files[] = ['name' => mb_substr((string) $n, 0, 150) ?: 'file', 'type' => (string) ($_FILES['files']['type'][$i] ?: 'application/octet-stream'), 'data' => (string) file_get_contents($_FILES['files']['tmp_name'][$i])];
      }
    }
    if ($text === '' && !$files) back('bad', 'Write a reply first.');
    if (array_sum(array_map(fn($f) => strlen($f['data']), $files)) > MAX_FILES_BYTES) back('bad', 'Attachments can be 3.5 MB in total. Send bigger files as a link.');
    $now = now_utc();
    try {
      if ($conv['channel'] === 'gmail') {
        $last = row('SELECT subject, meta FROM messages WHERE conversation_id = ? ORDER BY sent_at DESC LIMIT 1', [$id]);
        $meta = jdecode($last['meta'] ?? null);
        $subject = preg_match('/^re:/i', (string) $conv['subject']) ? $conv['subject'] : trim('Re: ' . ($conv['subject'] ?? ''));
        $me = gmail_account();
        if (!$me) throw new NotConnected('gmail');
        $r = gmail_send(['to' => $conv['contact_address'], 'subject' => $subject, 'text' => $text, 'threadId' => $conv['external_id'], 'inReplyTo' => $meta['message_id'] ?? null, 'references' => $meta['references'] ?? null, 'attachments' => $files]);
        upsert_messages($conv, 'gmail', [['external_id' => $r['id'], 'direction' => 'out', 'from_name' => 'You', 'from_address' => $me, 'to_address' => $conv['contact_address'], 'subject' => $subject, 'body_text' => $text, 'attachments' => array_map(fn($a) => ['filename' => $a['name'], 'size' => strlen($a['data'])], $files), 'sent_at' => $now]]);
      } elseif ($conv['channel'] === 'instagram' || $conv['channel'] === 'facebook') {
        if ($files) back('bad', "Attachments can't be sent here for Instagram or Facebook yet. Send the text, or share a link.");
        $r = send_meta_message($conv['external_id'], $text);
        upsert_messages($conv, $conv['channel'], [['external_id' => $r['mid'] ?: 'out:' . uuid(), 'direction' => 'out', 'from_name' => 'You', 'body_text' => $text, 'sent_at' => $now]]);
      } else {
        // website inquiry: answer by email
        $inq = row('SELECT id, ref, status FROM website_inquiries WHERE conversation_id = ?', [$id]);
        $subject = 'Re: your enquiry' . ($inq ? ' ' . $inq['ref'] : '') . ' · My Scale Media';
        $r = send_email(['to' => $conv['contact_address'], 'subject' => $subject, 'text' => $text, 'attachments' => $files]);
        upsert_messages($conv, 'website', [['external_id' => 'out:' . ($r['id'] && $r['id'] !== 'smtp' && $r['id'] !== 'mail' ? $r['id'] : uuid()), 'direction' => 'out', 'from_name' => 'You', 'to_address' => $conv['contact_address'], 'subject' => $subject, 'body_text' => $text, 'sent_at' => $now, 'meta' => ['via' => $r['via']]]]);
        if ($inq && in_array($inq['status'], ['new', 'in_progress'], true)) q("UPDATE website_inquiries SET status = 'replied' WHERE id = ?", [$inq['id']]);
      }
    } catch (Throwable $e) {
      log_error('reply', $conv['channel'] . ': ' . $e->getMessage());
      back('bad', inbox_friendly($e, $conv['channel']));
    }
    q("UPDATE messages SET is_read = 1 WHERE conversation_id = ? AND direction = 'in' AND is_read = 0", [$id]);
    refresh_conversation($id);
    if ($conv['client_id']) q('UPDATE clients SET last_contact_at = ? WHERE id = ?', [$now, $conv['client_id']]);
    back('good', 'Sent.');
  }
  if ($do === 'read' || $do === 'unread') {
    $w = set_conversation_read($conv, $do === 'read');
    back($w ? 'warn' : 'good', $w ?: ($do === 'read' ? 'Marked as read.' : 'Marked as unread.'));
  }
  if ($do === 'archive' || $do === 'unarchive') {
    q('UPDATE conversations SET archived = ? WHERE id = ?', [(int) ($do === 'archive'), $id]);
    back('good', $do === 'archive' ? 'Archived.' : 'Back in the inbox.');
  }
  if ($do === 'add_client') {
    if ($conv['client_id']) redirect('/clients/' . $conv['client_id']);
    $email = in_array($conv['channel'], ['gmail', 'website'], true) && valid_email((string) $conv['contact_address']) ? mb_strtolower($conv['contact_address']) : null;
    $clientId = $email ? find_client($email) : null;
    if (!$clientId) {
      $clientId = uuid();
      $ig = $conv['channel'] === 'instagram' && str_starts_with((string) $conv['contact_address'], '@') ? $conv['contact_address'] : null;
      try {
        insert('clients', ['id' => $clientId, 'name' => $conv['contact_name'] ?: ($conv['contact_address'] ?: 'New client'), 'source' => $conv['channel'], 'status' => 'lead', 'last_contact_at' => $conv['last_message_at'],
          'email' => $email, 'instagram' => $ig, 'instagram_id' => $conv['channel'] === 'instagram' ? $conv['external_id'] : null, 'facebook_id' => $conv['channel'] === 'facebook' ? $conv['external_id'] : null]);
      } catch (PDOException $e) {
        $clientId = $conv['channel'] === 'instagram' ? find_client(null, $conv['external_id']) : ($conv['channel'] === 'facebook' ? find_client(null, null, $conv['external_id']) : null);
        if (!$clientId) back('bad', 'Could not add the client: ' . $e->getMessage());
      }
    }
    q('UPDATE conversations SET client_id = ? WHERE id = ?', [$clientId, $id]);
    if ($conv['channel'] === 'website') q('UPDATE website_inquiries SET client_id = ? WHERE conversation_id = ?', [$clientId, $id]);
    flash('good', 'Added to clients.');
    redirect("/clients/$clientId");
  }
  back('bad', 'Unknown action.');
}

// ---------------------------------------------------------------- page
$channel = $P['channel'] ? channel_from_path($P['channel']) : null;
$base = $channel ? '/inbox/' . CHANNELS[$channel]['path'] : '/inbox';
$filter = in_array(g('filter'), ['unread', 'archived'], true) ? g('filter') : '';
$qs = trim(preg_replace('/[%_\\\\]/', ' ', g('q', 80)) ?? '');

$where = ['archived = ?']; $args = [(int) ($filter === 'archived')];
if ($channel) { $where[] = 'channel = ?'; $args[] = $channel; }
if ($filter === 'unread') $where[] = 'unread_count > 0';
if ($qs !== '') { $where[] = '(contact_name LIKE ? OR contact_address LIKE ? OR subject LIKE ? OR preview LIKE ?)'; array_push($args, "%$qs%", "%$qs%", "%$qs%", "%$qs%"); }
$convs = rows('SELECT id, channel, subject, contact_name, contact_address, last_message_at, preview, unread_count, archived FROM conversations WHERE ' . implode(' AND ', $where) . ' ORDER BY last_message_at IS NULL, last_message_at DESC LIMIT 150', $args);

$openId = is_uuid(g('c', 36)) ? g('c', 36) : null;
$conv = $openId ? row('SELECT c.*, cl.name AS client_name FROM conversations c LEFT JOIN clients cl ON cl.id = c.client_id WHERE c.id = ?', [$openId]) : null;
$msgs = [];
if ($conv) {
  // Opening a conversation marks it read (Gmail is told after the page is sent).
  if ($conv['unread_count'] > 0 && !isset($_SERVER['HTTP_X_LIVE'])) { set_conversation_read($conv, true, false); $conv['unread_count'] = 0; foreach ($convs as &$c) if ($c['id'] === $conv['id']) $c['unread_count'] = 0; unset($c); }
  $msgs = rows('SELECT * FROM messages WHERE conversation_id = ? ORDER BY sent_at, created_at LIMIT 300', [$conv['id']]);
}
$lastIn = null;
foreach (array_reverse($msgs) as $m) if ($m['direction'] === 'in') { $lastIn = $m; break; }
$metaLate = $conv && in_array($conv['channel'], ['instagram', 'facebook'], true) && $lastIn && time() - utc_ts($lastIn['sent_at']) > 86400;
$isMail = fn($ch) => $ch === 'gmail' || $ch === 'website';
$external = null;
if ($conv) $external = ['gmail' => ['https://mail.google.com/mail/u/0/#all/' . rawurlencode($conv['external_id']), 'Open in Gmail'], 'instagram' => ['https://www.instagram.com/direct/inbox/', 'Instagram'], 'facebook' => ['https://business.facebook.com/latest/inbox/all', 'Meta inbox']][$conv['channel']] ?? null;
$here = href($base, ['filter' => $filter, 'q' => $qs, 'c' => $openId]);

ob_start(); ?>
<main class="page page--flush">
  <div class="inbox" data-open="<?= $conv ? 1 : 0 ?>">
    <section class="inbox__list" aria-label="Conversations">
      <div class="inbox__tools">
        <form class="search" action="<?= e($base) ?>" role="search">
          <?= icon('search') ?>
          <?php if ($filter): ?><?= hidden('filter', $filter) ?><?php endif; ?>
          <input class="input" type="search" name="q" value="<?= e($qs) ?>" placeholder="Search names, emails, subjects" aria-label="Search conversations">
        </form>
        <div class="row" style="justify-content:space-between">
          <nav class="tabs" aria-label="Filter">
            <?php foreach (['' => 'All', 'unread' => 'Unread', 'archived' => 'Archived'] as $k => $label): ?>
              <a class="tab" href="<?= e(href($base, ['filter' => $k, 'q' => $qs])) ?>"<?= cur($filter === $k) ?>><?= e($label) ?></a>
            <?php endforeach; ?>
          </nav>
          <form method="post" action="/inbox"><?= csrf_field() ?><?= hidden('do', 'sync') ?><?= back_field($here) ?><?= submit_btn('Sync now', 'Syncing…', 'btn btn--sm', 'refresh') ?></form>
        </div>
        <?php if (!$channel): ?>
          <nav class="row" style="gap:6px;flex-wrap:wrap" aria-label="Channels">
            <?php foreach (CHANNELS as $k => $c): ?><a href="<?= e(href('/inbox/' . $c['path'], ['filter' => $filter])) ?>" class="btn btn--ghost btn--sm"><?= icon(channel_icon($k)) ?><?= e($c['label']) ?></a><?php endforeach; ?>
          </nav>
        <?php endif; ?>
      </div>
      <div class="inbox__scroll">
        <?php foreach ($convs as $c): $who = $c['contact_name'] ?: ($isMail($c['channel']) ? $c['contact_address'] : null) ?: 'Unknown sender'; ?>
          <a href="<?= e(href($base, ['filter' => $filter, 'q' => $qs, 'c' => $c['id']])) ?>" class="convo<?= $c['unread_count'] ? ' is-unread' : '' ?>"<?= $c['id'] === $openId ? ' aria-current="true"' : '' ?>>
            <span class="avatar"><?= e(initials($c['contact_name'] ?: $c['contact_address'])) ?><span class="avatar__ch"><?= icon(channel_icon($c['channel'])) ?></span></span>
            <span class="grow" style="min-width:0">
              <span class="convo__top"><span class="convo__name"><?= e($who) ?></span><time datetime="<?= e(iso($c['last_message_at'])) ?>"><?= e(ago($c['last_message_at'])) ?></time></span>
              <?php if ($c['subject'] && $isMail($c['channel'])): ?><span class="convo__subj" style="display:block"><?= e($c['subject']) ?></span><?php endif; ?>
              <span class="convo__prev" style="display:block"><?= e($c['preview'] ?: ' ') ?></span>
            </span>
            <?php if ($c['unread_count']): ?><span class="sr-only"><?= (int) $c['unread_count'] ?> unread</span><?php endif; ?>
          </a>
        <?php endforeach; ?>
        <?php if (!$convs): ?>
          <div class="empty">
            <b><?= $qs !== '' ? 'No conversations match' : ($filter === 'unread' ? 'All caught up' : 'No conversations yet') ?></b>
            <?php if ($qs !== ''): ?>Try another name or email.<?php elseif (!$filter): ?>Messages appear here once a channel is connected. <a href="/integrations" class="link">Connect channels</a><?php endif; ?>
          </div>
        <?php endif; ?>
      </div>
    </section>

    <section class="thread" aria-label="Conversation">
      <?php if ($conv): ?>
        <header class="thread__head">
          <a href="<?= e(href($base, ['filter' => $filter, 'q' => $qs])) ?>" class="icon-btn thread__back" aria-label="Back to the list"><?= icon('back') ?></a>
          <span class="avatar"><?= e(initials($conv['contact_name'] ?: $conv['contact_address'])) ?><span class="avatar__ch"><?= icon(channel_icon($conv['channel'])) ?></span></span>
          <div class="grow" style="min-width:0">
            <h2 class="truncate"><?= e($conv['contact_name'] ?: $conv['contact_address']) ?></h2>
            <p class="mute truncate" style="font-size:13px"><?= e(CHANNELS[$conv['channel']]['label']) ?><?= $conv['contact_address'] && $conv['contact_address'] !== $conv['contact_name'] && $isMail($conv['channel']) ? ' · ' . e($conv['contact_address']) : '' ?><?= $conv['client_name'] ? ' · Client: ' . e($conv['client_name']) : '' ?></p>
          </div>
          <div class="thread__actions">
            <?php $act = fn($do, $label, $ic) => '<form method="post" action="/inbox">' . csrf_field() . hidden('do', $do) . hidden('id', $conv['id']) . back_field($here) . '<button type="submit" class="btn btn--ghost btn--sm">' . icon($ic) . e($label) . '</button></form>'; ?>
            <?= $conv['unread_count'] > 0 ? $act('read', 'Mark read', 'mailOpen') : $act('unread', 'Mark unread', 'mail') ?>
            <?= $conv['archived'] ? $act('unarchive', 'Unarchive', 'archive') : $act('archive', 'Archive', 'archive') ?>
            <?php if ($conv['client_id']): ?><a class="btn btn--ghost btn--sm" href="/clients/<?= e($conv['client_id']) ?>"><?= icon('user') ?>Client</a><?php else: ?><?= $act('add_client', 'Add to clients', 'plus') ?><?php endif; ?>
            <?php if ($external): ?><a class="btn btn--ghost btn--sm" href="<?= e($external[0]) ?>" target="_blank" rel="noreferrer"><?= icon('external') ?><?= e($external[1]) ?></a><?php endif; ?>
          </div>
        </header>
        <div class="thread__body">
          <?php if ($conv['subject'] && $isMail($conv['channel'])): ?><h3 style="font-size:18px"><?= e($conv['subject']) ?></h3><?php endif; ?>
          <?php foreach ($msgs as $m): $atts = jdecode($m['attachments']); ?>
            <article class="msg<?= $m['direction'] === 'out' ? ' msg--out' : '' ?>">
              <div class="msg__meta">
                <b><?= e($m['direction'] === 'out' ? 'You' : ($m['from_name'] ?: ($conv['contact_name'] ?: 'Them'))) ?></b>
                <?php if ($m['direction'] === 'in' && $m['from_address'] && $m['channel'] === 'gmail'): ?><span class="mute"><?= e($m['from_address']) ?></span><?php endif; ?>
                <time datetime="<?= e(iso($m['sent_at'])) ?>" title="<?= e(iso($m['sent_at'])) ?>"><?= e(date_time($m['sent_at'])) ?></time>
              </div>
              <div class="msg__text"><?= e($m['body_text'] ?: ($atts ? '' : '(empty message)')) ?></div>
              <?php if ($m['body_html']): ?>
                <div style="margin-top:10px" data-html="<?= e($m['body_html']) ?>"><button type="button" class="btn btn--ghost btn--sm" data-html-toggle aria-expanded="false">Show original formatting</button></div>
              <?php endif; ?>
              <?php if ($atts): ?>
                <div class="msg__files">
                  <?php foreach ($atts as $a): $name = (string) ($a['filename'] ?? 'attachment'); ?>
                    <?php if ($m['channel'] === 'gmail' && !empty($a['id']) && !empty($a['message_id'])): ?>
                      <a class="file" href="<?= e(href('/api/gmail/attachment', ['m' => $a['message_id'], 'a' => $a['id'], 'n' => $name])) ?>"><?= icon('download') ?><?= e(clip($name, 40)) ?></a>
                    <?php elseif (!empty($a['url']) && preg_match('#^https://#', (string) $a['url'])): ?>
                      <a class="file" href="<?= e($a['url']) ?>" target="_blank" rel="noreferrer"><?= icon('external') ?><?= e(clip($name, 40)) ?></a>
                    <?php else: ?><span class="file"><?= icon('clip') ?><?= e(clip($name, 40)) ?></span><?php endif; ?>
                  <?php endforeach; ?>
                </div>
              <?php endif; ?>
            </article>
          <?php endforeach; ?>
        </div>
        <form method="post" action="/inbox" class="reply" enctype="multipart/form-data" data-ajax id="reply">
          <?php if ($metaLate): ?><div class="alert alert--warn" style="margin-bottom:10px"><?= icon('clock') ?><span>Their last message was <?= e(mb_strtolower(ago($lastIn['sent_at']))) ?>. Meta only allows replies within 24 hours, so this may be refused.</span></div><?php endif; ?>
          <div data-form-msg style="margin-bottom:10px" class="form-msg"></div>
          <?= csrf_field() ?><?= hidden('do', 'reply') ?><?= hidden('id', $conv['id']) ?><?= back_field($here) ?>
          <label class="sr-only" for="reply-text">Your reply</label>
          <textarea id="reply-text" name="text" class="textarea" data-send placeholder="<?= e($conv['channel'] === 'website' ? 'Email ' . $conv['contact_address'] . '…' : 'Reply to ' . ($conv['contact_name'] ?: $conv['contact_address']) . '…') ?>"></textarea>
          <div class="reply__bar">
            <?php if ($isMail($conv['channel'])): ?><label class="row" style="gap:6px" title="Attach files (3.5 MB in total)"><?= icon('clip', 17) ?><span class="sr-only">Attach files</span><input type="file" name="files[]" multiple data-max="<?= MAX_FILES_BYTES ?>"></label><?php endif; ?>
            <span class="mute reply__hint"><?= e($isMail($conv['channel']) ? 'Sends from ' . email_way() . '. Ctrl or Cmd + Enter sends.' : 'Sends as your ' . ($conv['channel'] === 'instagram' ? 'Instagram account' : 'Facebook Page') . '.') ?></span>
            <?= submit_btn('Send', 'Sending…', 'btn btn--primary', 'send') ?>
          </div>
        </form>
      <?php else: ?>
        <div class="thread-empty">
          <?= icon('inbox') ?>
          <b style="color:var(--ink);font-family:var(--display)">Pick a conversation</b>
          <span>Replies go out on the same channel the message came from.</span>
        </div>
      <?php endif; ?>
    </section>
  </div>
</main>
<?php render($channel ? CHANNELS[$channel]['label'] : 'Inbox', (string) ob_get_clean(), $user);
