<?php
// Facebook Page Messenger and Instagram Business messages, through one Meta app (Facebook Login for Business).
// Messenger Platform: https://developers.facebook.com/docs/messenger-platform
// Instagram messaging: https://developers.facebook.com/docs/messenger-platform/instagram
//
// Facebook Login returns a user token; it is swapped for a long-lived one, and the Page token taken from it does not
// expire. The Page is then subscribed to this app's webhook, so new messages arrive at /api/webhooks/meta.
declare(strict_types=1);

const META_SCOPES = ['pages_show_list', 'pages_manage_metadata', 'pages_messaging', 'pages_read_engagement', 'instagram_basic', 'instagram_manage_messages', 'business_management'];
const META_FIELDS = 'messages,messaging_postbacks,message_echoes,message_reads';

function meta_auth_url(array $st): string {
  $p = ['client_id' => setting('meta_app_id'), 'redirect_uri' => oauth_redirect_uri('meta'), 'state' => $st['state'], 'response_type' => 'code'];
  if (setting_has('meta_login_config_id')) $p['config_id'] = setting('meta_login_config_id'); // Facebook Login for Business configuration
  else $p['scope'] = implode(',', META_SCOPES);
  return 'https://www.facebook.com/' . graph_version() . '/dialog/oauth?' . http_build_query($p, '', '&', PHP_QUERY_RFC3986);
}

function graph(string $path, array $o = []): array {
  $url = str_starts_with($path, 'http') ? $path : 'https://graph.facebook.com/' . graph_version() . $path;
  $params = $o['params'] ?? [];
  if (!empty($o['token'])) $params['access_token'] = $o['token'];
  if ($params) $url .= (str_contains($url, '?') ? '&' : '?') . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
  $opt = ['timeout' => 20];
  if (isset($o['body'])) $opt['json'] = $o['body'];
  $r = http($o['method'] ?? 'GET', $url, $opt);
  $d = $r['json'] ?? [];
  if ($r['status'] >= 400 || isset($d['error'])) {
    $err = $d['error'] ?? [];
    throw new ApiError((string) ($err['error_user_msg'] ?? $err['message'] ?? "Meta answered {$r['status']}"), $r['status'], (string) ($err['code'] ?? ''));
  }
  return $d;
}

// code -> long-lived user token -> the Page (the chosen Page ID, or the first one) and its Instagram account
function meta_exchange(string $code): array {
  $id = setting('meta_app_id'); $secret = setting('meta_app_secret');
  $short = graph('/oauth/access_token', ['params' => ['client_id' => $id, 'client_secret' => $secret, 'redirect_uri' => oauth_redirect_uri('meta'), 'code' => $code]]);
  $long = graph('/oauth/access_token', ['params' => ['grant_type' => 'fb_exchange_token', 'client_id' => $id, 'client_secret' => $secret, 'fb_exchange_token' => $short['access_token']]]);
  $pages = graph('/me/accounts', ['token' => $long['access_token'], 'params' => ['fields' => 'id,name,access_token,instagram_business_account{id,username}', 'limit' => '100']]);
  $list = $pages['data'] ?? [];
  if (!$list) throw new RuntimeException('No Facebook Page was shared with the app. Connect again and tick your Page (and its Instagram account).');
  $page = $list[0];
  $want = setting('meta_page_id');
  if ($want !== '') foreach ($list as $p) if ($p['id'] === $want) { $page = $p; break; }
  $ig = $page['instagram_business_account'] ?? null;
  graph('/' . $page['id'] . '/subscribed_apps', ['token' => $page['access_token'], 'method' => 'POST', 'params' => ['subscribed_fields' => META_FIELDS]]);
  try { $perms = graph('/me/permissions', ['token' => $long['access_token']]); } catch (Throwable) { $perms = ['data' => []]; }
  return [
    'secrets' => ['user_token' => $long['access_token'], 'page_token' => $page['access_token']],
    'label' => $ig ? $page['name'] . ' · @' . $ig['username'] : $page['name'], 'accountId' => $page['id'],
    'scopes' => array_values(array_map(fn($p) => $p['permission'], array_filter($perms['data'] ?? [], fn($p) => ($p['status'] ?? '') === 'granted'))),
    'settings' => ['page_id' => $page['id'], 'page_name' => $page['name'], 'ig_id' => $ig['id'] ?? null, 'ig_username' => $ig['username'] ?? null, 'pages' => array_map(fn($p) => ['id' => $p['id'], 'name' => $p['name']], $list)],
  ];
}

