<?php
// Settings: account and password, browser notifications, who can sign in, email sending, website link, background sync.
declare(strict_types=1);

$user = require_admin();
$isOwner = $user['role'] === 'owner';
const MAIL_KEYS = ['smtp_host', 'smtp_port', 'smtp_user', 'smtp_pass', 'mail_from', 'resend_api_key'];

if (is_post()) {
  check_csrf();
  $do = p('do', 20);
  if ($do === 'password') {
    $hash = (string) val('SELECT password_hash FROM admin_users WHERE id = ?', [$user['id']]);
    if (!password_verify((string) ($_POST['current'] ?? ''), $hash)) back('bad', 'Your current password is not right.');
    $pw = (string) ($_POST['password'] ?? '');
    if ($err = password_problem($pw, (string) ($_POST['confirm'] ?? ''))) back('bad', $err);
    q('UPDATE admin_users SET password_hash = ? WHERE id = ?', [password_hash($pw, PASSWORD_DEFAULT), $user['id']]);
    // sign out everywhere else
    q('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [$user['id'], hash('sha256', (string) ($_COOKIE[SESSION_COOKIE] ?? ''))]);
    back('good', 'Password changed. Other devices are signed out.');
  }
  if ($do === 'add_admin') {
    require_owner();
    $email = mb_strtolower(p('email', 254)); $name = p('name', 200);
    if (!valid_email($email)) back('bad', 'That email address does not look right.');
    if (val('SELECT id FROM admin_users WHERE email = ?', [$email])) back('bad', 'That person can already sign in.');
    $id = uuid();
    insert('admin_users', ['id' => $id, 'email' => $email, 'name' => $name ?: null, 'password_hash' => password_hash(random_token(32), PASSWORD_DEFAULT), 'role' => 'admin']);
    $link = make_reset_link($id, 72);
    $sent = false;
    try {
      send_email(['to' => $email, 'subject' => 'You can now sign in to the My Scale Media dashboard', 'text' => "Hi,\n\nYou have been added to the My Scale Media admin dashboard. Choose your password here (the link works for 3 days):\n\n$link\n",
        'html' => branded_html('You have been added to the dashboard', ['Choose your password with the link below. It works for 3 days.'], [['Link', $link]])]);
      $sent = true;
    } catch (Throwable $e) { log_error('invite', $e->getMessage()); }
    record_activity('settings', "Admin added: $email", null, '/settings', false);
    back('warn', ($sent ? 'Added, and emailed. ' : 'Added. The email could not be sent, so send them this link yourself. ') . "Their sign-in link (works for 3 days): $link");
  }
  if ($do === 'remove_admin') {
    require_owner();
    $id = p('id', 36);
    if ($id === $user['id']) back('bad', "You can't remove yourself.");
    $who = row('SELECT email, role FROM admin_users WHERE id = ?', [$id]);
    if (!$who || $who['role'] === 'owner') back('bad', 'That account cannot be removed here.');
    q('DELETE FROM sessions WHERE user_id = ?', [$id]);
    q('DELETE FROM password_resets WHERE user_id = ?', [$id]);
    q('DELETE FROM admin_users WHERE id = ?', [$id]);
    record_activity('settings', 'Admin removed: ' . $who['email'], null, '/settings', false);
    back('good', $who['email'] . ' can no longer sign in.');
  }
  if ($do === 'mail') {
    require_owner();
    foreach (MAIL_KEYS as $k) {
      $v = trim((string) ($_POST[$k] ?? ''));
      if (SETTING_KEYS[$k][1] && $v === '' && empty($_POST["clear_$k"])) continue; // blank secret = keep it
      if ($k === 'smtp_port' && $v !== '' && !ctype_digit($v)) back('bad', 'The SMTP port is a number, usually 465 or 587.');
      if ($k === 'mail_from' && $v !== '' && !valid_email(preg_match('/<([^>]+)>/', $v, $mm) ? $mm[1] : $v)) back('bad', 'Write "Send emails as" like: My Scale Media <hello@myscalemedia.com>');
      setting_set($k, mb_substr($v, 0, 500));
    }
    back('good', 'Email settings saved. Emails now go out through ' . email_way() . '.');
  }
  if ($do === 'test_mail') {
    try {
      $r = send_email(['to' => $user['email'], 'subject' => 'Test email from the My Scale Media dashboard', 'text' => "This is a test. If you can read it, emails from the dashboard work.\n", 'html' => branded_html('Test email', ['If you can read this, emails from the dashboard work.'])]);
      back('good', 'Test email sent to ' . $user['email'] . ' (' . $r['via'] . '). Check the inbox and the spam folder.');
    } catch (Throwable $e) { back('bad', 'The test email was not sent: ' . $e->getMessage()); }
  }
  back('bad', 'Unknown action.');
}

$admins = rows('SELECT id, email, name, role, created_at, last_login_at FROM admin_users ORDER BY created_at');
$cfg = config_status();
$base = base_url();
$all = settings_all();
$secretBox = function (string $id, string $value, string $label): string {
  return '<div class="secret"><label class="sr-only" for="' . $id . '">' . e($label) . '</label><input class="input mono" id="' . $id . '" type="password" value="' . e($value) . '" readonly>' .
    '<button type="button" class="btn btn--sm" data-reveal="#' . $id . '">Show</button><button type="button" class="btn btn--sm" data-copy="#' . $id . '">' . icon('copy', 15) . 'Copy</button></div>';
};
$copyBox = fn(string $id, string $value, string $label) => '<div class="secret"><label class="sr-only" for="' . $id . '">' . e($label) . '</label><input class="input mono" id="' . $id . '" value="' . e($value) . '" readonly><button type="button" class="btn btn--sm" data-copy="#' . $id . '">' . icon('copy', 15) . 'Copy</button></div>';
$check = fn(bool $ok, string $html) => '<div class="check-item ' . ($ok ? 'is-ok' : 'is-no') . '">' . icon($ok ? 'checkCircle' : 'alert') . '<div>' . $html . '</div></div>';
$cronUrl = $base . '/api/cron?key=' . setting('cron_secret');
// Hostinger's cron form fills in "/usr/bin/php /home/<account>/" itself; the rest of the path is typed after it.
$cronFile = ROOT . '/app/cron-cli.php';
$cronRest = preg_match('#^/home/[^/]+/(.+)$#', $cronFile, $cm) ? $cm[1] : $cronFile;

ob_start(); ?>
<main class="page stack" style="gap:18px;max-width:1000px">
  <section class="panel"><div class="panel__head"><div><h2>Your account</h2><p><?= e($user['email'] . ' · ' . ($isOwner ? 'Owner' : 'Admin')) ?></p></div></div>
    <div class="panel__body">
      <form method="post" action="/settings" class="stack" style="max-width:420px">
        <?= csrf_field() ?><?= hidden('do', 'password') ?><?= back_field('/settings') ?>
        <label class="field"><span>Current password</span><input class="input" type="password" name="current" autocomplete="current-password" required></label>
        <label class="field"><span>New password</span><input class="input" type="password" name="password" autocomplete="new-password" minlength="<?= PASSWORD_MIN ?>" required><small>At least <?= PASSWORD_MIN ?> characters.</small></label>
        <label class="field"><span>New password again</span><input class="input" type="password" name="confirm" autocomplete="new-password" minlength="<?= PASSWORD_MIN ?>" required></label>
        <div><?= submit_btn('Change password', 'Saving…') ?></div>
      </form>
    </div></section>

  <section class="panel"><div class="panel__head"><div><h2>Browser notifications</h2><p>A pop-up on this computer or phone for every new email, message, inquiry and meeting request, even when the dashboard is closed.</p></div></div>
    <div class="panel__body">
      <?php if (!$cfg['push']): ?>
        <p class="mute" style="font-size:13.5px">Browser notifications need the keys the installer makes. Run the installer again if they are missing.</p>
      <?php else: ?>
        <div class="stack" style="gap:10px" data-push="<?= e(setting('vapid_public')) ?>">
          <div data-push-msg hidden></div>
          <p class="mute" data-push-state="unsupported" hidden>This browser does not support push notifications. On iPhone, add the dashboard to the Home Screen first (Share, Add to Home Screen), then open it from there.</p>
          <p class="mute" data-push-state="blocked" hidden>Notifications are blocked for this site. Allow them in the browser's site settings, then reload.</p>
          <div class="btn-row">
            <button type="button" class="btn btn--primary" data-act="on" data-push-state="off" hidden><?= icon('bell') ?>Turn on for this browser</button>
            <button type="button" class="btn" data-act="test" data-push-state="on" hidden>Send a test</button>
            <button type="button" class="btn btn--ghost" data-act="off" data-push-state="on" hidden>Turn off</button>
          </div>
        </div>
      <?php endif; ?>
    </div></section>

  <section class="panel"><div class="panel__head"><div><h2>Who can sign in</h2><p>Only these accounts. <?= $isOwner ? 'Add a teammate and they get a link to choose their own password.' : 'The owner can add or remove people.' ?></p></div></div>
    <div class="panel__body stack">
      <div class="list">
        <?php foreach ($admins as $a): ?>
          <div class="list__item">
            <span class="avatar"><?= icon('user', 16) ?></span>
            <span class="grow" style="align-self:center"><b style="font-weight:600"><?= e($a['email']) ?></b> <span class="mute">· <?= $a['role'] === 'owner' ? 'Owner' : 'Admin' ?><?= $a['name'] ? ' · ' . e($a['name']) : '' ?></span></span>
            <time><?= $a['last_login_at'] ? 'signed in ' . e(mb_strtolower(ago($a['last_login_at']))) : 'since ' . e(date_only($a['created_at'])) ?></time>
            <?php if ($isOwner && $a['role'] !== 'owner'): ?>
              <form method="post" action="/settings" data-confirm="Remove <?= e($a['email']) ?>? They are signed out and can no longer sign in."><?= csrf_field() ?><?= hidden('do', 'remove_admin') ?><?= hidden('id', $a['id']) ?><?= back_field('/settings') ?><button type="submit" class="btn btn--ghost btn--danger btn--sm">Remove</button></form>
            <?php endif; ?>
          </div>
        <?php endforeach; ?>
      </div>
      <?php if ($isOwner): ?>
        <form method="post" action="/settings" class="row" style="flex-wrap:wrap;align-items:flex-end;gap:10px">
          <?= csrf_field() ?><?= hidden('do', 'add_admin') ?><?= back_field('/settings') ?>
          <label class="field" style="flex:1 1 220px"><span>Their email</span><input class="input" type="email" name="email" required></label>
          <label class="field" style="flex:1 1 180px"><span>Name (optional)</span><input class="input" name="name" maxlength="200"></label>
          <?= submit_btn('Add admin', 'Adding…', 'btn', 'plus') ?>
        </form>
      <?php endif; ?>
    </div></section>

  <section class="panel"><div class="panel__head"><div><h2>Sending email</h2><p>Replies to website forms, meeting confirmations, invites and password resets. Right now emails go out through <?= e(email_way()) ?>.</p></div></div>
    <div class="panel__body stack">
      <?php if ($isOwner): ?>
        <form method="post" action="/settings" class="stack keys-form">
          <?= csrf_field() ?><?= hidden('do', 'mail') ?><?= back_field('/settings') ?>
          <p class="mute" style="font-size:13.5px">Gmail, once connected on the Integrations page, is used first. Otherwise the dashboard uses your Hostinger mailbox (SMTP) if it is filled in here, then Resend, then the server's own mail.</p>
          <div class="form-grid">
            <label class="field full"><span>Send emails as</span><input class="input" name="mail_from" value="<?= e($all['mail_from'] ?? '') ?>" placeholder="My Scale Media <hello@myscalemedia.com>"></label>
            <label class="field"><span>SMTP server</span><input class="input" name="smtp_host" value="<?= e($all['smtp_host'] ?? '') ?>" placeholder="smtp.hostinger.com"></label>
            <label class="field"><span>SMTP port</span><input class="input" name="smtp_port" inputmode="numeric" value="<?= e($all['smtp_port'] ?? '') ?>" placeholder="465"></label>
            <label class="field"><span>SMTP username</span><input class="input" name="smtp_user" value="<?= e($all['smtp_user'] ?? '') ?>" placeholder="hello@myscalemedia.com" autocomplete="off"></label>
            <label class="field"><span>SMTP password</span><input class="input" type="password" name="smtp_pass" autocomplete="new-password" placeholder="<?= !empty($all['smtp_pass']) ? 'Saved. Leave empty to keep it' : 'The mailbox password' ?>">
              <?php if (!empty($all['smtp_pass'])): ?><small><label><input type="checkbox" name="clear_smtp_pass" value="1"> Remove the saved password</label></small><?php endif; ?></label>
            <label class="field full"><span>Resend API key (optional)</span><input class="input" type="password" name="resend_api_key" autocomplete="off" placeholder="<?= !empty($all['resend_api_key']) ? 'Saved. Leave empty to keep it' : 're_…' ?>">
              <?php if (!empty($all['resend_api_key'])): ?><small><label><input type="checkbox" name="clear_resend_api_key" value="1"> Remove the saved key</label></small><?php endif; ?></label>
          </div>
          <div class="btn-row"><?= submit_btn('Save email settings', 'Saving…') ?></div>
        </form>
      <?php endif; ?>
      <form method="post" action="/settings"><?= csrf_field() ?><?= hidden('do', 'test_mail') ?><?= back_field('/settings') ?><?= submit_btn('Send a test email to me', 'Sending…', 'btn btn--sm', 'send') ?></form>
    </div></section>

  <?php if ($isOwner): ?>
    <section class="panel"><div class="panel__head"><div><h2>Website forms</h2><p>So every form on myscalemedia.com arrives here. Put these two values in the website's Vercel project (Settings, Environment Variables), then redeploy the website.</p></div></div>
      <div class="panel__body stack">
        <div class="field"><span><code>ADMIN_WEBHOOK_URL</code></span><?= $copyBox('wh-url', $base . '/api/webhooks/website', 'Webhook address') ?></div>
        <div class="field"><span><code>WEBSITE_WEBHOOK_SECRET</code></span><?= $secretBox('wh-secret', setting('website_webhook_secret'), 'Webhook secret') ?><small>Keep this private. It proves a form really came from your website.</small></div>
      </div></section>

    <section class="panel"><div class="panel__head"><div><h2>Background sync</h2><p>Checks Gmail, Instagram and Facebook for anything missed and keeps Gmail's instant updates switched on. Set it up once as a cron job that runs every 15 minutes.</p></div></div>
      <div class="panel__body stack">
        <ol class="steps">
          <li>In Hostinger: Websites, Manage (admin.myscalemedia.com), Advanced, Cron Jobs.</li>
          <li>Type: <b>PHP</b>. Hostinger fills in the start of the command itself; after it, paste the path below.</li>
          <li>Common settings: once every 15 minutes (minute <code>*/15</code>, every hour, day, month and weekday). Save.</li>
        </ol>
        <?= $copyBox('cron-path', $cronRest, 'Path to paste after the filled-in start (type PHP)') ?>
        <?= $copyBox('cron-full', '/usr/bin/php ' . $cronFile, 'Or, with type Custom, this whole command') ?>
        <details><summary class="intg__meta" style="cursor:pointer">Another host whose cron can only open an address?</summary>
          <div class="stack" style="margin-top:10px"><?= $secretBox('cron-url', $cronUrl, 'Cron address') ?><small class="mute">Open this address every 15 minutes. It contains a private key; if it ever leaks, reinstall to get a new one.</small></div>
        </details>
      </div></section>
  <?php endif; ?>

  <section class="panel"><div class="panel__head"><div><h2>Connections</h2><p>What is set up on the server (values are never shown here).</p></div><div class="grow"></div><a class="btn btn--sm" href="/integrations"><?= icon('plug') ?>Integrations</a></div>
    <div class="panel__body check-list">
      <?= $check($cfg['tokens'], 'Encryption key for stored tokens (made by the installer)') ?>
      <?= $check($cfg['website'], 'Website forms: the shared secret (above). The website also needs it, see Website forms.') ?>
      <?= $check($cfg['google'], 'Google (Gmail, Calendar, Meet): client ID and secret, on the Integrations page') ?>
      <?= $check($cfg['gmailPush'], 'Instant Gmail updates: a Pub/Sub topic, on the Integrations page (without it, mail syncs on Sync, while the inbox is open, and with the cron job)') ?>
      <?= $check($cfg['meta'], 'Meta (Instagram, Facebook): app ID and secret, on the Integrations page') ?>
      <?= $check($cfg['zoom'], 'Zoom: client ID and secret, on the Integrations page') ?>
      <?= $check($cfg['push'], 'Browser notifications: keys made by the installer') ?>
      <?= $check($cfg['cron'], 'Background sync: the cron job (above)') ?>
      <?= $check($cfg['smtp'] || $cfg['resend'] || is_connected('gmail'), 'Sending email: Gmail connected, or SMTP or Resend filled in (above)') ?>
    </div></section>
</main>
<?php render('Settings', (string) ob_get_clean(), $user);
