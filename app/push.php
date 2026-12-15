<?php
// Browser push notifications: Web Push with VAPID keys and an encrypted payload (RFC 8291, aes128gcm),
// using only PHP's OpenSSL. Keys are made by the installer.
declare(strict_types=1);

function vapid_ready(): bool { return setting_has('vapid_public') && setting_has('vapid_private_pem'); }

function push_encrypt(string $payload, string $uaPublicB64, string $authB64): string {
  $uaPublic = b64url_decode($uaPublicB64);
  $auth = b64url_decode($authB64);
  if (strlen($uaPublic) !== 65 || strlen($auth) < 16) throw new RuntimeException('Bad subscription keys');
  $eph = p256_new();
  $shared = openssl_pkey_derive(openssl_pkey_get_public(p256_public_pem($uaPublic)), $eph['key'], 32);
  if ($shared === false) throw new RuntimeException('Key agreement failed');
  $prkKey = hash_hmac('sha256', $shared, $auth, true);
  $ikm = hash_hmac('sha256', "WebPush: info\0" . $uaPublic . $eph['public'] . "\x01", $prkKey, true);
  $salt = random_bytes(16);
  $prk = hash_hmac('sha256', $ikm, $salt, true);
  $cek = substr(hash_hmac('sha256', "Content-Encoding: aes128gcm\0\x01", $prk, true), 0, 16);
  $nonce = substr(hash_hmac('sha256', "Content-Encoding: nonce\0\x01", $prk, true), 0, 12);
  $tag = '';
  $cipher = openssl_encrypt($payload . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
  if ($cipher === false) throw new RuntimeException('Encryption failed');
  return $salt . pack('N', 4096) . chr(65) . $eph['public'] . $cipher . $tag;
}

// Sends one notification. Returns the HTTP status (201 = sent; 404/410 = the browser unsubscribed).
function push_send(array $sub, array $payload): int {
  $endpoint = $sub['endpoint'];
  $u = parse_url($endpoint);
  if (($u['scheme'] ?? '') !== 'https' || empty($u['host'])) return 400;
  $subject = setting('vapid_subject') ?: base_url();
  if (!preg_match('#^(mailto:|https://)#', $subject)) $subject = 'https://' . (parse_url(base_url(), PHP_URL_HOST) ?: 'admin.myscalemedia.com');
  $jwt = jwt_es256(['aud' => $u['scheme'] . '://' . $u['host'], 'exp' => time() + 12 * 3600, 'sub' => $subject], setting('vapid_private_pem'));
  $body = push_encrypt(json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), $sub['p256dh'], $sub['auth']);
  $ch = curl_init($endpoint);
  curl_setopt_array($ch, [
    CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
    CURLOPT_HTTPHEADER => ['Content-Type: application/octet-stream', 'Content-Encoding: aes128gcm', 'TTL: 3600', 'Urgency: high', 'Authorization: vapid t=' . $jwt . ', k=' . setting('vapid_public')],
  ]);
  curl_exec($ch);
  $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return $code;
}

function push_to_all(array $payload): int {
  if (!vapid_ready()) return 0;
  $sent = 0;
  foreach (rows('SELECT endpoint_hash, endpoint, p256dh, auth FROM push_subscriptions') as $s) {
    try {
      $code = push_send($s, $payload);
      if ($code >= 200 && $code < 300) $sent++;
      elseif ($code === 404 || $code === 410) q('DELETE FROM push_subscriptions WHERE endpoint_hash = ?', [$s['endpoint_hash']]);
      else log_error('push', "status $code");
    } catch (Throwable $e) { log_error('push', $e->getMessage()); }
  }
  return $sent;
}