function meta_revoke(): void {
  $s = get_secrets('meta');
  $integ = get_integration('meta');
  if (!empty($s['page_token']) && !empty($integ['settings']['page_id'])) { try { graph('/' . $integ['settings']['page_id'] . '/subscribed_apps', ['token' => $s['page_token'], 'method' => 'DELETE']); } catch (Throwable) {} }
  if (!empty($s['user_token'])) { try { graph('/me/permissions', ['token' => $s['user_token'], 'method' => 'DELETE']); } catch (Throwable) {} }
}

function meta_context(): array {
  $integ = get_integration('meta');
  $s = get_secrets('meta');
  if ($integ['status'] === 'disconnected' || empty($s['page_token'])) throw new NotConnected('meta');
  return ['token' => $s['page_token'], 'pageId' => $integ['settings']['page_id'] ?? null, 'igId' => $integ['settings']['ig_id'] ?? null];
}

// X-Hub-Signature-256: sha256=<hmac of the raw body with the app secret>
function verify_meta_signature(string $raw, ?string $header): bool {
  $secret = setting('meta_app_secret');
  if ($secret === '' || !$header) return false;
  return safe_equal($header, 'sha256=' . hash_hmac('sha256', $raw, $secret));
}

function meta_profile(string $id, string $channel, string $token): array {
  try {
    $p = graph("/$id", ['token' => $token, 'params' => ['fields' => $channel === 'instagram' ? 'name,username' : 'first_name,last_name,name']]);
    $name = $p['name'] ?? trim(($p['first_name'] ?? '') . ' ' . ($p['last_name'] ?? ''));
    if ($name === '' && !empty($p['username'])) $name = '@' . $p['username'];
    return ['name' => $name, 'username' => $p['username'] ?? ''];
  } catch (Throwable) { return ['name' => '', 'username' => '']; }
}

// One webhook body (object "page" or "instagram"). Unknown events are ignored.
function handle_meta_webhook(array $body): array {
  try { $ctx = meta_context(); } catch (Throwable) { return ['stored' => 0, 'note' => 'Meta is not connected']; }
  $channel = ($body['object'] ?? '') === 'instagram' ? 'instagram' : (($body['object'] ?? '') === 'page' ? 'facebook' : null);
  if (!$channel) return ['stored' => 0];
  $stored = 0;
  foreach ($body['entry'] ?? [] as $entry) {
    foreach ($entry['messaging'] ?? [] as $ev) {
      $ownId = $channel === 'instagram' ? $ctx['igId'] : $ctx['pageId'];
      $msg = $ev['message'] ?? null;
      if (!$msg || empty($msg['mid']) || !empty($msg['is_deleted'])) continue; // read receipts and deletions: nothing to store
      $echo = !empty($msg['is_echo']) || (($ev['sender']['id'] ?? null) === $ownId);
      $customer = (string) ($echo ? ($ev['recipient']['id'] ?? '') : ($ev['sender']['id'] ?? ''));
      if ($customer === '') continue;
      $who = $echo ? ['name' => '', 'username' => ''] : meta_profile($customer, $channel, $ctx['token']);
      $conv = upsert_conversation($channel, $customer, ['contact_name' => $who['name'] ?: null, 'contact_address' => $who['username'] ? '@' . $who['username'] : $customer]);
      $atts = [];
      foreach ($msg['attachments'] ?? [] as $i => $a) $atts[] = ['id' => (string) $i, 'type' => $a['type'] ?? '', 'url' => $a['payload']['url'] ?? null, 'filename' => $a['name'] ?? ($a['type'] ?? 'attachment')];
      $text = (string) ($msg['text'] ?? '');
      if ($text === '' && $atts) $text = '[' . implode(', ', array_map(fn($a) => $a['type'], $atts)) . ']';
      $fresh = upsert_messages($conv, $channel, [[
        'external_id' => $msg['mid'], 'direction' => $echo ? 'out' : 'in', 'from_name' => $echo ? 'You' : $who['name'], 'from_address' => $echo ? $ownId : $customer,
        'body_text' => $text, 'attachments' => $atts, 'is_read' => $echo, 'sent_at' => utc_str(!empty($ev['timestamp']) ? intdiv((int) $ev['timestamp'], 1000) : time()),
        'meta' => isset($msg['reply_to']) ? ['reply_to' => $msg['reply_to']] : [],
      ]]);
      $stored += count($fresh);
      if (!$echo && $fresh) alert_new($conv, $channel, $fresh, $who['name'] ?: ($who['username'] ? '@' . $who['username'] : null));
    }
  }
  try { mark_synced('meta'); } catch (Throwable) {}
  return ['stored' => $stored];
}

