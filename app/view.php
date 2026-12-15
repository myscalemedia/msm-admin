<?php
// Page frame: the HTML head, the signed-in shell (sidebar, top bar, bell, account menu) and the sign-in shell.
// Pages echo their <main>; render() wraps it.
declare(strict_types=1);

const NAV = [
  [null, [['/', 'Overview', 'overview', null], ['/inbox', 'Unified Inbox', 'inbox', 'all']]],
  ['Channels', [['/inbox/email', 'Email', 'mail', 'gmail'], ['/inbox/instagram', 'Instagram Messages', 'instagram', 'instagram'], ['/inbox/facebook', 'Facebook Messages', 'facebook', 'facebook'], ['/inquiries', 'Website Inquiries', 'form', 'inquiries']]],
  ['Work', [['/meetings', 'Meetings & Calendar', 'calendar', 'meetings'], ['/clients', 'Clients / CRM', 'users', null], ['/analytics', 'Analytics', 'chart', null]]],
  ['Setup', [['/integrations', 'Integrations', 'plug', null], ['/settings', 'Settings', 'settings', null]]],
];
const TITLES = [['/inbox/email', 'Email'], ['/inbox/instagram', 'Instagram Messages'], ['/inbox/facebook', 'Facebook Messages'], ['/inbox/website', 'Website messages'], ['/inbox', 'Unified Inbox'], ['/inquiries', 'Website Inquiries'], ['/meetings', 'Meetings & Calendar'], ['/clients', 'Clients'], ['/analytics', 'Analytics'], ['/integrations', 'Integrations'], ['/settings', 'Settings'], ['/notifications', 'Notifications']];

function current_path(): string { return rtrim((string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH), '/') ?: '/'; }
function title_for(string $p): string {
  if ($p === '/') return 'Overview';
  foreach (TITLES as [$k, $t]) if ($p === $k || str_starts_with($p, $k . '/')) return $t;
  return 'My Scale Media';
}
function nav_current(string $href, string $p): bool { return $href === '/' || $href === '/inbox' ? $p === $href : ($p === $href || str_starts_with($p, $href . '/')); }

function csp_nonce(): string { static $n = null; return $n ??= random_token(16); }

function theme_mode(): string { $t = $_COOKIE['msm_theme'] ?? 'system'; return in_array($t, ['light', 'dark', 'system'], true) ? $t : 'system'; }

function html_head(string $title): void {
  send_security_headers(csp_nonce());
  header('Content-Type: text/html; charset=utf-8');
  header('Cache-Control: no-store');
  csrf_token(); take_flash(); // both may set cookies, so before any output
  $mode = theme_mode();
  ?><!doctype html>
<html lang="en" data-theme="<?= e($mode) ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ebe9e4">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0b0c0c">
<meta name="csrf" content="<?= e(csrf_token()) ?>">
<title><?= e($title === 'Overview' || $title === '' ? 'My Scale Media · Admin' : "$title · My Scale Media Admin") ?></title>
<link rel="icon" href="/assets/icon-192.png">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preload" href="/assets/fonts/instrument-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/app.css?v=<?= e(asset_v('assets/app.css')) ?>">
<script nonce="<?= e(csp_nonce()) ?>">(function(){var d=document.documentElement;if(d.dataset.theme==="system"){d.dataset.theme=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.auto="1"}})()</script>
<script src="/assets/app.js?v=<?= e(asset_v('assets/app.js')) ?>" defer></script>
</head>
<?php
}
function asset_v(string $rel): string { $t = @filemtime(ROOT . '/' . $rel); return $t ? (string) $t : APP_VERSION; }

// Flash / form messages: [type, text] with type good|warn|bad.
function message_html(?array $m): string {
  if (!$m) return '';
  [$type, $text] = $m;
  $icon = $type === 'good' ? 'checkCircle' : 'alert';
  $role = $type === 'bad' ? 'alert' : 'status';
  return '<div class="alert alert--' . e($type) . '" role="' . $role . '">' . icon($icon) . '<span>' . e($text) . '</span></div>';
}

