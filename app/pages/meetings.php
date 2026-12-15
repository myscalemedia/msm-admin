<?php
// Meetings & Calendar. List (requests, upcoming, past, cancelled) or a month calendar (?view=calendar&m=2026-12).
declare(strict_types=1);

$user = require_admin();
const MEETING_TABS = ['upcoming' => 'Upcoming', 'requests' => 'Requests', 'past' => 'Past', 'cancelled' => 'Cancelled'];
$view = g('view') === 'calendar' ? 'calendar' : 'list';
$tab = isset(MEETING_TABS[g('tab')]) ? g('tab') : 'upcoming';
$cols = 'id, title, attendee_name, attendee_email, starts_at, duration_min, platform, status, join_url';
$list = []; $month = '';
if ($view === 'calendar') {
  $month = preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', g('m')) ? g('m') : local('Y-m', time());
  $first = new DateTimeImmutable("$month-01 00:00:00", tz());
  $from = $first->modify('-7 days')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
  $to = $first->modify('+1 month +7 days')->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
  $list = rows("SELECT $cols FROM meetings WHERE starts_at >= ? AND starts_at < ? ORDER BY starts_at", [$from, $to]);
} else {
  $now = now_utc();
  $list = match ($tab) {
    'requests' => rows("SELECT $cols FROM meetings WHERE status = 'pending' ORDER BY starts_at IS NULL, starts_at LIMIT 300"),
    'upcoming' => rows("SELECT $cols FROM meetings WHERE status = 'confirmed' AND starts_at >= ? ORDER BY starts_at LIMIT 300", [$now]),
    'past' => rows("SELECT $cols FROM meetings WHERE status = 'completed' OR (status = 'confirmed' AND starts_at < ?) ORDER BY starts_at DESC LIMIT 300", [$now]),
    default => rows("SELECT $cols FROM meetings WHERE status = 'cancelled' ORDER BY starts_at DESC LIMIT 300"),
  };
}
$pending = (int) val("SELECT COUNT(*) FROM meetings WHERE status = 'pending'");

