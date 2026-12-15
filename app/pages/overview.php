<?php
// Overview: today's meetings as an edit timeline, the six numbers that need attention, incoming messages per day,
// and the latest activity. Every number is counted from the database.
declare(strict_types=1);

$user = require_admin();
$now = time();
$dayStart = local_day_start($now);
$dayEnd = $dayStart + 86400;
$stats = [
  ['Total messages', (int) val('SELECT COUNT(*) FROM messages'), '/inbox', false],
  ['New inquiries', $ni = (int) val("SELECT COUNT(*) FROM website_inquiries WHERE status = 'new'"), '/inquiries?status=new', $ni > 0],
  ['Unread emails', $ue = (int) val("SELECT COUNT(*) FROM messages WHERE channel = 'gmail' AND direction = 'in' AND is_read = 0"), '/inbox/email?filter=unread', $ue > 0],
  ['Meeting requests', $pm = (int) val("SELECT COUNT(*) FROM meetings WHERE status = 'pending'"), '/meetings?tab=requests', $pm > 0],
  ['Upcoming meetings', (int) val("SELECT COUNT(*) FROM meetings WHERE status = 'confirmed' AND starts_at >= ?", [utc_str($now)]), '/meetings', false],
  ['Clients', (int) val('SELECT COUNT(*) FROM clients'), '/clients', false],
];
$today = rows("SELECT id, title, attendee_name, starts_at, duration_min, platform, status FROM meetings WHERE starts_at >= ? AND starts_at < ? AND status <> 'cancelled' ORDER BY starts_at", [utc_str($dayStart), utc_str($dayEnd)]);
$next = row("SELECT id, title, attendee_name, starts_at FROM meetings WHERE starts_at >= ? AND status IN ('confirmed', 'pending') ORDER BY starts_at LIMIT 1", [utc_str($dayEnd)]);
$activity = rows('SELECT id, kind, title, body, link, created_at FROM activity ORDER BY seq DESC LIMIT 12');
$perDay = messages_per_day(30);
$total30 = array_sum(array_column($perDay['series'], 'value'));

// the timeline: 09:00 to 22:00, stretched to fit any meeting outside it
$hour = fn($t) => (utc_ts($t) - $dayStart) / 3600;
$from = 9; $to = 22;
foreach ($today as $m) { $from = min($from, (int) floor($hour($m['starts_at']))); $to = max($to, (int) ceil($hour($m['starts_at']) + $m['duration_min'] / 60)); }
$from = max(0, $from); $to = min(24, $to);
$span = $to - $from;
$pos = fn($h) => round(($h - $from) / $span * 100, 3) . '%';
$nowH = ($now - $dayStart) / 3600;

ob_start(); ?>
<main class="page stack" style="gap:18px">
  <section class="ledger" aria-label="At a glance">
    <?php foreach ($stats as [$label, $n, $link, $hot]): ?>
      <a href="<?= e($link) ?>"<?= $hot ? ' class="is-hot"' : '' ?>><b><?= num($n) ?></b><span><?= $hot ? '<i class="dot" aria-hidden="true"></i>' : '' ?><?= e($label) ?></span></a>
    <?php endforeach; ?>
  </section>

  <section class="panel timeline" aria-labelledby="today-h">
    <div class="timeline__head">
      <h2 id="today-h">Today</h2>
      <span class="mute" style="font-size:13px"><?= e(local('l j F', $now)) ?> · times in <?= e(zone_label()) ?> time</span>
      <div class="grow"></div>
      <a href="/meetings/new" class="btn btn--sm"><?= icon('plus') ?>New meeting</a>
    </div>
    <div class="tl-wrap"><div class="tl" role="group" aria-label="Today's meetings">
      <div class="tl__ruler">
        <?php for ($h = $from; $h < $to; $h++): ?>
          <div><div class="tl__tick" style="left:<?= $pos($h) ?>"><span><?= sprintf('%02d', $h) ?>:00</span></div><div class="tl__half" style="left:<?= $pos($h + 0.5) ?>"></div></div>
        <?php endfor; ?>
      </div>
      <?php foreach ($today as $m): $s = $hour($m['starts_at']); $w = max($m['duration_min'] / 60, 0.25); ?>
        <a href="/meetings/<?= e($m['id']) ?>" class="tl__clip tl__clip--<?= e($m['status']) ?>" style="left:<?= $pos($s) ?>;width:calc(<?= round($w / $span * 100, 3) ?>% - 3px)" title="<?= e(time_only($m['starts_at']) . ' ' . $m['title'] . ' (' . PLATFORMS[$m['platform']] . ', ' . $m['status'] . ')') ?>">
          <b><?= e($m['attendee_name'] ?: $m['title']) ?></b>
          <span><?= e(time_only($m['starts_at'])) ?> · <?= e(PLATFORMS[$m['platform']] ?? '') ?><?= $m['status'] === 'pending' ? ' · request' : '' ?></span>
        </a>
      <?php endforeach; ?>
      <?php if ($nowH >= $from && $nowH <= $to): ?><div class="tl__head" style="left:<?= $pos($nowH) ?>" aria-label="Now, <?= e(time_only($now)) ?>"></div><?php endif; ?>
      <?php if (!$today): ?>
        <p class="tl__empty">No meetings today.<?php if ($next): ?> Next: <a class="link" href="/meetings/<?= e($next['id']) ?>"><?= e(($next['attendee_name'] ?: $next['title']) . ', ' . date_time($next['starts_at'])) ?></a><?php else: ?> Nothing booked ahead either.<?php endif; ?></p>
      <?php endif; ?>
    </div></div>
  </section>

  <div class="grid-2">
    <section class="panel">
      <div class="panel__head"><div><h2>Incoming messages, last 30 days</h2><p><?= num($total30) ?> across email, Instagram, Facebook and the website</p></div></div>
      <div class="panel__body"><?= column_chart($perDay['series'], 'Incoming messages per day, last 30 days', 'messages') ?></div>
      <div class="panel__body" style="padding-top:0">
        <hr class="divider" style="margin-top:0">
        <h3 class="section-title" style="font-size:14px">By channel, last 30 days</h3>
        <?= bar_list(array_map(fn($k) => ['label' => CHANNELS[$k]['label'], 'value' => $perDay['byChannel'][$k] ?? 0], array_keys(CHANNELS)), 'No messages in the last 30 days yet. Connect your channels on the Integrations page.') ?>
      </div>
    </section>
    <section class="panel">
      <div class="panel__head"><h2>Recent activity</h2><div class="grow"></div><a href="/notifications" class="btn btn--ghost btn--sm">All</a></div>
      <div class="panel__body">
        <?php if ($activity): ?>
          <div class="list">
            <?php foreach ($activity as $a): ?>
              <a href="<?= e($a['link'] ?: '/notifications') ?>" class="list__item">
                <span class="note__icon"><?= icon(activity_icon($a['kind'])) ?></span>
                <span class="grow" style="min-width:0"><b style="font-weight:600;font-size:14px"><?= e($a['title']) ?></b><?php if ($a['body']): ?><p class="mute truncate" style="font-size:13px"><?= e($a['body']) ?></p><?php endif; ?></span>
                <time datetime="<?= e(iso($a['created_at'])) ?>"><?= e(ago($a['created_at'])) ?></time>
              </a>
            <?php endforeach; ?>
          </div>
        <?php else: ?>
          <div class="empty"><b>Nothing has happened yet</b>New emails, direct messages, website inquiries and meeting requests will appear here as they arrive.</div>
        <?php endif; ?>
      </div>
    </section>
  </div>
</main>
<?php render('Overview', (string) ob_get_clean(), $user);
