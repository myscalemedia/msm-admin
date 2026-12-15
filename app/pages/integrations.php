<?php
// Integrations: each service, its status, what it needs, and Connect / Reconnect / Sync / Disconnect.
// The keys of the outside apps (Google, Meta, Zoom) are entered here by the owner and stored encrypted.
declare(strict_types=1);

$user = require_admin();
$isOwner = $user['role'] === 'owner';
const KEY_GROUPS = [
  'google' => ['google_client_id', 'google_client_secret', 'gmail_pubsub_topic'],
  'meta' => ['meta_app_id', 'meta_app_secret', 'meta_login_config_id', 'meta_page_id'],
  'zoom' => ['zoom_client_id', 'zoom_client_secret'],
];

if (is_post()) {
  check_csrf();
  $do = p('do', 20);
  $provider = p('provider', 30);
  if ($do === 'keys') {
    require_owner();
    $group = p('group', 10);
    if (!isset(KEY_GROUPS[$group])) back('bad', 'Unknown app.');
    foreach (KEY_GROUPS[$group] as $k) {
      $v = trim((string) ($_POST[$k] ?? ''));
      if (SETTING_KEYS[$k][1] && $v === '' && empty($_POST["clear_$k"])) continue; // blank secret = keep it
      if ($k === 'gmail_pubsub_topic' && $v !== '' && !preg_match('#^projects/[a-z][a-z0-9-]{4,28}[a-z0-9]/topics/[A-Za-z][\w.~+%-]{2,254}$#', $v)) back('bad', 'The Pub/Sub topic looks like: projects/your-project/topics/gmail-push');
      if (in_array($k, ['meta_app_id', 'meta_page_id'], true) && $v !== '' && !ctype_digit($v)) back('bad', SETTING_KEYS[$k][0] . ' is a number.');
      setting_set($k, mb_substr($v, 0, 500));
    }
    back('good', 'Saved. ' . ['google' => 'You can now connect Gmail and Google Calendar.', 'meta' => 'You can now connect Instagram and Facebook.', 'zoom' => 'You can now connect Zoom.'][$group]);
  }
  if (!in_array($provider, PROVIDERS, true)) back('bad', 'Unknown integration.');
  $name = PROVIDER_NAMES[$provider];
  if ($do === 'disconnect') {
    try {
      if ($provider === 'gmail') { try { gmail_stop_watch(); } catch (Throwable) {} google_revoke('gmail'); }
      if ($provider === 'google_calendar') google_revoke('google_calendar');
      if ($provider === 'zoom') zoom_revoke();
      if ($provider === 'meta') meta_revoke();
    } catch (Throwable $e) { log_error($provider, 'revoke: ' . $e->getMessage()); }
    clear_connection($provider);
    record_activity('integration', "$name disconnected", null, '/integrations', false);
    back('good', "$name is disconnected and its access was withdrawn.");
  }
  if ($do === 'sync') {
    try {
      if ($provider === 'gmail') {
        $r = sync_gmail();
        if (empty(get_integration('gmail')['settings']['watch_expires']) && setting_has('gmail_pubsub_topic')) { try { gmail_start_watch(); } catch (Throwable) {} }
        back('good', "Gmail synced: {$r['added']} new " . plural((int) $r['added'], 'message') . '.');
      }
      if ($provider === 'meta') { $r = sync_meta(true); back('good', "Synced: {$r['stored']} new " . plural((int) $r['stored'], 'message') . '.'); }
    } catch (Throwable $e) { back('bad', $e->getMessage()); }
    back('bad', 'Nothing to sync for this one.');
  }
  back('bad', 'Unknown action.');
}