function month_grid(string $month, array $meetings): string {
  [$y, $mo] = array_map('intval', explode('-', $month));
  $first = new DateTimeImmutable(sprintf('%04d-%02d-01', $y, $mo), new DateTimeZone('UTC'));
  $lead = ((int) $first->format('N')) - 1; // weeks start on Monday
  $days = (int) $first->format('t');
  $cells = (int) ceil(($lead + $days) / 7) * 7;
  $today = day_key(time());
  $byDay = [];
  foreach ($meetings as $m) $byDay[day_key($m['starts_at'])][] = $m;
  $h = '<div class="cal" role="grid" aria-label="Month calendar">';
  foreach (['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as $d) $h .= '<div class="cal__dow" role="columnheader">' . $d . '</div>';
  for ($i = 0; $i < $cells; $i++) {
    $d = $first->modify(($i - $lead) . ' days');
    $key = $d->format('Y-m-d');
    $out = (int) $d->format('n') !== $mo;
    $h .= '<div role="gridcell" class="cal__day' . ($out ? ' is-out' : '') . ($key === $today ? ' is-today' : '') . '"><span class="cal__n">' . $d->format('j') . '</span>';
    foreach ($byDay[$key] ?? [] as $m) {
      $who = $m['attendee_name'] ?: $m['title'];
      $h .= '<a href="/meetings/' . e($m['id']) . '" class="cal__ev cal__ev--' . e($m['status']) . '" title="' . e(time_only($m['starts_at']) . ' ' . $who . ' · ' . MEETING_STATUS[$m['status']]) . '">' . e(time_only($m['starts_at']) . ' ' . $who) . '</a>';
    }
    $h .= '</div>';
  }
  return $h . '</div>';
}
$shift = function (int $n) use ($month): string { return (new DateTimeImmutable("$month-01"))->modify("$n month")->format('Y-m'); };

ob_start(); ?>
<main class="page">
  <div class="toolbar">
    <nav class="tabs" aria-label="View">
      <a class="tab" href="/meetings"<?= cur($view === 'list') ?>><?= icon('menu', 15) ?>List</a>
      <a class="tab" href="/meetings?view=calendar"<?= cur($view === 'calendar') ?>><?= icon('calendar', 15) ?>Calendar</a>
    </nav>
    <?php if ($view === 'list'): ?>
      <nav class="tabs" aria-label="Which meetings">
        <?php foreach (MEETING_TABS as $k => $l): ?><a class="tab" href="/meetings?tab=<?= $k ?>"<?= cur($tab === $k) ?>><?= e($l) ?><?php if ($k === 'requests' && $pending): ?><span class="tab__n"><?= $pending ?></span><?php endif; ?></a><?php endforeach; ?>
      </nav>
    <?php else: ?>
      <div class="row">
        <a class="icon-btn" href="/meetings?view=calendar&amp;m=<?= e($shift(-1)) ?>" aria-label="Previous month"><?= icon('chevLeft') ?></a>
        <b style="font-family:var(--display);min-width:140px;text-align:center"><?= e((new DateTimeImmutable("$month-15"))->format('F Y')) ?></b>
        <a class="icon-btn" href="/meetings?view=calendar&amp;m=<?= e($shift(1)) ?>" aria-label="Next month"><?= icon('chevRight') ?></a>
      </div>
    <?php endif; ?>
    <div class="grow"></div>
    <a href="/meetings/new" class="btn btn--primary"><?= icon('plus') ?>New meeting</a>
  </div>
  <?php if ($view === 'calendar'): ?>
    <?= month_grid($month, array_filter($list, fn($m) => $m['starts_at'])) ?>
  <?php else: ?>
    <section class="panel">
      <?php if ($list): ?>
        <div class="table-wrap"><table class="table">
          <thead><tr><th>When</th><th>Who</th><th class="hide-sm">Where</th><th>Status</th><th class="hide-sm"><span class="sr-only">Join</span></th></tr></thead>
          <tbody>
            <?php foreach ($list as $m): ?>
              <tr>
                <td class="nowrap"><a class="rowlink" href="/meetings/<?= e($m['id']) ?>"><?= e($m['starts_at'] ? date_time($m['starts_at']) : 'Time to agree') ?></a><div class="mute" style="font-size:12.5px"><?= (int) $m['duration_min'] ?> min</div></td>
                <td><a href="/meetings/<?= e($m['id']) ?>" style="display:grid"><b style="font-weight:600"><?= e($m['attendee_name'] ?: $m['title']) ?></b><span class="mute" style="font-size:13px"><?= e($m['attendee_email'] ?: $m['title']) ?></span></a></td>
                <td class="hide-sm"><?= e(PLATFORMS[$m['platform']] ?? $m['platform']) ?></td>
                <td><?= pill_for('meeting', $m['status']) ?></td>
                <td class="hide-sm"><?php if ($m['join_url'] && $m['status'] === 'confirmed'): ?><a class="btn btn--sm" href="<?= e($m['join_url']) ?>" target="_blank" rel="noreferrer"><?= icon('video') ?>Join</a><?php endif; ?></td>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table></div>
      <?php else: ?>
        <div class="empty"><b><?= e(['requests' => 'No meeting requests waiting', 'upcoming' => 'No upcoming meetings', 'past' => 'No past meetings', 'cancelled' => 'No cancelled meetings'][$tab]) ?></b><?= e(['requests' => "Bookings from the website's meeting page arrive here as requests.", 'upcoming' => 'Confirm a request, or create a meeting.'][$tab] ?? '') ?></div>
      <?php endif; ?>
    </section>
  <?php endif; ?>
</main>
<?php render('Meetings & Calendar', (string) ob_get_clean(), $user);
