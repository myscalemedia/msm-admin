<?php
// Encryption for stored tokens and keys (AES-256-GCM), signatures, and random values.
declare(strict_types=1);

function b64url(string $bin): string { return rtrim(strtr(base64_encode($bin), '+/', '-_'), '='); }
function b64url_decode(string $s): string { $r = base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true); return $r === false ? '' : $r; }
function random_token(int $bytes = 32): string { return b64url(random_bytes($bytes)); }
function safe_equal($a, $b): bool { return is_string($a) && is_string($b) && $a !== '' && hash_equals($b, $a); }

function app_key(): string {
  $k = (string) (config()['app_key'] ?? '');
  if ($k === '') throw new RuntimeException('The encryption key is missing from storage/config.php.');
  return preg_match('/^[0-9a-f]{64}$/i', $k) ? hex2bin($k) : hash('sha256', $k, true);
}

// seal('text') -> "v1.<iv>.<tag>.<body>"; unseal() gives the text back or throws if it was changed.
function seal(string $plain): string {
  $iv = random_bytes(12);
  $tag = '';
  $body = openssl_encrypt($plain, 'aes-256-gcm', app_key(), OPENSSL_RAW_DATA, $iv, $tag);
  if ($body === false) throw new RuntimeException('Could not encrypt.');
  return 'v1.' . b64url($iv) . '.' . b64url($tag) . '.' . b64url($body);
}
function unseal(string $sealed): string {
  $p = explode('.', $sealed);
  if (count($p) !== 4 || $p[0] !== 'v1') throw new RuntimeException('Stored secret has an unknown format.');
  $out = openssl_decrypt(b64url_decode($p[3]), 'aes-256-gcm', app_key(), OPENSSL_RAW_DATA, b64url_decode($p[1]), b64url_decode($p[2]));
  if ($out === false) throw new RuntimeException('Stored secret could not be read (was the encryption key changed?).');
  return $out;
}
function seal_json(array $v): string { return seal(jencode($v)); }
function unseal_json(string $s): array { return jdecode(unseal($s)); }

// PKCE for OAuth.
function pkce_pair(): array { $v = random_token(48); return [$v, b64url(hash('sha256', $v, true))]; }

// ---------------------------------------------------------------- EC P-256 helpers (browser push)
// Raw 65-byte public point (0x04 || X || Y) <-> PEM.
function p256_public_pem(string $raw): string {
  $der = hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $raw;
  return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
}
function p256_raw_public($key): string {
  $d = openssl_pkey_get_details($key);
  $x = str_pad($d['ec']['x'], 32, "\0", STR_PAD_LEFT);
  $y = str_pad($d['ec']['y'], 32, "\0", STR_PAD_LEFT);
  return "\x04" . $x . $y;
}
function p256_new(): array {
  $key = openssl_pkey_new(['curve_name' => 'prime256v1', 'private_key_type' => OPENSSL_KEYTYPE_EC]);
  if (!$key) throw new RuntimeException('This server cannot make P-256 keys (OpenSSL).');
  openssl_pkey_export($key, $pem);
  return ['key' => $key, 'pem' => $pem, 'public' => p256_raw_public($key)];
}
// DER ECDSA signature -> raw r||s (64 bytes) for JWT ES256.
function ecdsa_der_to_raw(string $der): string {
  $pos = 2;
  if (ord($der[1]) & 0x80) $pos += ord($der[1]) & 0x7f;
  $out = '';
  for ($i = 0; $i < 2; $i++) {
    $pos++; // 0x02
    $len = ord($der[$pos++]);
    $n = substr($der, $pos, $len);
    $pos += $len;
    $out .= str_pad(ltrim($n, "\0"), 32, "\0", STR_PAD_LEFT);
  }
  return $out;
}
function jwt_es256(array $claims, string $privatePem): string {
  $h = b64url(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
  $c = b64url(json_encode($claims, JSON_UNESCAPED_SLASHES));
  if (!openssl_sign("$h.$c", $sig, $privatePem, OPENSSL_ALGO_SHA256)) throw new RuntimeException('Could not sign.');
  return "$h.$c." . b64url(ecdsa_der_to_raw($sig));
}