$cfg = config_status();
$base = base_url();
$all = settings_all();
$get = fn($p) => get_integration($p);
$gmail = $get('gmail'); $cal = $get('google_calendar'); $zoom = $get('zoom'); $meta = $get('meta');
$lastInq = val('SELECT MAX(received_at) FROM website_inquiries');
$igOk = $meta['status'] === 'connected' && !empty($meta['settings']['ig_id']);
$keysNote = fn(string $group, string $label) => $isOwner ? "Not set up yet. Add the $label keys in “Keys for outside apps” below." : "Not set up yet. The owner adds the $label keys on this page.";
$cards = [
  ['key' => 'gmail', 'provider' => 'gmail', 'name' => 'Gmail', 'icon' => 'mail', 'row' => $gmail, 'configured' => $cfg['google'], 'sync' => true,
    'what' => 'Receive and read email, reply with attachments, mark read or unread, whole conversations.',
    'perms' => ['Google scope gmail.modify (read, label and send; no deleting). Google calls this a restricted scope.', 'While the Google app is in Testing, access must be renewed every 7 days (Reconnect). Publishing it needs Google\'s verification for this scope.'],
    'need' => $cfg['google'] ? null : $keysNote('google', 'Google'),
    'extra' => $cfg['gmailPush'] ? 'New mail arrives instantly (Pub/Sub).' : 'New mail syncs on Sync, while the inbox is open, and with the background sync. Add a Pub/Sub topic for instant updates.'],
  ['key' => 'instagram', 'provider' => 'meta', 'name' => 'Instagram Business', 'icon' => 'instagram', 'row' => $meta, 'configured' => $cfg['meta'], 'sync' => true, 'derived' => $meta['status'] === 'connected' && !$igOk ? 'error' : null,
    'label' => !empty($meta['settings']['ig_username']) ? '@' . $meta['settings']['ig_username'] : null,
    'what' => 'Direct messages to your Instagram professional account, and replies.',
    'perms' => ['instagram_basic, instagram_manage_messages, pages_manage_metadata, pages_show_list.', 'Instagram must be a Business or Creator account linked to your Facebook Page, with Settings > Messages > Connected tools > Allow access to messages turned on.', 'Messages from customers (people without a role on your Meta app) need Advanced Access: Meta App Review and Business Verification.', 'Replies are allowed within 24 hours of the customer\'s last message.'],
    'need' => $cfg['meta'] ? null : $keysNote('meta', 'Meta'),
    'extra' => $meta['status'] === 'connected' && !$igOk ? 'Connected to the Page, but no Instagram account is linked to it.' : null],
  ['key' => 'facebook', 'provider' => 'meta', 'name' => 'Facebook Messenger', 'icon' => 'facebook', 'row' => $meta, 'configured' => $cfg['meta'], 'sync' => true,
    'label' => $meta['settings']['page_name'] ?? null, 'what' => 'Messages to your Facebook Page, and replies.',
    'perms' => ['pages_messaging, pages_manage_metadata, pages_show_list, pages_read_engagement.', 'Customer messages need Advanced Access for pages_messaging (App Review and Business Verification).', 'Replies are allowed within 24 hours of the customer\'s last message.'],
    'need' => $cfg['meta'] ? null : $keysNote('meta', 'Meta')],
  ['key' => 'calendar', 'provider' => 'google_calendar', 'name' => 'Google Calendar', 'icon' => 'calendar', 'row' => $cal, 'configured' => $cfg['google'],
    'what' => 'Confirmed meetings become calendar events with invites to the client; moving or cancelling updates them.',
    'perms' => ['Google scope calendar.events (sensitive scope).'], 'need' => $cfg['google'] ? null : $keysNote('google', 'Google')],
  ['key' => 'meet', 'provider' => null, 'name' => 'Google Meet', 'icon' => 'meet', 'row' => $cal, 'configured' => $cfg['google'],
    'what' => "Meet links are made with the calendar event when a meeting's place is Google Meet.",
    'perms' => ['Uses the Google Calendar connection; nothing extra to connect.'], 'need' => $cfg['google'] ? null : $keysNote('google', 'Google')],
  ['key' => 'zoom', 'provider' => 'zoom', 'name' => 'Zoom', 'icon' => 'zoom', 'row' => $zoom, 'configured' => $cfg['zoom'],
    'what' => 'Confirmed Zoom meetings get a Zoom link; moving or cancelling updates Zoom.',
    'perms' => ['A Zoom General app (user-managed OAuth) with scopes meeting:write:meeting, meeting:update:meeting, meeting:delete:meeting, user:read:user.'],
    'need' => $cfg['zoom'] ? null : $keysNote('zoom', 'Zoom')],
  ['key' => 'website', 'provider' => null, 'name' => 'Website forms', 'icon' => 'globe', 'row' => ['status' => $cfg['website'] && $lastInq ? 'connected' : 'disconnected', 'last_sync_at' => $lastInq, 'last_error' => null, 'account_label' => null], 'configured' => $cfg['website'],
    'what' => 'Every form on myscalemedia.com (quote, call, plan onboarding, meeting booking, contact) is stored here, with a client and an alert.',
    'perms' => ['No outside permission. The website sends each form to this dashboard, signed with a shared secret.'],
    'extra' => $lastInq ? null : 'Waiting for the first form. The two values to put in the website\'s Vercel project are on the Settings page, under Website forms.'],
];
$status = function (array $c): string {
  if (!$c['configured']) return '<span class="pill">Not set up</span>';
  $s = $c['derived'] ?? $c['row']['status'];
  if ($s === 'connected') return '<span class="pill pill--good">Connected</span>';
  if ($s === 'error') return '<span class="pill pill--bad">Needs attention</span>';
  return '<span class="pill">Not connected</span>';
};
$copyBox = fn(string $id, string $value, string $label, bool $secret = false) => '<div class="field"><span>' . e($label) . '</span><div class="secret"><input class="input mono" id="' . $id . '" type="' . ($secret ? 'password' : 'text') . '" value="' . e($value) . '" readonly aria-label="' . e($label) . '">' . ($secret ? '<button type="button" class="btn btn--sm" data-reveal="#' . $id . '">Show</button>' : '') . '<button type="button" class="btn btn--sm" data-copy="#' . $id . '">' . icon('copy', 15) . 'Copy</button></div></div>';
$keyField = function (string $k, string $placeholder = '') use ($all): string {
  [$label, $secret] = SETTING_KEYS[$k];
  $saved = !empty($all[$k]);
  $h = '<label class="field"><span>' . e($label) . '</span>';
  if ($secret) {
    $h .= '<input class="input" type="password" name="' . $k . '" autocomplete="off" placeholder="' . e($saved ? 'Saved. Leave empty to keep it' : $placeholder) . '">';
    if ($saved) $h .= '<small><label><input type="checkbox" name="clear_' . $k . '" value="1"> Remove the saved value</label></small>';
  } else $h .= '<input class="input" name="' . $k . '" value="' . e($all[$k] ?? '') . '" placeholder="' . e($placeholder) . '" autocomplete="off">';
  return $h . '</label>';
};
$keysForm = function (string $group, string $inner) {
  return '<form method="post" action="/integrations" class="stack keys-form">' . csrf_field() . hidden('do', 'keys') . hidden('group', $group) . back_field('/integrations#keys') . $inner . '<div class="btn-row">' . submit_btn('Save keys', 'Saving…') . '</div></form>';
};

