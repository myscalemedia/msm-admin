<?php
// Clients / CRM: search, filter by status and source, sort.
declare(strict_types=1);

$user = require_admin();
const CLIENT_SORTS = ['recent' => ['last_contact_at IS NULL, last_contact_at DESC', 'Last contact'], 'newest' => ['created_at DESC', 'Newest'], 'name' => ['name', 'Name A to Z']];
$qs = trim(preg_replace('/[%_\\\\]/', ' ', g('q', 80)) ?? '');
$status = isset(CLIENT_STATUS[g('status')]) ? g('status') : '';
$source = isset(SOURCES[g('source')]) ? g('source') : '';
$sort = isset(CLIENT_SORTS[g('sort')]) ? g('sort') : 'recent';
$where = []; $args = [];
if ($qs !== '') { $where[] = '(name LIKE ? OR email LIKE ? OR company LIKE ? OR phone LIKE ? OR instagram LIKE ?)'; array_push($args, ...array_fill(0, 5, "%$qs%")); }
if ($status) { $where[] = 'status = ?'; $args[] = $status; }
if ($source) { $where[] = 'source = ?'; $args[] = $source; }
$list = rows('SELECT id, name, email, phone, company, status, source, service, last_contact_at, created_at FROM clients' . ($where ? ' WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY ' . CLIENT_SORTS[$sort][0] . ' LIMIT 500', $args);
$filtered = $qs !== '' || $status || $source;

ob_start(); ?>
<main class="page">
  <form class="toolbar" action="/clients">
    <div class="search" style="flex:1 1 260px;max-width:380px"><?= icon('search') ?><input class="input" type="search" name="q" value="<?= e($qs) ?>" placeholder="Search name, email, company, phone" aria-label="Search clients"></div>
    <select class="select" name="status" aria-label="Status" style="width:auto"><option value="">Any status</option><?= options(CLIENT_STATUS, $status) ?></select>
    <select class="select" name="source" aria-label="Came from" style="width:auto"><option value="">Any source</option><?= options(SOURCES, $source) ?></select>
    <select class="select" name="sort" aria-label="Sort" style="width:auto"><?= options(array_map(fn($s) => $s[1], CLIENT_SORTS), $sort, 'Sort: ') ?></select>
    <button class="btn" type="submit">Apply</button>
    <div class="grow"></div>
    <a href="/clients/new" class="btn btn--primary"><?= icon('plus') ?>Add client</a>
  </form>
  <section class="panel">
    <?php if ($list): ?>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Client</th><th class="hide-sm">Company</th><th>Status</th><th class="hide-sm">Came from</th><th class="hide-sm">Last contact</th></tr></thead>
        <tbody>
          <?php foreach ($list as $c): ?>
            <tr>
              <td><a href="/clients/<?= e($c['id']) ?>" class="row" style="gap:10px"><span class="avatar"><?= e(initials($c['name'])) ?></span><span style="display:grid;min-width:0"><b class="rowlink truncate"><?= e($c['name']) ?></b><span class="mute truncate" style="font-size:13px"><?= e($c['email'] ?: ($c['phone'] ?: '')) ?></span></span></a></td>
              <td class="hide-sm"><?= $c['company'] ? e($c['company']) : '<span class="mute">None</span>' ?></td>
              <td><?= pill_for('client', $c['status']) ?></td>
              <td class="hide-sm"><?= e(SOURCES[$c['source']] ?? $c['source']) ?></td>
              <td class="nowrap hide-sm" title="<?= e($c['last_contact_at'] ? date_only($c['last_contact_at']) : '') ?>"><?= $c['last_contact_at'] ? e(ago($c['last_contact_at'])) : '<span class="mute">Added ' . e(date_only($c['created_at'])) . '</span>' ?></td>
            </tr>
          <?php endforeach; ?>
        </tbody>
      </table></div>
    <?php else: ?>
      <div class="empty"><b><?= $filtered ? 'No clients match' : 'No clients yet' ?></b><?= $filtered ? '<a class="link" href="/clients">Clear the filters</a>' : 'Website inquiries add clients automatically. You can also add one by hand, or from any conversation.' ?></div>
    <?php endif; ?>
  </section>
  <?php if (count($list) >= 500): ?><p class="mute" style="margin-top:10px;font-size:13px">Showing the first 500. Search to narrow it down.</p><?php endif; ?>
</main>
<?php render('Clients', (string) ob_get_clean(), $user);
