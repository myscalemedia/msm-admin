<?php
// Analytics from the dashboard's own records: what came in, how fast it was answered, where clients come from.
declare(strict_types=1);

$user = require_admin();
$perDay = messages_per_day(30);
$localDate = fn($v) => (new DateTimeImmutable('@' . utc_ts($v)))->setTimezone(tz());
$weekStart = function ($v) use ($localDate): string { $d = $localDate($v); return $d->modify('-' . ((int) $d->format('N') - 1) . ' days')->format('Y-m-d'); };
$short = fn(string $k) => (new DateTimeImmutable($k))->format('j M');

// website inquiries per week, 12 weeks
$weeks = [];
for ($i = 11; $i >= 0; $i--) $weeks[$weekStart(time() - $i * 7 * 86400)] = 0;
$inq = rows('SELECT received_at, form FROM website_inquiries WHERE received_at >= ? LIMIT 10000', [utc_str(time() - 84 * 86400)]);
$inqForms = [];
foreach ($inq as $r) { $k = $weekStart($r['received_at']); if (isset($weeks[$k])) $weeks[$k]++; $inqForms[$r['form']] = ($inqForms[$r['form']] ?? 0) + 1; }
$weekly = []; foreach ($weeks as $k => $v) $weekly[] = ['label' => $short($k), 'title' => 'Week of ' . $short($k), 'value' => $v];
$totalInq = array_sum($weeks);

// first reply time per conversation (last 90 days)
$firstIn = []; $replyH = []; $byCh = [];
foreach (rows('SELECT conversation_id, direction, sent_at, channel FROM messages WHERE sent_at >= ? ORDER BY sent_at LIMIT 30000', [utc_str(time() - 90 * 86400)]) as $m) {
  $c = $m['conversation_id'];
  if ($m['direction'] === 'in' && !isset($firstIn[$c])) $firstIn[$c] = $m['sent_at'];
  elseif ($m['direction'] === 'out' && isset($firstIn[$c]) && $firstIn[$c] !== 'done') {
    $h = (utc_ts($m['sent_at']) - utc_ts($firstIn[$c])) / 3600;
    if ($h >= 0) { $replyH[] = $h; $byCh[$m['channel']][] = $h; }
    $firstIn[$c] = 'done';
  }
}
$median = function (array $a): ?float { if (!$a) return null; sort($a); $n = count($a); $i = intdiv($n, 2); return $n % 2 ? $a[$i] : ($a[$i - 1] + $a[$i]) / 2; };
$hours = function (?float $h): string { if ($h === null) return 'No replies yet'; if ($h < 1) return max(1, (int) round($h * 60)) . ' min'; if ($h < 48) return number_format($h, 1) . ' h'; return round($h / 24) . ' days'; };
$waiting = count(array_filter($firstIn, fn($v) => $v !== 'done'));
$med = $median($replyH);

// new clients per month, 6 months
$months = [];
$m0 = (new DateTimeImmutable('now', tz()))->modify('first day of this month');
for ($i = 5; $i >= 0; $i--) $months[$m0->modify("-$i month")->format('Y-m')] = 0;
foreach (rows('SELECT created_at FROM clients WHERE created_at >= ? LIMIT 20000', [utc_str(time() - 200 * 86400)]) as $c) { $k = $localDate($c['created_at'])->format('Y-m'); if (isset($months[$k])) $months[$k]++; }
$monthly = []; foreach ($months as $k => $v) { $d = new DateTimeImmutable("$k-15"); $monthly[] = ['label' => $d->format('M'), 'title' => $d->format('F Y'), 'value' => $v]; }

$tally = function (string $sql): array { $o = []; foreach (rows($sql) as $r) $o[$r['k']] = (int) $r['n']; return $o; };
$cSource = $tally('SELECT source k, COUNT(*) n FROM clients GROUP BY source');
$cStatus = $tally('SELECT status k, COUNT(*) n FROM clients GROUP BY status');
$mStatus = $tally('SELECT status k, COUNT(*) n FROM meetings GROUP BY status');
$map = fn(array $labels, array $counts) => array_map(fn($k) => ['label' => $labels[$k], 'value' => $counts[$k] ?? 0], array_keys($labels));
$replyRows = [];
foreach (CHANNELS as $k => $c) if (!empty($byCh[$k])) $replyRows[] = ['label' => $c['label'], 'value' => round($median($byCh[$k]), 1)];

ob_start(); ?>
<main class="page stack" style="gap:18px">
  <div class="grid-2">
    <section class="panel">
      <div class="panel__head"><div><h2>Incoming messages per day</h2><p>Last 30 days, every channel</p></div></div>
      <div class="panel__body"><?= column_chart($perDay['series'], 'Incoming messages per day, last 30 days', 'messages') ?></div>
    </section>
    <section class="panel">
      <div class="panel__head"><div><h2>How fast we reply</h2><p>Time from a new conversation's first message to our first reply, last 90 days</p></div></div>
      <div class="panel__body stack">
        <div class="stat-big"><b><?= e($hours($med)) ?></b><span class="mute">median first reply<?= $replyH ? ', ' . num(count($replyH)) . ' ' . plural(count($replyH), 'conversation') : '' ?></span></div>
        <?= bar_list($replyRows, 'Reply times per channel show once conversations have replies.') ?>
        <p class="mute" style="font-size:12.5px">Bars show the median hours to the first reply, per channel.<?= $waiting ? ' ' . num($waiting) . ' ' . plural($waiting, 'conversation') . ' from the last 90 days ' . ($waiting === 1 ? 'has' : 'have') . ' no reply yet.' : '' ?></p>
      </div>
    </section>
  </div>
  <div class="grid-2">
    <section class="panel">
      <div class="panel__head"><div><h2>Website inquiries per week</h2><p><?= num($totalInq) ?> in the last 12 weeks</p></div></div>
      <div class="panel__body"><?= column_chart($weekly, 'Website inquiries per week, last 12 weeks', 'inquiries', 180, 'Week') ?></div>
      <div class="panel__body" style="padding-top:0"><h3 class="section-title" style="font-size:14px">By form, last 12 weeks</h3><?= bar_list($map(FORMS, $inqForms), 'No website inquiries in the last 12 weeks.') ?></div>
    </section>
    <section class="panel">
      <div class="panel__head"><div><h2>New clients per month</h2><p>Last 6 months</p></div></div>
      <div class="panel__body"><?= column_chart($monthly, 'New clients per month, last 6 months', 'clients', 180, 'Month') ?></div>
      <div class="panel__body" style="padding-top:0"><h3 class="section-title" style="font-size:14px">Where clients come from</h3><?= bar_list($map(SOURCES, $cSource), 'No clients yet.') ?></div>
    </section>
  </div>
  <div class="grid-2" style="grid-template-columns:1fr 1fr">
    <section class="panel"><div class="panel__head"><h2>Clients by status</h2></div><div class="panel__body"><?= bar_list($map(CLIENT_STATUS, $cStatus), 'No clients yet.') ?></div></section>
    <section class="panel"><div class="panel__head"><h2>Meetings by status</h2></div><div class="panel__body"><?= bar_list($map(MEETING_STATUS, $mStatus), 'No meetings yet.') ?></div></section>
  </div>
</main>
<?php render('Analytics', (string) ob_get_clean(), $user);