// The counts in the sidebar and the bell. Also used by /api/live.
function shell_counts(): array {
  $byCh = [];
  foreach (rows('SELECT channel, COUNT(*) n FROM conversations WHERE unread_count > 0 AND archived = 0 GROUP BY channel') as $r) $byCh[$r['channel']] = (int) $r['n'];
  return [
    'all' => array_sum($byCh),
    'gmail' => $byCh['gmail'] ?? 0, 'instagram' => $byCh['instagram'] ?? 0, 'facebook' => $byCh['facebook'] ?? 0,
    'inquiries' => (int) val("SELECT COUNT(*) FROM website_inquiries WHERE status = 'new'"),
    'meetings' => (int) val("SELECT COUNT(*) FROM meetings WHERE status = 'pending'"),
    'alerts' => (int) val('SELECT COUNT(*) FROM activity WHERE alert = 1 AND read_at IS NULL'),
    'seq' => (int) val('SELECT COALESCE(MAX(seq), 0) FROM activity'),
  ];
}
function count_badge(int $n): string { return $n > 99 ? '99+' : (string) $n; }

function note_html(array $n, bool $withTime = true, string $extraClass = ''): string {
  $unread = empty($n['read_at']);
  $h = '<a href="' . e($n['link'] ?: '/notifications') . '" class="note' . ($unread ? ' is-unread' : '') . $extraClass . '" data-note="' . e($n['id']) . '"' . ($unread ? ' data-unread="1"' : '') . '>';
  $h .= '<span class="note__icon">' . icon(activity_icon((string) $n['kind'])) . '</span>';
  $h .= '<span class="grow"><b>' . e($n['title']) . ($unread ? '<span class="sr-only"> (unread)</span>' : '') . '</b>';
  if (!empty($n['body'])) $h .= '<p>' . e($n['body']) . '</p>';
  if ($withTime) $h .= '<time datetime="' . e(iso($n['created_at'])) . '" title="' . e(date_time($n['created_at'])) . '">' . e(ago($n['created_at'])) . '</time>';
  return $h . '</span></a>';
}