// Pulls recent conversations from the Graph API (for the first import, or anything a webhook missed).
function sync_meta(bool $alert = false): array {
  $ctx = meta_context();
  $stored = 0;
  $platforms = [['facebook', 'messenger']];
  if ($ctx['igId']) $platforms[] = ['instagram', 'instagram'];
  $failed = false;
  foreach ($platforms as [$channel, $platform]) {
    try {
      $data = graph('/' . $ctx['pageId'] . '/conversations', ['token' => $ctx['token'], 'params' => ['platform' => $platform, 'limit' => '25', 'fields' => 'id,updated_time,participants,messages.limit(20){id,created_time,from,to,message,attachments{name,mime_type,image_data,file_url}}']]);
    } catch (Throwable $e) {
      mark_error('meta', ($channel === 'instagram' ? 'Instagram' : 'Messenger') . ': ' . $e->getMessage());
      $failed = true;
      continue;
    }
    $ownId = $channel === 'instagram' ? $ctx['igId'] : $ctx['pageId'];
    foreach ($data['data'] ?? [] as $c) {
      $other = null;
      foreach ($c['participants']['data'] ?? [] as $p) if ($p['id'] !== $ownId && $p['id'] !== $ctx['pageId']) { $other = $p; break; }
      if (!$other) continue;
      $name = $other['name'] ?? (!empty($other['username']) ? '@' . $other['username'] : '');
      $conv = upsert_conversation($channel, $other['id'], ['contact_name' => $name ?: null, 'contact_address' => !empty($other['username']) ? '@' . $other['username'] : ($other['email'] ?? $other['id'])]);
      $list = [];
      foreach ($c['messages']['data'] ?? [] as $m) {
        $out = isset($m['from']['id']) && ($m['from']['id'] === $ownId || $m['from']['id'] === $ctx['pageId']);
        $atts = [];
        foreach ($m['attachments']['data'] ?? [] as $i => $a) $atts[] = ['id' => (string) $i, 'filename' => $a['name'] ?? 'attachment', 'type' => $a['mime_type'] ?? '', 'url' => $a['file_url'] ?? ($a['image_data']['url'] ?? null)];
        $list[] = [
          'external_id' => $m['id'], 'direction' => $out ? 'out' : 'in', 'from_name' => $out ? 'You' : ($m['from']['name'] ?? ($m['from']['username'] ?? $name)), 'from_address' => $m['from']['id'] ?? null,
          'body_text' => ($m['message'] ?? '') !== '' ? $m['message'] : implode(' ', array_map(fn($a) => '[' . ($a['filename'] ?: 'attachment') . ']', $atts)),
          'attachments' => $atts, 'is_read' => true, 'sent_at' => $m['created_time'] ?? null,
        ];
      }
      $fresh = upsert_messages($conv, $channel, $list);
      $stored += count($fresh);
      if ($alert && $fresh) alert_new($conv, $channel, $fresh, $name ?: null);
    }
  }
  if (!$failed) { try { mark_synced('meta'); } catch (Throwable) {} }
  return ['stored' => $stored];
}

// Reply to a customer. Meta allows this within 24 hours of their last message (standard messaging window).
function send_meta_message(string $recipientId, string $text): array {
  $ctx = meta_context();
  $r = graph('/' . $ctx['pageId'] . '/messages', ['token' => $ctx['token'], 'method' => 'POST', 'body' => ['recipient' => ['id' => $recipientId], 'messaging_type' => 'RESPONSE', 'message' => ['text' => mb_substr($text, 0, 2000)]]]);
  return ['mid' => $r['message_id'] ?? null];
}
