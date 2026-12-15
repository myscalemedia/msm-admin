<?php
// /api/integrations/{provider}/connect starts the official sign-in; /callback is where Google, Meta and Zoom send
// the admin back. The callback checks the state, swaps the code for tokens (stored encrypted), runs a first sync,
// and returns to the Integrations page.
declare(strict_types=1);

require_admin();
$provider = $P['provider']; $step = $P['step'];
$name = PROVIDER_NAMES[$provider];
$done = function (string $type, string $text): never { flash($type, $text); redirect('/integrations'); };
$cfg = config_status();

if ($step === 'connect') {
  $ready = $provider === 'zoom' ? $cfg['zoom'] : ($provider === 'meta' ? $cfg['meta'] : $cfg['google']);
  if (!$ready) $done('bad', "$name is not set up yet: add its keys under “Keys for outside apps” first.");
  $st = new_oauth_state($provider);
  redirect($provider === 'zoom' ? zoom_auth_url($st) : ($provider === 'meta' ? meta_auth_url($st) : google_auth_url($provider, $st)), 302);
}

$st = read_oauth_state($provider, g('state', 200));
if (!$st) $done('bad', 'The sign-in expired or did not match. Please try Connect again.');
if (g('error') !== '') $done('bad', "$name access was not given (" . (g('error_description', 300) ?: g('error')) . ').');
$code = (string) ($_GET['code'] ?? '');
if ($code === '' || strlen($code) > 2000) $done('bad', 'No code came back. Please try Connect again.');
@set_time_limit(90);
try {
  $label = '';
  if ($provider === 'gmail' || $provider === 'google_calendar') {
    $r = google_exchange($provider, $code, $st['verifier']);
    $need = $provider === 'gmail' ? 'gmail.modify' : 'calendar.events';
    if (!array_filter($r['scopes'], fn($s) => str_ends_with($s, $need))) throw new RuntimeException("Google did not give the $need permission. Connect again and tick every box.");
    if (empty($r['secrets']['refresh_token'])) throw new RuntimeException('Google did not give lasting access. Remove the app at myaccount.google.com/permissions, then connect again.');
    save_connection($provider, $r['secrets'], $r['email'], $r['sub'], $r['scopes']);
    $label = $r['email'];
    if ($provider === 'gmail') {
      try { sync_gmail(false, false); } catch (Throwable $e) { log_error('gmail', 'first sync: ' . $e->getMessage()); }
      if (setting_has('gmail_pubsub_topic')) { try { gmail_start_watch(); } catch (Throwable $e) { log_error('gmail', 'watch: ' . $e->getMessage()); } }
    }
  } elseif ($provider === 'zoom') {
    $r = zoom_exchange($code, $st['verifier']);
    save_connection('zoom', $r['secrets'], $r['email'], $r['id'], $r['scopes']);
    $label = $r['email'];
  } else {
    $r = meta_exchange($code);
    save_connection('meta', $r['secrets'], $r['label'], $r['accountId'], $r['scopes'], $r['settings']);
    $label = $r['label'];
    try { sync_meta(false); } catch (Throwable $e) { log_error('meta', 'first sync: ' . $e->getMessage()); }
  }
  record_activity('integration', "$name connected", $label ?: null, '/integrations', false);
  $done('good', "$name connected" . ($label ? " ($label)" : '') . '. New messages will come in from now on.');
} catch (Throwable $e) {
  log_error($provider, 'connect: ' . $e->getMessage());
  $done('bad', mb_substr("$name: " . $e->getMessage(), 0, 280));
}