// Wraps a signed-in page.
function render(string $title, string $main, array $user): void {
  $p = current_path();
  $counts = shell_counts();
  $alerts = rows('SELECT id, kind, title, body, link, read_at, created_at FROM activity WHERE alert = 1 ORDER BY seq DESC LIMIT 8');
  $collapsed = ($_COOKIE['msm_sb'] ?? '') === '1';
  $flash = take_flash();
  html_head($title);
  ?>
<body>
<a class="sr-only" href="#content">Skip to content</a>
<div class="shell" data-collapsed="<?= $collapsed ? 1 : 0 ?>" data-nav="" data-seq="<?= $counts['seq'] ?>">
  <aside class="sidebar" aria-label="Main" id="sidebar">
    <a href="/" class="sidebar__brand" title="My Scale Media">
      <img src="/assets/logo.webp" alt="" width="34" height="34">
      <span><b>My Scale Media</b><small>Admin</small></span>
    </a>
    <nav>
      <?php foreach (NAV as [$group, $items]): ?>
        <div>
          <?php if ($group): ?><div class="nav__group"><?= e($group) ?></div><?php endif; ?>
          <?php foreach ($items as [$href, $label, $ic, $key]): $n = $key ? (int) ($counts[$key] ?? 0) : 0; ?>
            <a href="<?= e($href) ?>" class="nav__item"<?= cur(nav_current($href, $p)) ?><?= $collapsed ? ' title="' . e($label) . '"' : '' ?> data-label="<?= e($label) ?>">
              <?= icon($ic) ?><span class="nav__label"><?= e($label) ?></span>
              <?php if ($key): ?><span class="nav__count" data-count="<?= e($key) ?>"<?= $n > 0 ? '' : ' hidden' ?> aria-label="<?= $n ?> new"><?= count_badge($n) ?></span><?php endif; ?>
            </a>
          <?php endforeach; ?>
        </div>
      <?php endforeach; ?>
    </nav>
    <div class="sidebar__foot">
      <button type="button" class="collapse-btn" data-collapse aria-label="<?= $collapsed ? 'Expand sidebar' : 'Collapse sidebar' ?>" aria-pressed="<?= $collapsed ? 'true' : 'false' ?>">
        <?= icon('chevLeft') ?><span>Collapse</span>
      </button>
    </div>
  </aside>
  <div class="scrim" data-nav-close aria-hidden="true"></div>
  <div class="main">
    <header class="topbar">
      <button type="button" class="icon-btn topbar__menu" data-nav-open aria-label="Open menu" aria-controls="sidebar"><?= icon('menu') ?></button>
      <h1><?= e(title_for($p)) ?></h1>
      <div class="grow"></div>
      <button type="button" class="icon-btn" data-theme-toggle aria-label="Change theme"><?= icon('monitor') ?></button>
      <div class="popwrap">
        <button type="button" class="icon-btn" data-pop="bell" aria-expanded="false" aria-label="Notifications, <?= $counts['alerts'] ?> unread">
          <?= icon('bell') ?><span class="badge" data-count="alerts"<?= $counts['alerts'] > 0 ? '' : ' hidden' ?>><?= count_badge($counts['alerts']) ?></span>
        </button>
        <div class="pop" id="pop-bell" role="dialog" aria-label="Notifications" hidden>
          <div class="pop__head">
            <b>Notifications</b><div class="grow"></div>
            <form method="post" action="/notifications" data-markall<?= $counts['alerts'] > 0 ? '' : ' hidden' ?>><?= csrf_field() ?><input type="hidden" name="do" value="read_all"><input type="hidden" name="back" value="<?= e($_SERVER['REQUEST_URI'] ?? '/') ?>"><button type="submit" class="btn btn--ghost btn--sm">Mark all read</button></form>
          </div>
          <div class="pop__list" data-bell-list>
            <?php if ($alerts): foreach ($alerts as $n) echo note_html($n); else: ?>
              <div class="empty">No notifications yet. New emails, messages, inquiries and meeting requests show up here.</div>
            <?php endif; ?>
          </div>
          <a href="/notifications" class="pop__foot">See all notifications</a>
        </div>
      </div>
      <div class="popwrap">
        <button type="button" class="icon-btn" data-pop="user" aria-expanded="false" aria-label="Account">
          <span class="avatar" style="width:30px;height:30px;font-size:11.5px"><?= e(initials($user['name'] ?: $user['email'])) ?></span>
        </button>
        <div class="pop" id="pop-user" style="width:260px" role="menu" hidden>
          <div class="pop__head" style="display:grid;gap:2px"><b class="truncate"><?= e($user['email']) ?></b><span class="mute" style="font-size:13px"><?= $user['role'] === 'owner' ? 'Owner' : 'Admin' ?></span></div>
          <a href="/settings" class="note" role="menuitem"><span class="note__icon"><?= icon('settings') ?></span><span style="align-self:center">Settings</span></a>
          <form method="post" action="/logout"><?= csrf_field() ?>
            <button type="submit" class="note note--btn" role="menuitem"><span class="note__icon"><?= icon('logout') ?></span><span style="align-self:center">Sign out</span></button>
          </form>
        </div>
      </div>
    </header>
    <div id="content" data-live-region>
      <?php if ($flash): ?><div class="flash" data-flash="<?= e($flash[0]) ?>"><?= str_replace('</span></div>', '</span><button type="button" class="flash__close" data-flash-close aria-label="Close">' . icon('x', 16) . '</button></div>', message_html($flash)) ?></div><?php endif; ?>
      <?= $main ?>
    </div>
  </div>
  <div class="toast-stack" aria-live="polite" data-toasts></div>
</div>
</body>
</html>
<?php
}

// The sign-in pages: the studio panel on the left, the form on the right.
function render_auth(string $title, string $inner): void {
  html_head($title);
  ?>
<body>
<main class="auth">
  <section class="auth__art" aria-hidden="true">
    <div class="auth__brand"><img src="/assets/logo.webp" alt="" width="36" height="36">My Scale Media</div>
    <div>
      <h2>Every message, meeting and client in one place.</h2>
      <p>Email, Instagram, Facebook and website enquiries arrive here, so nothing waits for a reply.</p>
    </div>
    <small style="color:var(--panel-mute)">Private. For the My Scale Media team only.</small>
  </section>
  <section class="auth__form">
    <div class="auth__card"><?= $inner ?></div>
  </section>
</main>
</body>
</html>
<?php
}

