<?php
// Website inquiries: every form sent from myscalemedia.com (quote, call request, plan onboarding, meeting booking,
// contact), with its status. ?status= filters, ?id= opens one.
declare(strict_types=1);

$user = require_admin();
if (is_post()) {
  check_csrf();
  if (p('do') === 'status') {
    $s = p('status', 20);
    if (!isset(INQUIRY_STATUS[$s]) || !is_uuid(p('id'))) back('bad', 'Unknown status.');
    q('UPDATE website_inquiries SET status = ? WHERE id = ?', [$s, p('id')]);
    back('good', 'Status saved: ' . INQUIRY_STATUS[$s] . '.');
  }
  back('bad', 'Unknown action.');
}

$status = isset(INQUIRY_STATUS[g('status')]) ? g('status') : '';
$list = rows('SELECT id, ref, form, name, email, service, plan, status, received_at FROM website_inquiries' . ($status ? ' WHERE status = ?' : '') . ' ORDER BY received_at DESC LIMIT 300', $status ? [$status] : []);
$n = [];
foreach (rows('SELECT status, COUNT(*) n FROM website_inquiries GROUP BY status') as $r) $n[$r['status']] = (int) $r['n'];
$openId = is_uuid(g('id', 36)) ? g('id', 36) : null;
$open = $openId ? row('SELECT * FROM website_inquiries WHERE id = ?', [$openId]) : null;
$meetings = $open ? rows('SELECT id, starts_at, status FROM meetings WHERE inquiry_id = ? ORDER BY created_at', [$open['id']]) : [];
$link = fn(array $extra = []) => href('/inquiries', array_merge(['status' => $status], $extra));