ob_start(); ?>
<main class="page stack" style="gap:16px">
  <p class="lead">Official sign-in (OAuth) only. Access tokens are encrypted and kept on the server; nobody can read them from the browser.</p>
  <div class="grid-cards">
    <?php foreach ($cards as $c): $row = $c['row']; $label = $c['label'] ?? ($row['status'] !== 'disconnected' ? $row['account_label'] : null); ?>
      <section class="panel intg" id="intg-<?= e($c['key']) ?>">
        <div class="intg__top">
          <span class="intg__logo"><?= icon($c['icon']) ?></span>
          <div class="grow"><h3><?= e($c['name']) ?></h3><?php if ($label): ?><span class="intg__meta truncate" style="display:block"><?= e($label) ?></span><?php endif; ?></div>
          <?= $status($c) ?>
        </div>
        <p><?= e($c['what']) ?></p>
        <?php if (!empty($row['last_error']) && $row['status'] !== 'disconnected'): ?><div class="alert alert--bad"><?= icon('alert') ?><span><?= e($row['last_error']) ?></span></div><?php endif; ?>
        <?php if (!empty($c['extra'])): ?><p class="intg__meta"><?= e($c['extra']) ?></p><?php endif; ?>
        <?php if (!empty($row['last_sync_at'])): ?><p class="intg__meta"><?= $c['key'] === 'website' ? 'Last form' : 'Last activity' ?>: <?= e(mb_strtolower(ago($row['last_sync_at']))) ?></p><?php endif; ?>
        <details><summary class="intg__meta" style="cursor:pointer">Permissions it needs</summary><ul style="margin-top:8px"><?php foreach ($c['perms'] as $pm): ?><li><?= e($pm) ?></li><?php endforeach; ?></ul></details>
        <?php if (!empty($c['need'])): ?><div class="intg__need"><?= e($c['need']) ?></div><?php endif; ?>
        <?php if ($c['provider']): $pv = $c['provider']; ?>
          <div class="btn-row">
            <?php if ($row['status'] === 'disconnected'): ?>
              <?php if ($c['configured']): ?><a class="btn btn--primary btn--sm" href="/api/integrations/<?= e($pv) ?>/connect"><?= icon('link') ?>Connect</a><?php else: ?><span class="btn btn--primary btn--sm" aria-disabled="true"><?= icon('link') ?>Connect</span><?php endif; ?>
            <?php else: ?>
              <a class="btn btn--sm" href="/api/integrations/<?= e($pv) ?>/connect"><?= icon('refresh') ?>Reconnect</a>
              <?php if (!empty($c['sync'])): ?><form method="post" action="/integrations"><?= csrf_field() ?><?= hidden('do', 'sync') ?><?= hidden('provider', $pv) ?><?= back_field('/integrations') ?><?= submit_btn('Sync now', 'Syncing…', 'btn btn--sm') ?></form><?php endif; ?>
              <form method="post" action="/integrations" data-confirm="Disconnect <?= e($c['name']) ?>? The dashboard stops receiving and sending on it. Stored messages stay."><?= csrf_field() ?><?= hidden('do', 'disconnect') ?><?= hidden('provider', $pv) ?><?= back_field('/integrations') ?><button type="submit" class="btn btn--sm btn--ghost btn--danger">Disconnect</button></form>
            <?php endif; ?>
          </div>
        <?php endif; ?>
      </section>
    <?php endforeach; ?>
  </div>

  <?php if ($isOwner): ?>
    <h2 class="section-title" id="keys" style="margin-top:10px">Keys for outside apps</h2>
    <p class="lead">Each service needs its own small "app" made in its developer console. Paste its keys here once. Secrets are stored encrypted and are never shown again.</p>
    <div class="grid-2" style="grid-template-columns:1fr 1fr">
      <section class="panel"><div class="panel__head"><div><h2>Google (Gmail, Calendar, Meet)</h2><p><?= $cfg['google'] ? 'Keys saved.' : 'Not set up yet.' ?></p></div></div>
        <div class="panel__body stack">
          <ol class="steps">
            <li>In Google Cloud Console, create a project, then turn on the Gmail API and the Google Calendar API.</li>
            <li>OAuth consent screen: External, add your own Gmail as a test user.</li>
            <li>Credentials, Create credentials, OAuth client ID, type Web application. Add both addresses below under Authorised redirect URIs.</li>
            <li>Copy the client ID and client secret here.</li>
          </ol>
          <?= $copyBox('g-r1', $base . '/api/integrations/gmail/callback', 'Redirect URI for Gmail') ?>
          <?= $copyBox('g-r2', $base . '/api/integrations/google_calendar/callback', 'Redirect URI for Calendar') ?>
          <?= $keysForm('google', '<div class="form-grid">' . $keyField('google_client_id', '1234-abc.apps.googleusercontent.com') . $keyField('google_client_secret', 'GOCSPX-…') . '<div class="full">' . $keyField('gmail_pubsub_topic', 'projects/your-project/topics/gmail-push') . '</div></div>') ?>
          <details><summary class="intg__meta" style="cursor:pointer">Instant Gmail updates (optional)</summary>
            <div class="stack" style="margin-top:10px">
              <p class="mute" style="font-size:13.5px">In Google Cloud, Pub/Sub: create a topic, give <code>gmail-api-push@system.gserviceaccount.com</code> the Pub/Sub Publisher role on it, and add a push subscription to the address below. Then save the topic name above and press Sync on Gmail.</p>
              <?= $copyBox('g-push', $base . '/api/webhooks/gmail?token=' . setting('gmail_push_token'), 'Push endpoint', true) ?>
            </div>
          </details>
        </div></section>

      <section class="panel"><div class="panel__head"><div><h2>Meta (Instagram, Facebook)</h2><p><?= $cfg['meta'] ? 'Keys saved.' : 'Not set up yet.' ?></p></div></div>
        <div class="panel__body stack">
          <ol class="steps">
            <li>At developers.facebook.com, create an app of type Business, and add Facebook Login for Business, Messenger and Instagram.</li>
            <li>Facebook Login settings: add the redirect URI below under Valid OAuth Redirect URIs.</li>
            <li>Webhooks: subscribe the Page and Instagram objects to <code>messages</code>, with the callback URL and verify token below.</li>
            <li>App settings, Basic: copy the App ID and App secret here.</li>
          </ol>
          <?= $copyBox('m-r', $base . '/api/integrations/meta/callback', 'Redirect URI') ?>
          <?= $copyBox('m-w', $base . '/api/webhooks/meta', 'Webhook callback URL') ?>
          <?= $copyBox('m-t', setting('meta_verify_token'), 'Webhook verify token', true) ?>
          <?= $keysForm('meta', '<div class="form-grid">' . $keyField('meta_app_id', '1234567890') . $keyField('meta_app_secret') . $keyField('meta_login_config_id') . $keyField('meta_page_id') . '</div>') ?>
        </div></section>

      <section class="panel"><div class="panel__head"><div><h2>Zoom</h2><p><?= $cfg['zoom'] ? 'Keys saved.' : 'Not set up yet.' ?></p></div></div>
        <div class="panel__body stack">
          <ol class="steps">
            <li>At marketplace.zoom.us, Develop, Build App, General App, user-managed.</li>
            <li>Add the redirect URI below (also under the OAuth allow list).</li>
            <li>Scopes: meeting:write:meeting, meeting:update:meeting, meeting:delete:meeting, user:read:user.</li>
            <li>Copy the client ID and client secret here.</li>
          </ol>
          <?= $copyBox('z-r', $base . '/api/integrations/zoom/callback', 'Redirect URI') ?>
          <?= $keysForm('zoom', '<div class="form-grid">' . $keyField('zoom_client_id') . $keyField('zoom_client_secret') . '</div>') ?>
        </div></section>
    </div>
  <?php endif; ?>
</main>
<?php render('Integrations', (string) ob_get_clean(), $user);