// ---------------------------------------------------------------- small pieces used by many pages
function submit_btn(string $label, string $pending = 'Working…', string $class = 'btn btn--primary', string $iconName = ''): string {
  return '<button type="submit" class="' . e($class) . '" data-pending="' . e($pending) . '">' . ($iconName ? icon($iconName) : '') . e($label) . '</button>';
}
function hidden(string $name, $value): string { return '<input type="hidden" name="' . e($name) . '" value="' . e($value) . '">'; }
function back_field(?string $to = null): string { return hidden('back', $to ?? ($_SERVER['REQUEST_URI'] ?? '/')); }
function options(array $map, $selected, string $prefix = ''): string {
  $h = '';
  foreach ($map as $k => $l) $h .= '<option value="' . e($k) . '"' . sel($k, $selected) . '>' . e($prefix . $l) . '</option>';
  return $h;
}
// A status select that saves as soon as it changes (no button needed; a button shows when scripts are off).
function status_form(string $action, string $do, string $id, string $value, array $opts, string $label, string $field = 'status'): string {
  return '<form method="post" action="' . e($action) . '" class="row" style="gap:6px" data-autosave>' . csrf_field() . hidden('do', $do) . hidden('id', $id) . back_field()
    . '<select class="select select--sm" name="' . e($field) . '" aria-label="' . e($label) . '">' . options($opts, $value) . '</select>'
    . '<noscript><button class="btn btn--sm" type="submit">Save</button></noscript></form>';
}
function pill_for(string $kind, string $s): string {
  $map = [
    'client' => ['lead' => 'pill--accent', 'active' => 'pill--good', 'on_hold' => 'pill--warn', 'completed' => '', 'lost' => 'pill--bad'],
    'inquiry' => ['new' => 'pill--accent', 'in_progress' => 'pill--warn', 'replied' => 'pill--good', 'closed' => '', 'spam' => 'pill--bad'],
    'meeting' => ['pending' => 'pill--warn', 'confirmed' => 'pill--good', 'completed' => '', 'cancelled' => 'pill--bad'],
  ];
  $labels = ['client' => CLIENT_STATUS, 'inquiry' => INQUIRY_STATUS, 'meeting' => MEETING_STATUS];
  return '<span class="pill ' . ($map[$kind][$s] ?? '') . '">' . e($labels[$kind][$s] ?? $s) . '</span>';
}

// Column chart: drawn by app.js at the real width, from the numbers in data-chart. The table is the same data.
function column_chart(array $data, string $label, string $unit = '', int $height = 200, string $firstCol = 'Day'): string {
  $total = array_sum(array_column($data, 'value'));
  $h = '<div class="chart" data-chart="' . e(jencode($data)) . '" data-unit="' . e($unit) . '" data-height="' . $height . '" style="min-height:' . $height . 'px" role="img" aria-label="' . e($label . '. ' . num($total) . ' in total.') . '"></div>';
  $h .= '<details class="chart-table"><summary>Show as table</summary><div class="table-wrap"><table class="table"><thead><tr><th>' . e($firstCol) . '</th><th style="text-align:right">' . e($unit !== '' ? ucfirst($unit) : 'Count') . '</th></tr></thead><tbody>';
  foreach ($data as $d) $h .= '<tr><td>' . e($d['title'] ?? $d['label']) . '</td><td style="text-align:right">' . num($d['value']) . '</td></tr>';
  return $h . '</tbody></table></div></details>';
}
// Labelled horizontal bars: the label carries identity, the number sits at the end.
function bar_list(array $rows, string $empty = 'Nothing yet.', string $suffix = ''): string {
  $max = max(1, ...array_map(fn($r) => (float) $r['value'], $rows ?: [['value' => 0]]));
  if (!array_filter($rows, fn($r) => $r['value'] > 0)) return '<p class="mute" style="font-size:13.5px">' . e($empty) . '</p>';
  $h = '<div class="barlist">';
  foreach ($rows as $r) {
    $v = is_float($r['value']) ? rtrim(rtrim(number_format($r['value'], 1), '0'), '.') : num($r['value']);
    $h .= '<div class="barlist__row" title="' . e($r['label'] . ': ' . $v . $suffix) . '"><span class="truncate">' . e($r['label']) . '</span><div class="barlist__track"><div class="barlist__fill" style="width:' . round($r['value'] / $max * 100, 2) . '%"></div></div><b>' . e($v . $suffix) . '</b></div>';
  }
  return $h . '</div>';
}

function not_found(string $what = 'page'): never {
  http_response_code(404);
  $u = current_user();
  $main = '<main class="page"><section class="panel"><div class="empty"><b>That ' . e($what) . ' was not found</b>It may have been deleted, or the link is wrong. <a class="link" href="/">Back to the overview</a></div></section></main>';
  if ($u) render('Not found', $main, $u); else render_auth('Not found', '<h1>Not found</h1><p class="lead">That page does not exist.</p><a class="link" href="/login">Sign in</a>');
  exit;
}