ob_start(); ?>
<main class="page">
  <div class="toolbar">
    <nav class="tabs" aria-label="Status">
      <a class="tab" href="/inquiries"<?= cur(!$status) ?>>All</a>
      <?php foreach (INQUIRY_STATUS as $k => $l): ?>
        <a class="tab" href="/inquiries?status=<?= e($k) ?>"<?= cur($status === $k) ?>><?= e($l) ?><?php if (!empty($n[$k])): ?><span class="<?= $k === 'new' ? 'tab__n' : 'mute' ?>"><?= $n[$k] ?></span><?php endif; ?></a>
      <?php endforeach; ?>
    </nav>
  </div>
  <div class="split">
    <section class="panel">
      <?php if ($list): ?>
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Reference</th><th>From</th><th class="hide-md">Form</th><th class="hide-sm">Service or plan</th><th>Received</th><th>Status</th></tr></thead>
            <tbody>
              <?php foreach ($list as $r): ?>
                <tr<?= $r['id'] === $openId ? ' aria-current="true"' : '' ?>>
                  <td class="nowrap"><a class="rowlink mono" href="<?= e($link(['id' => $r['id']])) ?>"><?= e($r['ref']) ?></a></td>
                  <td style="max-width:230px"><a href="<?= e($link(['id' => $r['id']])) ?>" style="display:grid;min-width:0"><b class="truncate" style="font-weight:600"><?= e($r['name']) ?></b><span class="mute truncate" style="font-size:13px"><?= e($r['email']) ?></span></a></td>
                  <td class="hide-md nowrap"><?= e(FORMS[$r['form']] ?? $r['form']) ?></td>
                  <td class="hide-sm"><?= $r['plan'] || $r['service'] ? e($r['plan'] ?: $r['service']) : '<span class="mute">Not given</span>' ?></td>
                  <td class="nowrap" title="<?= e(date_time($r['received_at'])) ?>"><?= e(ago($r['received_at'])) ?></td>
                  <td class="nowrap"><?= pill_for('inquiry', $r['status']) ?></td>
                </tr>
              <?php endforeach; ?>
            </tbody>
          </table>
        </div>
      <?php else: ?>
        <div class="empty"><b><?= $status ? 'No ' . e(mb_strtolower(INQUIRY_STATUS[$status])) . ' inquiries' : 'No website inquiries yet' ?></b><?= $status ? '' : 'Forms sent from myscalemedia.com land here automatically once the website is connected (Integrations, Website forms).' ?></div>
      <?php endif; ?>
    </section>

    <aside class="panel detail" aria-label="Inquiry">
      <?php if ($open): $details = jdecode($open['details']); ?>
        <div class="panel__body" style="padding-top:18px">
          <div class="row" style="align-items:flex-start">
            <div class="grow"><span class="mono mute"><?= e($open['ref']) ?></span><h2 style="font-size:19px;margin-top:2px"><?= e($open['name']) ?></h2><p class="mute" style="font-size:13.5px"><?= e((FORMS[$open['form']] ?? $open['form']) . ' · ' . date_time($open['received_at'])) ?></p></div>
            <a href="<?= e($link()) ?>" class="icon-btn" aria-label="Close"><?= icon('x') ?></a>
          </div>
          <div class="row" style="margin:14px 0;flex-wrap:wrap">
            <?= status_form('/inquiries', 'status', $open['id'], $open['status'], INQUIRY_STATUS, 'Inquiry status') ?>
            <?php if ($open['conversation_id']): ?><a class="btn btn--sm btn--primary" href="/inbox/website?c=<?= e($open['conversation_id']) ?>"><?= icon('send') ?>Reply by email</a><?php endif; ?>
            <a class="btn btn--sm" href="/meetings/new?inquiry=<?= e($open['id']) ?>"><?= icon('calendar') ?>Plan a meeting</a>
            <?php if ($open['client_id']): ?><a class="btn btn--sm btn--ghost" href="/clients/<?= e($open['client_id']) ?>"><?= icon('user') ?>Client</a><?php endif; ?>
          </div>
          <dl class="kv">
            <dt>Email</dt><dd><a class="link" href="mailto:<?= e($open['email']) ?>"><?= e($open['email']) ?></a></dd>
            <?php if ($open['phone']): ?><dt>Phone / WhatsApp</dt><dd><?= e($open['phone']) ?></dd><?php endif; ?>
            <?php if ($open['company']): ?><dt>Company</dt><dd><?= e($open['company']) ?></dd><?php endif; ?>
            <?php if ($open['website']): $w = preg_match('#^https?://#i', $open['website']) ? $open['website'] : 'https://' . $open['website']; ?><dt>Website</dt><dd><a class="link" href="<?= e($w) ?>" target="_blank" rel="noreferrer"><?= e($open['website']) ?></a></dd><?php endif; ?>
            <?php if ($open['instagram']): ?><dt>Instagram</dt><dd><?= e($open['instagram']) ?></dd><?php endif; ?>
            <?php if ($open['service']): ?><dt>Service</dt><dd><?= e($open['service']) ?></dd><?php endif; ?>
            <?php if ($open['plan']): ?><dt>Plan</dt><dd><?= e($open['plan'] . ($open['plan_price'] ? " ({$open['plan_price']})" : '')) ?></dd><?php endif; ?>
            <?php if ($open['meeting_at']): ?><dt>Meeting time</dt><dd><?= e(date_time($open['meeting_at']) . ($open['meeting_platform'] ? ' · ' . $open['meeting_platform'] : '')) ?></dd><?php endif; ?>
            <?php foreach ($details as $k => $v): if ($v === '' || $v === null) continue; ?><dt><?= e(DETAIL_LABELS[$k] ?? $k) ?></dt><dd><?= e((string) $v) ?></dd><?php endforeach; ?>
          </dl>
          <?php if ($open['message']): ?><hr class="divider"><h3 class="section-title" style="font-size:14px">Message</h3><p style="white-space:pre-wrap;overflow-wrap:anywhere"><?= e($open['message']) ?></p><?php endif; ?>
          <?php if ($meetings): ?><hr class="divider"><h3 class="section-title" style="font-size:14px">Meetings</h3>
            <?php foreach ($meetings as $m): ?><a href="/meetings/<?= e($m['id']) ?>" class="list__item"><?= icon('calendar', 16) ?><span class="grow"><?= e($m['starts_at'] ? date_time($m['starts_at']) : 'Time to be agreed') ?></span><?= pill_for('meeting', $m['status']) ?></a><?php endforeach; ?>
          <?php endif; ?>
        </div>
      <?php else: ?>
        <div class="empty"><b>Pick an inquiry</b>Its details, the visitor's message and quick actions show here.</div>
      <?php endif; ?>
    </aside>
  </div>
</main>
<?php render('Website Inquiries', (string) ob_get_clean(), $user);
